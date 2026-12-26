import { cellKey } from '../engine/geometry'
import type { Cell, Lane } from '../engine/geometry'
import { autoMovement, prepare } from './index'
import type { Card, Game } from './index'
import type { Troop } from './cards'
import { resolveContact, terminal } from './combat'
import type { Move } from './combat'

function projection(game: Game, token: Troop, origin: Cell, movement: Move | undefined, stationaryAttack = false) {
  const destination = movement?.destination ?? origin
  const contact = game.board[cellKey(destination)]
  const occupant = contact && contact !== token.id ? game.tokenRegistry[contact] : undefined
  const projected = structuredClone({ ...game, eventLog: [] as Game['eventLog'] })
  projected.tokenRegistry[token.id] = token
  resolveContact(projected, movement ? [movement] : [], stationaryAttack ? [{ tokenId: token.id, cell: origin }] : [])
  const attacks = projected.eventLog.flatMap(event => event.type === 'CITY_ATTACK' ?
    [{ tokenId: event.tokenId, slot: event.slot, exposedLayer: event.defender ? game.tokenRegistry[event.defender] : undefined }] : [])
  const ownAttack = attacks.find(attack => attack.tokenId === token.id)
  const occupancy = Object.entries(projected.board)
  const resolvedCell = occupancy.find(([, id]) => id === token.id)?.[0]
  return {
    tokenId: token.id, origin, path: movement?.origin ? movement.path : movement?.path.slice(1) ?? [],
    lateral: movement?.lateral, destination, terminal: terminal(token, destination),
    resolvedDestination: resolvedCell === cellKey(destination) ? destination : resolvedCell === cellKey(origin) ? origin : null,
    outcome: projected.eventLog.some(event => event.type === 'BLOCKED' && event.tokenId === token.id) ? 'BLOCKED' :
      resolvedCell ? 'SURVIVES' : 'DESTROYED',
    collision: occupant ? { token: occupant, kind: occupant.owner === token.owner ? 'PUSH' : 'SURPRISE' } : undefined,
    citySlot: ownAttack?.slot, exposedLayer: ownAttack?.exposedLayer, attacks,
  }
}

export function forecastTroop(game: Game, token: Troop, cell: Cell) {
  const move = autoMovement(token, cell, game.version)
  return move.breach ? projection(game, token, cell, undefined, true) :
    projection(game, token, cell, { tokenId: token.id, origin: cell, destination: move.destination,
      path: move.route, lateral: move.lateral, terminalAttack: true })
}

export function forecastCard(game: Game, card: Card, lane?: Lane) {
  if (card.action.kind === 'SIGNAL') return { kind: 'SIGNAL' } as const
  const effect = prepare(game, card, lane)
  if ('reason' in effect) return effect
  if (effect.kind === 'DEPLOY' && effect.token.kind === 'TROOP') {
    return { kind: 'DEPLOY', forecast: projection(game, effect.token, effect.move.path[0], effect.move) } as const
  }
  if (effect.kind === 'ATTACK') {
    const { tokenId, cell } = effect.attack
    return { kind: 'ATTACK', forecast: projection(game, game.tokenRegistry[tokenId] as Troop, cell, undefined, true) } as const
  }
  if (effect.kind === 'MOVE') {
    const { tokenId, origin } = effect.move
    return { kind: 'MOVE', forecast: projection(game, game.tokenRegistry[tokenId] as Troop, origin!, effect.move) } as const
  }
  return { kind: effect.kind }
}
export type Forecast = ReturnType<typeof forecastTroop>
