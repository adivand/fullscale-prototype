import { automaticMove, inBounds, LANES, laneOf, OWNERS, pathStep, progress, route } from '../engine/geometry'
import type { Cell, Lane, Military, Owner } from '../engine/geometry'
import { ACTIONS, OPENING, SUPPLY } from './cards'
import type { Card, Direction, Token, Troop } from './cards'
import { resolveContact, terminal } from './combat'
import type { Attack, Move } from './combat'
import { boardTroops, idOrder, production, record, slotKey, RULES_VERSION } from './state'
import type { Event, Game, Player, RulesVersion, Slot } from './state'
import { cylindricalAutomatic, cylindricalCommand, lateralDistance } from './movement'

export { gameView, slotKey, RULES_VERSION } from './state'
export type { Event, Game, View, ViewEvent } from './state'
export type { Card, Token } from './cards'

export type Command = { type: 'commit'; owner: Owner; orders: string[] } | { type: 'advance' }

function shuffle(ids: string[], random: () => number): string[] {
  for (let index = ids.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1))
    const card = ids[index]
    ids[index] = ids[other]
    ids[other] = card
  }
  return ids
}

export function createGame(seed: number, version: RulesVersion = RULES_VERSION): Game {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new RangeError('Expected an unsigned 32-bit seed')
  let randomState = seed
  const random = () => {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0
    return randomState / 2 ** 32
  }
  const cardRegistry: Game['cardRegistry'] = {}
  const tokenRegistry: Game['tokenRegistry'] = {}
  const citySlots = {} as Game['citySlots']
  function player(owner: Owner): Player {
    const ids = [...OPENING, ...SUPPLY].map((name, index) => {
      const id = `${owner}-A${index + 1}`
      cardRegistry[id] = { id, owner, name, action: structuredClone(ACTIONS[name]) }
      return id
    })
    const intactCityIds = LANES.map(lane => {
      const id = `${owner}-CITY-${lane}`
      tokenRegistry[id] = { id, owner, name: 'City', kind: 'CITY', production: 1 }
      citySlots[slotKey(owner, lane)] = [id]
      return id
    })
    return {
      hand: ids.slice(0, OPENING.length), drawPile: shuffle(ids.slice(OPENING.length), random),
      staging: [], ooc: [], committedOrders: null, orderCursor: 0, resources: 0, income: 0,
      intactCityIds, ended: false,
    }
  }

  const game: Game = {
    version, seed, turn: 0, phase: 'ORDER', beat: 0, rank: 0,
    players: { WEST: player('WEST'), EAST: player('EAST') },
    cardRegistry, tokenRegistry, board: {}, citySlots, activationOrder: { WEST: [], EAST: [] }, activationStartingCells: {}, eventLog: [], result: null,
  }
  startTurn(game)
  return game
}

function draw(game: Game, owner: Owner, count: number): void {
  const player = game.players[owner]
  for (const cardId of player.drawPile.splice(0, count)) {
    player.hand.push(cardId)
    record(game, { type: 'DRAW', owner, cardId, privateTo: owner })
  }
}

function startTurn(game: Game): void {
  game.turn++
  game.phase = 'ORDER'
  game.beat = 0
  game.rank = 0
  game.activationOrder = { WEST: [], EAST: [] }
  game.activationStartingCells = {}
  for (const owner of OWNERS) {
    const player = game.players[owner]
    player.committedOrders = null
    player.orderCursor = 0
    player.activeLane = undefined
    player.ended = false
    player.staging = player.staging.filter(entry => {
      if (entry.twRemaining > 0) {
        entry.twRemaining--
        return true
      }
      player.hand.push(entry.cardId)
      record(game, { type: 'RECOVER', owner, cardId: entry.cardId, privateTo: owner })
      return false
    })
    player.income = production(game, owner)
    player.resources = player.income
    record(game, { type: 'RESOURCE_PRODUCE', owner, amount: player.income, oilRigs: player.income - player.intactCityIds.length })
  }
}

export function validateProgram(hand: readonly string[], orders: readonly string[]) {
  if (orders.length !== hand.length || new Set(orders).size !== orders.length ||
      orders.some(id => !hand.includes(id))) throw new Error('Include each card in the hand exactly once')
}

export function analyzeProgram(cards: readonly Card[], resources: number) {
  let lane: Lane | undefined
  let ended = false
  let estimate = 0
  let remaining = resources
  let firstUnaffordable: string | undefined
  const rows = cards.map(card => {
    const { action } = card
    const reserved = ended
    if (!ended) {
      if (action.kind === 'SIGNAL') {
        if (action.signal === 'END') ended = true
        else lane = action.signal
      } else {
        estimate += action.cost
        if (action.cost > remaining) firstUnaffordable ??= card.id
        else remaining -= action.cost
      }
    }
    return { card, lane, reserved }
  })
  return { estimate, over: Math.max(0, estimate - resources), firstUnaffordable, rows }
}

function commitInPlace(game: Game, owner: Owner, orders: readonly string[]) {
  const player = game.players[owner]
  if (game.phase !== 'ORDER' || player.committedOrders) throw new Error('Player cannot commit now')
  validateProgram(player.hand, orders)
  player.committedOrders = [...orders]
  record(game, { type: 'COMMIT', owner })
  const { estimate, over } = analyzeProgram(orders.map(id => game.cardRegistry[id]), player.resources)
  if (over) record(game, { type: 'OVER_BUDGET', owner, estimate, available: player.resources, privateTo: owner })
}

function copyGame(game: Game): Game {
  // Transitions append events and only annotate notes created within the current transition.
  return { ...structuredClone({ ...game, eventLog: [] }), eventLog: [...game.eventLog] }
}

export function commitOrders(game: Game, owner: Owner, orders: readonly string[]): Game {
  const next = copyGame(game)
  commitInPlace(next, owner, orders)
  return next
}

export function orderedTroops(game: Game, owner: Owner, lane?: Lane) {
  return boardTroops(game).filter(entry => entry.token.owner === owner && (!lane || laneOf(entry.cell) === lane))
    .sort((a, b) => progress(owner, b.cell) - progress(owner, a.cell) ||
      laneOf(a.cell) - laneOf(b.cell) || idOrder(a.token.id, b.token.id))
}

function commandAttempt(owner: Owner, type: Military, cell: Cell, direction: Direction): Cell {
  const delta = direction === 'SOUTH' ? 1 : -1
  if (type !== 'LAND') return { x: cell.x + lateralDistance(type, direction), y: cell.y }
  if (delta === 1 && terminal({ owner }, cell)) return cell
  return pathStep(owner, cell, delta) ?? { x: cell.x, y: cell.y + (owner === 'WEST' ? -1 : 1) }
}

function commandRoute(owner: Owner, type: Military, cell: Cell, direction: Direction, version: RulesVersion) {
  if (!inBounds(cell)) return
  const move = version === RULES_VERSION && type !== 'LAND' ?
    cylindricalCommand(cell, lateralDistance(type, direction)) :
    { destination: commandAttempt(owner, type, cell, direction), lateral: undefined }
  return inBounds(move.destination) ? {
    ...move, path: 'path' in move ? move.path : [move.destination],
  } : undefined
}

export function commandDestination(owner: Owner, type: Military, cell: Cell, direction: Direction, version: RulesVersion = RULES_VERSION) {
  return commandRoute(owner, type, cell, direction, version)?.destination
}

export function autoMovement(token: Pick<Troop, 'owner' | 'type'>, cell: Cell, version: RulesVersion = RULES_VERSION, legacyAircraft = false) {
  if (!inBounds(cell)) throw new RangeError('Invalid movement origin')
  if (terminal(token, cell)) return { breach: true } as const
  if (version === RULES_VERSION && token.type !== 'LAND') return cylindricalAutomatic(token.owner, token.type, cell)
  const move = automaticMove(token.owner, token.type, cell, legacyAircraft ? 3 : 2)
  if (move.breach) return move
  let path = move.route.flatMap((point, index, steps) => {
    const previous = steps[index - 1] ?? cell
    const width = Math.abs(point.x - previous.x)
    if (width) return Array.from({ length: width }, (_, step) =>
      ({ x: previous.x + Math.sign(point.x - previous.x) * (step + 1), y: point.y }))
    return point.y !== previous.y ? [point] : []
  })
  if (token.type === 'LAND') {
    const terminalIndex = path.findIndex(point => terminal(token, point))
    if (terminalIndex >= 0) path = path.slice(0, terminalIndex + 1)
  }
  return { breach: false, destination: path.at(-1)!, route: path, lateral: undefined } as const
}

type Effect =
  | { kind: 'DRAW' }
  | { kind: 'CONSTRUCT'; token: Token; slot: Slot }
  | { kind: 'DEPLOY'; token: Token; move: Move }
  | { kind: 'MOVE'; move: Move }
  | { kind: 'ATTACK'; attack: Attack }
type Failure = Pick<Extract<Event, { type: 'PLAY_FAIL' }>, 'reason' | 'movement'>

export function prepare(game: Game, card: Card, lane = game.players[card.owner].activeLane): Effect | Failure {
  const { owner, action } = card
  const player = game.players[owner]
  if (action.cost > player.resources) return { reason: 'RESOURCES' }
  if (action.kind === 'INSTRUCTION') return { kind: 'DRAW' }
  if (!lane) return { reason: 'NO_LANE' }
  // Each source Action can be played at most once per turn.
  const id = `${card.id}-T${game.turn}`
  if (action.kind === 'CONSTRUCT') return {
    kind: 'CONSTRUCT', token: { id, owner, kind: 'INFRASTRUCTURE', name: 'Oil Rig', production: 1 },
    slot: slotKey(owner, lane),
  }
  if (action.kind === 'DEPLOY') {
    const [entry, destination] = route(owner, lane)
    return {
      kind: 'DEPLOY', token: { id, owner, kind: 'TROOP', ...action.troop },
      move: { tokenId: id, destination, path: [entry, destination] },
    }
  }
  if (action.kind !== 'COMMAND') throw new Error('Signals are processed before validation')
  const target = orderedTroops(game, owner, lane)[0]
  if (!target) return { reason: 'NO_TROOP' }
  const { token, cell } = target
  const move = commandRoute(owner, token.type, cell, action.direction, game.version)
  if (!move) return { reason: 'OFF_BOARD', movement: {
    tokenId: token.id, origin: cell, destination: commandAttempt(owner, token.type, cell, action.direction),
  } }
  if (move.destination === cell) return { kind: 'ATTACK', attack: { tokenId: token.id, cell } }
  return {
    kind: 'MOVE', move: {
      tokenId: token.id, origin: cell, ...move,
      terminalAttack: token.type === 'LAND' && action.direction === 'SOUTH',
    },
  }
}

function scan(game: Game, owner: Owner) {
  const player = game.players[owner]
  while (!player.ended) {
    const id = player.committedOrders![player.orderCursor++]
    const card = game.cardRegistry[id]
    if (card.action.kind !== 'SIGNAL') return card
    if (card.action.signal === 'END') {
      player.ended = true
      record(game, { type: 'END', owner, cardId: id })
    } else {
      player.activeLane = card.action.signal
      record(game, { type: 'SIGNAL_NOTE', owner, cardId: id, lane: card.action.signal })
    }
  }
}

function revealBeat(game: Game): void {
  const firstNote = game.eventLog.length
  const cards = OWNERS.flatMap(owner => scan(game, owner) ?? [])
  if (cards.length) {
    game.beat++
    // Notes belong to the beat they introduce. A notes-only tail keeps the last actual beat number.
    for (let index = firstNote; index < game.eventLog.length; index++) game.eventLog[index].beat = game.beat
  }
  for (const { owner, id, action } of cards) {
    record(game, { type: 'ACTION_REVEAL', owner, cardId: id, lane: action.kind === 'INSTRUCTION' ? undefined : game.players[owner].activeLane })
  }

  const plays = cards.map(card => ({ card, effect: prepare(game, card) }))
  const moves: Move[] = []
  const attacks: Attack[] = []
  const staged: Card[] = []
  for (const { card, effect } of plays) {
    const { owner, id: cardId, action } = card
    if ('reason' in effect) {
      record(game, { type: 'PLAY_FAIL', owner, cardId, ...effect })
      continue
    }
    game.players[owner].resources -= action.cost
    record(game, { type: 'PLAY_OK', owner, cardId })
    record(game, { type: 'RESOURCE_PAY', owner, cardId, amount: action.cost })
    staged.push(card)
    switch (effect.kind) {
      case 'DRAW': draw(game, owner, 1); break
      case 'CONSTRUCT':
        game.tokenRegistry[effect.token.id] = effect.token
        game.citySlots[effect.slot].push(effect.token.id)
        record(game, { type: 'CONSTRUCT', tokenId: effect.token.id, cardId, slot: effect.slot })
        break
      case 'DEPLOY':
        game.tokenRegistry[effect.token.id] = effect.token
        record(game, { type: 'DEPLOY', tokenId: effect.token.id, cardId })
        moves.push(effect.move)
        break
      case 'MOVE': moves.push(effect.move); break
      case 'ATTACK': attacks.push(effect.attack); break
    }
  }
  resolveContact(game, moves, attacks)
  for (const { id: cardId, owner, action } of staged) {
    if (action.kind === 'SIGNAL') continue
    const player = game.players[owner]
    player.hand = player.hand.filter(id => id !== cardId)
    const entry = { cardId, twRemaining: action.tw, returnTurn: game.turn + action.tw + 1 }
    player.staging.push(entry)
    record(game, { type: 'STAGE', owner, ...entry })
  }

  if (game.result) return
  if (OWNERS.every(owner => game.players[owner].ended)) {
    for (const owner of OWNERS) {
      game.activationOrder[owner] = orderedTroops(game, owner).map(({ token, cell }) => {
        game.activationStartingCells[token.id] = cell
        return token.id
      })
    }
    game.phase = 'RESOLUTION'
  }
}

function autoRank(game: Game, legacyAircraft: boolean): void {
  const moves: Move[] = []
  const attacks: Attack[] = []
  const troops = boardTroops(game)
  const index = game.rank++
  for (const owner of OWNERS) {
    const id = game.activationOrder[owner][index]
    const unit = troops.find(({ token }) => token.id === id)
    if (!unit) {
      if (id) record(game, { type: 'ACTIVATE_SKIPPED', tokenId: id })
      continue
    }
    const { token, cell } = unit
    record(game, { type: 'ACTIVATE', tokenId: token.id })
    const move = autoMovement(token, cell, game.version, legacyAircraft)
    if (move.breach) attacks.push({ tokenId: token.id, cell })
    else moves.push({
      tokenId: token.id, origin: cell, destination: move.destination, path: move.route, lateral: move.lateral, terminalAttack: true,
    })
  }
  resolveContact(game, moves, attacks)
}

function advanceInPlace(game: Game, legacyAircraft = false): void {
  if (game.phase === 'FINISHED') throw new Error('Match finished')
  if (game.phase === 'ORDER') {
    if (OWNERS.some(owner => !game.players[owner].committedOrders)) throw new Error('Both players must commit')
    revealBeat(game)
  } else if (OWNERS.some(owner => game.rank < game.activationOrder[owner].length)) autoRank(game, legacyAircraft)
  else {
    record(game, { type: 'CLEANUP', unused: { WEST: game.players.WEST.resources, EAST: game.players.EAST.resources } })
    for (const owner of OWNERS) game.players[owner].resources = 0
    startTurn(game)
  }
}

export function advance(game: Game): Game {
  const next = copyGame(game)
  advanceInPlace(next)
  return next
}

export function replay(
  seed: number, commands: readonly Command[], onFrame?: (game: Game, count: number) => void, legacyAircraftCommands = 0, version: RulesVersion = RULES_VERSION,
): Game {
  const game = createGame(seed, version)
  onFrame?.(game, 0)
  commands.forEach((command, index) => {
    if (command.type === 'advance') {
      advanceInPlace(game, index < legacyAircraftCommands)
      onFrame?.(game, index + 1)
    } else {
      const expected = OWNERS.find(owner => !game.players[owner].committedOrders)
      if (command.owner !== expected) throw new Error('Invalid player order')
      commitInPlace(game, command.owner, command.orders)
    }
  })
  return game
}
