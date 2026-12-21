import { cellKey, laneOf, pathStep, progress, HEIGHT } from '../engine/geometry'
import type { Cell } from '../engine/geometry'
import type { Troop } from './cards'
import { idOrder, opponent, record, sendOoc, slotKey } from './state'
import type { Game, Slot } from './state'

export type Move = { tokenId: string; origin?: Cell; destination: Cell; path: readonly Cell[]; terminalAttack?: boolean }
export type Attack = { tokenId: string; cell: Cell }
type Push = { tokenId: string; from: Cell; to: Cell }

export function terminal(troop: Troop, cell: Cell): boolean {
  return troop.type === 'LAND' ? progress(troop.owner, cell) === 15 :
    cell.y === (troop.owner === 'WEST' ? HEIGHT : 1)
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

// Try both once, then each independently in token order. A blocked mover's origin remains occupied.
function place(game: Game, board: Game['board'], moves: Move[]) {
  for (const accepted of [moves, ...moves.map(move => [move]), []]) {
    const next = { ...board }
    const reserved = new Set(accepted.map(move => cellKey(move.destination)))
    const pushes: Push[] = []
    for (const move of accepted) if (move.origin) delete next[cellKey(move.origin)]
    for (const move of accepted) {
      const chain = pushChain(game, next, move.destination, troop(game, move.tokenId), reserved)
      if (!chain) break
      for (const push of chain) {
        delete next[cellKey(push.from)]
        next[cellKey(push.to)] = push.tokenId
        pushes.push(push)
      }
      next[cellKey(move.destination)] = move.tokenId
      reserved.delete(cellKey(move.destination))
    }
    if (!reserved.size) return { board: next, accepted, pushes }
  }
  throw new Error('Empty movement set must fit')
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
  for (const { tokenId, origin, destination, path } of ordered) {
    record(game, { type: 'INTENT', tokenId, origin, destination, path })
  }

  const [first, second] = ordered
  if (first && second && clashes(first, second)) {
    const difference = troop(game, first.tokenId).power - troop(game, second.tokenId).power
    if (difference <= 0) kill(first.tokenId, first.origin)
    if (difference >= 0) kill(second.tokenId, second.origin)
    record(game, { type: 'CLASH', tokenIds: [first.tokenId, second.tokenId], destroyed: [...dead] })
  }

  for (const move of ordered) {
    if (dead.has(move.tokenId)) continue
    const id = board[cellKey(move.destination)]
    if (!id || active.has(id)) continue
    const attacker = troop(game, move.tokenId)
    const defender = troop(game, id)
    if (attacker.owner === defender.owner) continue
    const wins = attacker.power >= defender.power
    const destroyed = wins ? id : move.tokenId
    kill(destroyed, wins ? move.destination : move.origin)
    record(game, { type: 'SURPRISE', attacker: move.tokenId, defender: id, destroyed })
  }

  const survivors = ordered.filter(move => !dead.has(move.tokenId))
  const placed = place(game, board, survivors)
  game.board = placed.board
  for (const id of dead) sendOoc(game, id)
  const attacks = [...stationaryAttacks]
  for (const push of placed.pushes) {
    record(game, { type: 'PUSH', ...push })
    const pushed = troop(game, push.tokenId)
    const eligible = game.phase === 'ORDER' ? progress(pushed.owner, push.to) === 15 :
      terminal(pushed, push.to) && !terminal(pushed, push.from)
    if (eligible) attacks.push({ tokenId: push.tokenId, cell: push.to })
  }
  for (const move of survivors) {
    if (placed.accepted.includes(move)) {
      record(game, { type: 'MOVE', tokenId: move.tokenId, destination: move.destination })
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
  const [first, second] = ordered
  if (ordered.length === 2 && first.slot.split(':')[0] !== second.slot.split(':')[0] && lethal(first) && lethal(second)) {
    for (const { attack, slot } of ordered) {
      record(game, { type: 'CITY_ATTACK', tokenId: attack.tokenId, slot, defender: game.citySlots[slot].at(-1) })
    }
    record(game, { type: 'MUTUAL_FINAL_DEFENSE', attackers: [first.attack.tokenId, second.attack.tokenId], slots: [first.slot, second.slot] })
    for (const { attack } of ordered) {
      delete game.board[cellKey(attack.cell)]
      sendOoc(game, attack.tokenId)
    }
    return
  }
  const deferred = new Set(ordered.map(({ slot }) => slot.split(':')[0])).size < ordered.length
  if (deferred) record(game, { type: 'DEFERRED_ATTACK_PAIRING', attackers: ordered.map(({ attack }) => attack.tokenId) })

  for (const { attack, slot } of ordered) {
    const top = game.citySlots[slot].pop()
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
    if (!player.intactCityIds.length) {
      game.result = opponent(defender.owner)
      if (deferred) break
    }
  }
  if (game.result) {
    record(game, { type: 'WIN', owner: game.result })
    game.phase = 'FINISHED'
  }
}
