import { OWNERS } from '../engine/geometry'
import type { Owner } from '../engine/geometry'
import { HISTORICAL_RULES_VERSION } from './state'
import type { RulesVersion } from './state'
import { advance, commitOrders, createGame, replay, RULES_VERSION, validateProgram } from './index'
import type { Command, Game } from './index'

export { reorder } from '../p2/session'
export const GAME_VERSION = RULES_VERSION
export const HISTORICAL_GAME_VERSION = 'P2.2.1'
export const LEGACY_SAVE_KEY = 'fullscale.p21.session'
export const SAVE_KEY = 'fullscale.p23.session'
type GameVersion = RulesVersion | typeof HISTORICAL_GAME_VERSION
export const SAVE_LIMIT = 4_000_000
export const IMPORT_LIMIT = 16_000_000
export type Match = {
  schema: 1
  gameVersion: GameVersion
  // Resolved commands from a pre-patch save retain the original Aircraft trace.
  legacyAircraftCommands?: number
  rulesVersion: RulesVersion
  id: string
  seed: number
  startedAt: number
  updatedAt: number
  endedAt?: number
  status: 'active' | 'abandoned' | 'completed'
  commands: Command[]
}
export type Draft = { owner: Owner; cards: string[] }
export type Frame = Pick<Game, 'turn' | 'beat' | 'rank' | 'phase'> & { commands: number; events: number }
export type Session = { match: Match; game: Game; frames: Frame[]; undoOwner?: Owner; draft?: Draft }

export function nextPlayer(game: Game) {
  return game.phase === 'ORDER' ? OWNERS.find(owner => !game.players[owner].committedOrders) : undefined
}

const frame = ({ turn, beat, rank, phase, eventLog }: Game, commands: number): Frame =>
  ({ turn, beat, rank, phase, commands, events: eventLog.length })

export function newSession(seed: number, id = crypto.randomUUID(), now = Date.now(), version: RulesVersion = RULES_VERSION): Session {
  const game = createGame(seed, version)
  const gameVersion = version === RULES_VERSION ? GAME_VERSION : HISTORICAL_GAME_VERSION
  return { game, frames: [frame(game, 0)], match: { schema: 1, gameVersion, rulesVersion: version,
    id, seed, startedAt: now, updatedAt: now, status: 'active', commands: [] } }
}

export function defaultDraft(game: Game, owner: Owner): Draft {
  const { hand } = game.players[owner]
  const end = hand.find(id => game.cardRegistry[id].name === 'END')!
  return { owner, cards: [end, ...hand.filter(id => id !== end)] }
}

export function unlock(session: Session, owner: Owner): Session {
  if (nextPlayer(session.game) !== owner || session.match.status !== 'active') throw new Error('Programming is locked')
  return { ...session, undoOwner: undefined,
    draft: session.draft?.owner === owner ? session.draft : defaultDraft(session.game, owner) }
}

function appended(session: Session, game: Game, command: Command, now: number): Match {
  const updatedAt = Math.max(session.match.updatedAt, now)
  return { ...session.match, commands: [...session.match.commands, command],
    updatedAt, endedAt: game.result ? updatedAt : undefined, status: game.result ? 'completed' : 'active' }
}

export function commit(session: Session, owner: Owner, cards: readonly string[], now = Date.now()): Session {
  if (nextPlayer(session.game) !== owner || session.match.status !== 'active') throw new Error('Programming is locked')
  const orders = [...cards]
  const game = commitOrders(session.game, owner, orders)
  return { match: appended(session, game, { type: 'commit', owner, orders }, now), game, frames: session.frames, undoOwner: owner }
}

function replayMatch(match: Match, count = match.commands.length, onFrame?: Parameters<typeof replay>[2]) {
  const legacyCommands = match.gameVersion === HISTORICAL_RULES_VERSION ? match.commands.length : match.legacyAircraftCommands
  return replay(match.seed, match.commands.slice(0, count), onFrame, legacyCommands, match.rulesVersion)
}

export function undo(session: Session, now = Date.now()): Session {
  const owner = session.undoOwner
  const last = session.match.commands.at(-1)
  if (!owner || last?.type !== 'commit' || last.owner !== owner || session.match.status !== 'active') {
    throw new Error('This commitment is locked')
  }
  const commands = session.match.commands.slice(0, -1)
  const game = replayMatch(session.match, commands.length)
  return { game, frames: session.frames, draft: { owner, cards: last.orders },
    match: { ...session.match, updatedAt: Math.max(session.match.updatedAt, now), commands } }
}

export function step(session: Session, now = Date.now()): Session {
  if (session.match.status !== 'active') throw new Error('Match is closed')
  const game = advance(session.game)
  const match = appended(session, game, { type: 'advance' }, now)
  if (match.gameVersion === HISTORICAL_RULES_VERSION) {
    match.gameVersion = HISTORICAL_GAME_VERSION
    match.legacyAircraftCommands = session.match.commands.length
  }
  return { game, match, frames: [...session.frames, frame(game, match.commands.length)] }
}

export function historicalState(session: Session, index: number): Game {
  const selected = session.frames[index]
  if (!selected) throw new Error('Unknown replay position')
  return replayMatch(session.match, selected.commands)
}

export function archive(session: Session, now = Date.now()): Match {
  if (session.match.status !== 'active') return session.match
  const endedAt = Math.max(now, session.match.updatedAt)
  return { ...session.match, status: 'abandoned', endedAt, updatedAt: endedAt }
}

export function resume(session: Session, now = Date.now()): Session {
  if (session.match.status === 'completed') throw new Error('Match already completed')
  return { ...session, match: { ...session.match, status: 'active', endedAt: undefined,
    updatedAt: Math.max(session.match.updatedAt, now) } }
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function owner(value: unknown): value is Owner {
  return value === 'WEST' || value === 'EAST'
}
function isCardList(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= 18 && value.every(id => typeof id === 'string' && id.length <= 12)
}
function timestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15
}
function parseCommand(value: unknown): Command {
  if (object(value)) {
    if (value.type === 'advance' && Object.keys(value).length === 1) return { type: 'advance' }
    if (value.type === 'commit' && Object.keys(value).length === 3 && owner(value.owner) && isCardList(value.orders)) {
      return { type: 'commit', owner: value.owner, orders: value.orders }
    }
  }
  throw new Error('Invalid match command')
}

export function readMatch(value: unknown): Session {
  if (!object(value) || value.schema !== 1 || (value.gameVersion !== GAME_VERSION && value.gameVersion !== HISTORICAL_GAME_VERSION &&
      value.gameVersion !== HISTORICAL_RULES_VERSION) ||
      (value.gameVersion === GAME_VERSION ? value.rulesVersion !== RULES_VERSION : value.rulesVersion !== HISTORICAL_RULES_VERSION) ||
      typeof value.id !== 'string' || !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value.id) ||
      typeof value.seed !== 'number' || !timestamp(value.startedAt) || !timestamp(value.updatedAt) ||
      value.updatedAt < value.startedAt || !Array.isArray(value.commands) || value.commands.length > 100_000 ||
      (value.status !== 'active' && value.status !== 'abandoned' && value.status !== 'completed') ||
      (value.status === 'active' ? value.endedAt !== undefined :
        !timestamp(value.endedAt) || value.endedAt !== value.updatedAt)) {
    throw new Error('Invalid or incompatible FULLSCALE match')
  }
  const legacy = value.legacyAircraftCommands
  if (legacy !== undefined && (value.gameVersion !== HISTORICAL_GAME_VERSION || typeof legacy !== 'number' ||
      !Number.isSafeInteger(legacy) || legacy < 1 || legacy >= value.commands.length ||
      !object(value.commands[legacy]) || value.commands[legacy].type !== 'advance')) {
    throw new Error('Invalid Aircraft rules transition')
  }
  const commands = value.commands.map(parseCommand)
  const match: Match = { schema: 1, gameVersion: value.gameVersion,
    rulesVersion: value.gameVersion === GAME_VERSION ? RULES_VERSION : HISTORICAL_RULES_VERSION,
    ...(legacy === undefined ? {} : { legacyAircraftCommands: legacy }),
    id: value.id, seed: value.seed, startedAt: value.startedAt, updatedAt: value.updatedAt,
    status: value.status, endedAt: value.endedAt as number | undefined, commands }
  const frames: Frame[] = []
  const game = replayMatch(match, commands.length, (state, count) => frames.push(frame(state, count)))
  if (Boolean(game.result) !== (match.status === 'completed')) throw new Error('Match status disagrees with its actions')
  return { match, game, frames }
}

export function serialize(session: Session): string {
  return JSON.stringify({ match: session.match, draft: session.draft, undoOwner: session.undoOwner })
}

export function restore(raw: string): Session {
  if (raw.length > SAVE_LIMIT) throw new Error('The saved match is too large')
  const value: unknown = JSON.parse(raw)
  if (!object(value)) throw new Error('Invalid save')
  const session = readMatch(value.match)
  if (value.draft !== undefined) {
    if (!object(value.draft) || !owner(value.draft.owner) || nextPlayer(session.game) !== value.draft.owner ||
        !isCardList(value.draft.cards) || session.match.status === 'completed') throw new Error('Invalid saved draft')
    validateProgram(session.game.players[value.draft.owner].hand, value.draft.cards)
    session.draft = { owner: value.draft.owner, cards: value.draft.cards }
  }
  if (value.undoOwner !== undefined) {
    const last = session.match.commands.at(-1)
    if (session.draft || !owner(value.undoOwner) || last?.type !== 'commit' || last.owner !== value.undoOwner) {
      throw new Error('Invalid saved commitment')
    }
    session.undoOwner = value.undoOwner
  }
  return session
}
