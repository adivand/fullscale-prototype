import { LANES, OWNERS } from '../engine/geometry'
import type { Cell, Lane, Owner } from '../engine/geometry'
import type { Card, Token } from './cards'
import type { LateralLeg } from './movement'

export type Slot = `${Owner}:${Lane}`
export const slotKey = (owner: Owner, lane: Lane): Slot => `${owner}:${lane}`
export const opponent = (owner: Owner): Owner => owner === 'WEST' ? 'EAST' : 'WEST'
export const idOrder = (a: string, b: string) => a < b ? -1 : a === b ? 0 : 1

export type Player = {
  hand: string[]
  drawPile: string[]
  staging: { cardId: string; twRemaining: number; returnTurn: number }[]
  ooc: { tokenId: string }[]
  committedOrders: string[] | null
  orderCursor: number
  activeLane?: Lane
  resources: number
  income: number
  intactCityIds: string[]
  ended: boolean
}
export const HISTORICAL_RULES_VERSION = 'P2.1'
export const RULES_VERSION = 'P2.3'
export type RulesVersion = typeof RULES_VERSION | typeof HISTORICAL_RULES_VERSION

export type Game = {
  version: RulesVersion
  seed: number
  turn: number
  phase: 'ORDER' | 'RESOLUTION' | 'FINISHED'
  beat: number
  rank: number
  players: Record<Owner, Player>
  cardRegistry: Record<string, Card>
  tokenRegistry: Record<string, Token>
  board: Partial<Record<string, string>>
  citySlots: Record<Slot, string[]>
  activationOrder: Record<Owner, string[]>
  activationStartingCells: Record<string, Cell>
  eventLog: Event[]
  result: Owner | null
}

type Payload = {
  DRAW: { owner: Owner; cardId: string; privateTo: Owner }
  RECOVER: { owner: Owner; cardId: string; privateTo: Owner }
  SIGNAL_NOTE: { owner: Owner; cardId: string; lane: Lane }
  END: { owner: Owner; cardId: string }
  COMMIT: { owner: Owner }
  OVER_BUDGET: { owner: Owner; estimate: number; available: number; privateTo: Owner }
  ACTION_REVEAL: { owner: Owner; cardId: string; lane?: Lane }
  PLAY_OK: { owner: Owner; cardId: string }
  PLAY_FAIL: { owner: Owner; cardId: string; reason: 'RESOURCES' | 'NO_LANE' | 'NO_TROOP' | 'OFF_BOARD'; movement?: { tokenId: string; origin: Cell; destination: Cell } }
  RESOURCE_PRODUCE: { owner: Owner; amount: number; oilRigs: number }
  RESOURCE_PAY: { owner: Owner; cardId: string; amount: number }
  STAGE: { owner: Owner; cardId: string; twRemaining: number; returnTurn: number }
  DEPLOY: { tokenId: string; cardId: string }
  CONSTRUCT: { tokenId: string; cardId: string; slot: Slot }
  INTENT: { tokenId: string; origin?: Cell; destination: Cell; path: readonly Cell[]; lateral?: readonly LateralLeg[] }
  CLASH: { tokenIds: [string, string]; powers: [number, number]; destroyed: string[] }
  SURPRISE: { attacker: string; defender: string; attackerPower: number; defenderPower: number; destroyed: string[] }
  PUSH: { tokenId: string; from: Cell; to: Cell }
  MOVE: { tokenId: string; destination: Cell; wrap?: { owner: Owner; origin: Cell; lane: Lane; path: readonly Cell[]; lateral: readonly LateralLeg[] } }
  BLOCKED: { tokenId: string }
  ACTIVATE: { tokenId: string }
  ACTIVATE_SKIPPED: { tokenId: string }
  CITY_ATTACK: { tokenId: string; slot: Slot; defender?: string }
  ATTACK_EMPTY: { tokenId: string; slot: Slot }
  ATTACK_DEFERRED: { tokenId: string; slot: Slot }
  CITY_DESTROY: { tokenId: string; slot: Slot }
  INFRA_DESTROY: { tokenId: string; slot: Slot }
  TOKEN_OOC: { tokenId: string; owner: Owner }
  MUTUAL_FINAL_DEFENSE: { attackers: [string, string]; slots: [Slot, Slot] }
  DEFERRED_ATTACK_PAIRING: { attackers: string[] }
  CLEANUP: { unused: Record<Owner, number> }
  WIN: { owner: Owner }
}
type EventInput = { [K in keyof Payload]: { type: K } & Payload[K] }[keyof Payload]
export type Event = EventInput & { id: number; turn: number; beat: number; rank: number; phase: Game['phase'] }

export function record(game: Game, event: EventInput): void {
  const { turn, beat, rank, phase } = game
  game.eventLog.push({ ...event, id: game.eventLog.length + 1, turn, beat, rank, phase })
}

export function production(game: Game, owner: Owner): number {
  return LANES.flatMap(lane => game.citySlots[slotKey(owner, lane)]).reduce((total, id) => {
    const token = game.tokenRegistry[id]
    return total + (token.kind === 'TROOP' ? 0 : token.production)
  }, 0)
}

export function sendOoc(game: Game, tokenId: string): void {
  const { owner } = game.tokenRegistry[tokenId]
  game.players[owner].ooc.push({ tokenId })
  record(game, { type: 'TOKEN_OOC', tokenId, owner })
}

export function boardTroops(game: Game) {
  return Object.entries(game.board).flatMap(([key, id]) => {
    const token = id && game.tokenRegistry[id]
    if (!token || token.kind !== 'TROOP') return []
    const [x, y] = key.split(',').map(Number)
    return [{ token, cell: { x, y } }]
  })
}

export function gameView(game: Game, viewer?: Owner, includeLog = true) {
  const players = Object.fromEntries(OWNERS.map(owner => {
    const player = game.players[owner]
    return [owner, {
      handCount: player.hand.length, drawCount: player.drawPile.length,
      committed: player.committedOrders !== null, resources: player.resources, income: player.income,
      nextIncome: production(game, owner), cityCount: player.intactCityIds.length, ended: player.ended,
      activeLane: player.activeLane,
      staging: player.staging.map(entry => ({ ...entry, card: game.cardRegistry[entry.cardId] })),
      ooc: player.ooc.map(({ tokenId }) => game.tokenRegistry[tokenId]),
      ...(owner === viewer ? { hand: player.hand.map(id => game.cardRegistry[id]), orders: player.committedOrders } : {}),
    }] as const
  }))
  return structuredClone({
    rulesVersion: game.version, turn: game.turn, phase: game.phase, beat: game.beat, rank: game.rank, result: game.result,
    hasNextRank: OWNERS.some(owner => game.rank < game.activationOrder[owner].length),
    players: players as Record<Owner, (typeof players)[string]>,
    board: boardTroops(game), activationOrder: game.activationOrder, activationStartingCells: game.activationStartingCells,
    citySlots: OWNERS.flatMap(owner => LANES.map(lane => ({
      owner, lane, key: slotKey(owner, lane), stack: game.citySlots[slotKey(owner, lane)].map(id => game.tokenRegistry[id]),
    }))),
    tokens: game.tokenRegistry,
    log: (includeLog ? game.eventLog : []).filter(event => !('privateTo' in event) || event.privateTo === viewer)
      .map((event, index) => event.type === 'ACTION_REVEAL' ?
        { ...event, id: index + 1, card: game.cardRegistry[event.cardId] } : { ...event, id: index + 1 }),
  })
}

export type View = ReturnType<typeof gameView>
export type ViewEvent = View['log'][number]
