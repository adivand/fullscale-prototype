import { cellKey, laneOf } from '../engine/geometry'
import type { Cell, Lane } from '../engine/geometry'
import { autoMovement, prepare } from './index'
import type { Card, Game } from './index'
import type { Troop } from './cards'
import { terminal } from './combat'
import { opponent, slotKey } from './state'

function projection(game: Game, token: Troop, origin: Cell, destination: Cell, path: readonly Cell[], attack: boolean) {
  const contact = game.board[cellKey(destination)]
  const occupant = contact && contact !== token.id ? game.tokenRegistry[contact] : undefined
  const citySlot = attack ? slotKey(opponent(token.owner), laneOf(destination)) : undefined
  return {
    tokenId: token.id, origin, path, destination, terminal: terminal(token, destination),
    collision: occupant ? { token: occupant, kind: occupant.owner === token.owner ? 'PUSH' : 'SURPRISE' } : undefined,
    citySlot, exposedLayer: citySlot ? game.tokenRegistry[game.citySlots[citySlot].at(-1) ?? ''] : undefined,
  }
}

export function forecastTroop(game: Game, token: Troop, cell: Cell) {
  const move = autoMovement(token, cell)
  return move.breach ? projection(game, token, cell, cell, [], true) :
    projection(game, token, cell, move.destination, move.route, terminal(token, move.destination))
}

export function forecastCard(game: Game, card: Card, lane?: Lane) {
  if (card.action.kind === 'SIGNAL') return { kind: 'SIGNAL' } as const
  const effect = prepare(game, card, lane)
  if ('reason' in effect) return effect
  if (effect.kind === 'DEPLOY' && effect.token.kind === 'TROOP') {
    const { path, destination } = effect.move
    return { kind: 'DEPLOY', forecast: projection(game, effect.token, path[0], destination, path.slice(1), false) } as const
  }
  if (effect.kind === 'ATTACK' || effect.kind === 'MOVE') {
    const id = effect.kind === 'ATTACK' ? effect.attack.tokenId : effect.move.tokenId
    const token = game.tokenRegistry[id] as Troop
    if (effect.kind === 'ATTACK') {
      const { cell } = effect.attack
      return { kind: 'ATTACK', forecast: projection(game, token, cell, cell, [], true) } as const
    }
    const { origin, destination, path, terminalAttack } = effect.move
    return { kind: 'MOVE',
      forecast: projection(game, token, origin!, destination, path, Boolean(terminalAttack && terminal(token, destination))) } as const
  }
  return { kind: effect.kind }
}
export type Forecast = ReturnType<typeof forecastTroop>
