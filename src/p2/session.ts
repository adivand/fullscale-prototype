import { OWNERS } from '../engine/geometry'
import type { Owner } from '../engine/geometry'
import { advance, commitOrders, createGame, replay } from './index'
import type { Command, Game, View } from './index'

export const SAVE_KEY = 'fullscale.p2.session'
export const SAVE_LIMIT = 1_000_000
export type Session = { game: Game; commands: Command[] }

export function newSession(seed: number): Session {
  return { game: createGame(seed), commands: [] }
}

export function nextPlayer(view: View): Owner | undefined {
  if (view.phase === 'ORDER') return OWNERS.find(owner => !view.players[owner].committed)
}

export function reorder(orders: string[], index: number, destination: number): string[] {
  if (!orders[index] || !Number.isInteger(destination) || destination < 0 || destination >= orders.length) return orders
  const result = [...orders]
  const [card] = result.splice(index, 1)
  result.splice(destination, 0, card)
  return result
}

export function commit(session: Session, owner: Owner, draft: string[]): Session {
  const orders = [...draft]
  return { game: commitOrders(session.game, owner, orders), commands: [...session.commands, { type: 'commit', owner, orders }] }
}

export function step(session: Session): Session {
  return { game: advance(session.game), commands: [...session.commands, { type: 'advance' }] }
}

export function serialize(session: Session): string {
  return JSON.stringify({ version: 2, seed: session.game.seed, commands: session.commands })
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function command(value: unknown): Command {
  if (object(value)) {
    if (value.type === 'advance' && Object.keys(value).length === 1) return { type: 'advance' }
    if (value.type === 'commit' && Object.keys(value).length === 3 &&
        (value.owner === 'WEST' || value.owner === 'EAST') && Array.isArray(value.orders) &&
        value.orders.length <= 18 && value.orders.every((id: unknown) => typeof id === 'string')) {
      return { type: 'commit', owner: value.owner, orders: value.orders }
    }
  }
  throw new Error('Invalid saved command')
}

export function restore(raw: string): Session | undefined {
  if (raw.length > SAVE_LIMIT) return
  try {
    const save: unknown = JSON.parse(raw)
    if (!object(save) || save.version !== 2 || typeof save.seed !== 'number' || !Array.isArray(save.commands)) return
    const commands = save.commands.map(command)
    return { game: replay(save.seed, commands), commands }
  } catch {
    return undefined
  }
}
