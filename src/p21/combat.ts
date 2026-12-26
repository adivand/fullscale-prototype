import { cellKey, laneOf, pathStep, HEIGHT } from '../engine/geometry'
import type { Cell, Owner } from '../engine/geometry'
import type { Troop } from './cards'
import type { LateralLeg } from './movement'
import { idOrder, opponent, record, sendOoc, slotKey } from './state'
import type { Game, Slot } from './state'

export type Move = { tokenId: string; origin?: Cell; destination: Cell; path: readonly Cell[]; lateral?: readonly LateralLeg[]; terminalAttack?: boolean }
export type Attack = { tokenId: string; cell: Cell }
type Push = { tokenId: string; from: Cell; to: Cell }

export function terminal(troop: Pick<Troop, 'owner'>, cell: Cell): boolean {
  return cell.y === (troop.owner === 'WEST' ? HEIGHT : 1)
}

function troop(game: Game, id: string): Troop {
  const token = game.tokenRegistry[id]
  if (token.kind !== 'TROOP') throw new Error('Only Troops can move or attack')
  return token
}

function clashes(a: Move, b: Move) {
  return cellKey(a.destination) === cellKey(b.destination) || Boolean(
    a.origin && b.origin && cellKey(a.origin) === cellKey(b.destination) && cellKey(b.origin) === cellKey(a.destination),
  )
}

function pushChain(game: Game, board: Game['board'], cell: Cell, mover: Troop, reserved: Set<string>): Push[] | undefined {
  const id = board[cellKey(cell)]
  if (!id) return []
  const occupant = troop(game, id)
  if (occupant.owner !== mover.owner) return
  const next = pathStep(occupant.owner, cell, 1)
  if (!next || reserved.has(cellKey(next))) return
  const tail = pushChain(game, board, next, mover, reserved)
  return tail && [...tail, { tokenId: id, from: cell, to: next }]
}

// Evaluate each candidate against the same post-combat occupancy. Only accepted movers vacate.
function tryPlacement(game: Game, board: Game['board'], accepted: Move[]) {
  const next = { ...board }
  const reserved = new Set(accepted.map(move => cellKey(move.destination)))
  const pushes: Push[] = []
  for (const move of accepted) if (move.origin) delete next[cellKey(move.origin)]
  for (const move of accepted) {
    const chain = pushChain(game, next, move.destination, troop(game, move.tokenId), reserved)
    if (!chain) return
    for (const push of chain) {
      delete next[cellKey(push.from)]
      next[cellKey(push.to)] = push.tokenId
      pushes.push(push)
    }
    next[cellKey(move.destination)] = move.tokenId
  }
  return { board: next, accepted, pushes }
}

function place(game: Game, board: Game['board'], moves: Move[]) {
  const simultaneous = tryPlacement(game, board, moves)
  if (simultaneous) return simultaneous
  if (moves.length === 2) {
    const independent = moves.flatMap(move => tryPlacement(game, board, [move]) ?? [])
    if (independent.length === 1) return independent[0]
  }
  // Equally viable but mutually exclusive Push chains cancel together.
  return { board, accepted: [], pushes: [] }
}

export function resolveContact(game: Game, moves: readonly Move[], stationaryAttacks: readonly Attack[] = []): void {
  const ordered = [...moves].sort((a, b) => idOrder(a.tokenId, b.tokenId))
  const board = { ...game.board }
  const dead = new Set<string>()
  const active = new Set(ordered.map(move => move.tokenId))
  const kill = (id: string, cell?: Cell) => {
    if (cell) delete board[cellKey(cell)]
    dead.add(id)
  }
  for (const { tokenId, origin, destination, path, lateral } of ordered) {
    record(game, { type: 'INTENT', tokenId, origin, destination, path, ...(lateral && { lateral }) })
  }

  const [first, second] = ordered
  if (first && second && clashes(first, second)) {
    const powers: [number, number] = [troop(game, first.tokenId).power, troop(game, second.tokenId).power]
    const difference = powers[0] - powers[1]
    if (difference <= 0) kill(first.tokenId, first.origin)
    if (difference >= 0) kill(second.tokenId, second.origin)
    record(game, { type: 'CLASH', tokenIds: [first.tokenId, second.tokenId], powers, destroyed: [...dead] })
  }

  for (const move of ordered) {
    if (dead.has(move.tokenId)) continue
    const id = board[cellKey(move.destination)]
    if (!id || active.has(id)) continue
    const attacker = troop(game, move.tokenId)
    const defender = troop(game, id)
    if (attacker.owner === defender.owner) continue
    const difference = attacker.power + 1 - defender.power
    const destroyed: string[] = []
    if (difference <= 0) {
      destroyed.push(attacker.id)
      kill(attacker.id, move.origin)
    }
    if (difference >= 0) {
      destroyed.push(defender.id)
      kill(defender.id, move.destination)
    }
    record(game, { type: 'SURPRISE', attacker: attacker.id, defender: defender.id,
      attackerPower: attacker.power, defenderPower: defender.power, destroyed })
  }

  const survivors = ordered.filter(move => !dead.has(move.tokenId))
  const placed = place(game, board, survivors)
  game.board = placed.board
  for (const id of dead) sendOoc(game, id)
  const attacks = [...stationaryAttacks]
  for (const push of placed.pushes) {
    record(game, { type: 'PUSH', ...push })
    const pushed = troop(game, push.tokenId)
    const eligible = terminal(pushed, push.to) && !terminal(pushed, push.from)
    if (eligible) attacks.push({ tokenId: push.tokenId, cell: push.to })
  }
  for (const move of survivors) {
    if (placed.accepted.includes(move)) {
      const { tokenId, origin, destination, path, lateral } = move
      const wrap = origin && lateral?.some(leg => leg.crossing !== undefined) ?
        { owner: troop(game, tokenId).owner, origin, lane: laneOf(destination), path, lateral } : undefined
      record(game, { type: 'MOVE', tokenId, destination, ...(wrap && { wrap }) })
      if (move.terminalAttack && terminal(troop(game, move.tokenId), move.destination)) {
        attacks.push({ tokenId: move.tokenId, cell: move.destination })
      }
    } else record(game, { type: 'BLOCKED', tokenId: move.tokenId })
  }
  resolveAttacks(game, attacks)
}

export function resolveAttacks(game: Game, attacks: readonly Attack[]): void {
  const eligible = new Map<string, { attack: Attack; slot: Slot }>()
  for (const attack of attacks) {
    if (game.board[cellKey(attack.cell)] !== attack.tokenId) continue
    const owner = troop(game, attack.tokenId).owner
    eligible.set(attack.tokenId, { attack, slot: slotKey(opponent(owner), laneOf(attack.cell)) })
  }
  const ordered = [...eligible.values()].sort((a, b) => idOrder(a.attack.tokenId, b.attack.tokenId))
  const lethal = ({ slot }: typeof ordered[number]) => {
    const top = game.citySlots[slot].at(-1)
    if (!top) return false
    const defender = game.tokenRegistry[top]
    return defender.kind === 'CITY' && game.players[defender.owner].intactCityIds.length === 1
  }
  const finalHits = ordered.filter(lethal)
  const west = finalHits.find(({ slot }) => slot.startsWith('WEST:'))
  const east = finalHits.find(({ slot }) => slot.startsWith('EAST:'))
  const defended = west && east ? finalHits : []
  if (west && east) {
    for (const { attack, slot } of defended) {
      record(game, { type: 'CITY_ATTACK', tokenId: attack.tokenId, slot, defender: game.citySlots[slot].at(-1) })
    }
    record(game, { type: 'MUTUAL_FINAL_DEFENSE',
      attackers: [west.attack.tokenId, east.attack.tokenId], slots: [west.slot, east.slot] })
    for (const { attack } of defended) {
      delete game.board[cellKey(attack.cell)]
      sendOoc(game, attack.tokenId)
    }
  }
  const otherHits = ordered.filter(({ attack }) => !defended.some(hit => hit.attack.tokenId === attack.tokenId))
  const remainingLayers = new Map<Slot, number>()
  const plannedCityLosses = new Map<Owner, number>()
  const plan = otherHits.map(hit => {
    const stack = game.citySlots[hit.slot]
    const layer = (remainingLayers.get(hit.slot) ?? stack.length) - 1
    remainingLayers.set(hit.slot, layer)
    const target = game.tokenRegistry[stack[layer]]
    if (target?.kind === 'CITY') plannedCityLosses.set(target.owner, (plannedCityLosses.get(target.owner) ?? 0) + 1)
    return { ...hit, target, exposedFinal: lethal(hit) }
  })
  const additional = new Set(ordered.map(({ slot }) => slot.split(':')[0])).size < ordered.length
  if (additional) record(game, { type: 'DEFERRED_ATTACK_PAIRING', attackers: ordered.map(({ attack }) => attack.tokenId) })
  const wouldLose = (owner: Owner) => plannedCityLosses.get(owner) === game.players[owner].intactCityIds.length
  const simultaneousDefeat = wouldLose('WEST') && wouldLose('EAST')
  for (const hit of plan) {
    const { attack, slot, target } = hit
    // An initially shielded last City does not participate in mutual final defense.
    // Defer its City hit if concurrent stacks would otherwise both be eliminated.
    if (simultaneousDefeat && target?.kind === 'CITY' && !hit.exposedFinal) {
      record(game, { type: 'ATTACK_DEFERRED', tokenId: attack.tokenId, slot })
      continue
    }
    const top = target ? game.citySlots[slot].pop() : undefined
    record(game, { type: 'CITY_ATTACK', tokenId: attack.tokenId, slot, defender: top })
    if (!top) {
      record(game, { type: 'ATTACK_EMPTY', tokenId: attack.tokenId, slot })
      continue
    }
    const defender = game.tokenRegistry[top]
    const player = game.players[defender.owner]
    if (defender.kind === 'CITY') player.intactCityIds = player.intactCityIds.filter(id => id !== top)
    record(game, { type: defender.kind === 'CITY' ? 'CITY_DESTROY' : 'INFRA_DESTROY', tokenId: top, slot })
    sendOoc(game, top)
    if (!player.intactCityIds.length) game.result = opponent(defender.owner)
  }
  if (game.result) {
    record(game, { type: 'WIN', owner: game.result })
    game.phase = 'FINISHED'
  }
}
