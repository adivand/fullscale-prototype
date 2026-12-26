import { describe, expect, it } from 'vitest'
import { cellKey, HEIGHT, inBounds, laneOf, lateralStep, OWNERS, WIDTH, wrapX } from '../src/engine/geometry'
import type { Cell, Owner } from '../src/engine/geometry'
import { advance, autoMovement, commandDestination, createGame, prepare, slotKey } from '../src/p21'
import type { Game } from '../src/p21'
import { statistics } from '../src/p21/analytics'
import { ACTIONS } from '../src/p21/cards'
import type { Direction } from '../src/p21/cards'
import { resolveContact } from '../src/p21/combat'
import { forecastCard, forecastTroop } from '../src/p21/forecast'
import { boardTroops, opponent } from '../src/p21/state'
import { aircraft21, addTroop, programNames } from './p21-fixtures'
import { commit, historicalState, restore, serialize, step } from '../src/p21/session'

const columns = {
  SEA: { NORTH: [6, 1, 2, 3, 4, 5], SOUTH: [2, 3, 4, 5, 6, 1] },
  AIR: { NORTH: [5, 6, 1, 2, 3, 4], SOUTH: [3, 4, 5, 6, 1, 2] },
} as const
const cells = Array.from({ length: WIDTH * HEIGHT }, (_, i) => ({ x: i % WIDTH + 1, y: Math.floor(i / WIDTH) + 1 }))
const last = (game: Game, offset: number) => game.eventLog.slice(offset)
const command = (owner: Owner, direction: Direction) => {
  const name = direction === 'NORTH' ? 'Command NORTH' : 'Command SOUTH'
  return { id: 'command', owner, name, action: ACTIONS[name] } as const
}
function move(game: Game, owner: Owner, direction: Direction, origin: Cell) {
  const effect = prepare(game, command(owner, direction), laneOf(origin))
  if (!('kind' in effect) || effect.kind !== 'MOVE') throw new Error('Expected a legal Command')
  return effect.move
}
function schedule(game: Game, west: string[] = [], east: string[] = []) {
  game.phase = 'RESOLUTION'
  game.activationOrder = { WEST: west, EAST: east }
  return advance(game)
}

describe('P2.3 cylindrical geometry', () => {
  it('wraps negative and positive offsets without repairing malformed cells', () => {
    expect([0, -1, 1, 6, 7, 8].map(wrapX)).toEqual([6, 5, 1, 6, 1, 2])
    for (const { x, y } of cells) for (const dx of [-1_000_007, -60, -13, -2, -1, 0, 1, 2, 13, 60, 1_000_007]) {
      const result = lateralStep({ x, y }, dx)
      expect(inBounds(result)).toBe(true)
      expect(result.y).toBe(y)
      expect(lateralStep(result, -dx)).toEqual({ x, y })
    }
    expect(inBounds({ x: 7, y: 4 })).toBe(false)
    expect(inBounds(lateralStep({ x: 1, y: 9 }, -1))).toBe(false)
    expect(commandDestination('WEST', 'SEA', { x: 0, y: 4 }, 'SOUTH')).toBeUndefined()
    expect(commandDestination('WEST', 'AIR', { x: 1, y: 9 }, 'NORTH')).toBeUndefined()
  })

  it.each(OWNERS)('exhausts Commands and forecasts for %s from every playable cell', owner => {
    for (const origin of cells) for (const type of ['SEA', 'AIR'] as const) for (const direction of ['NORTH', 'SOUTH'] as const) {
      const game = createGame(42)
      addTroop(game, owner, 'unit', origin, type, 2)
      const destination = { x: columns[type][direction][origin.x - 1], y: origin.y }
      const effect = move(game, owner, direction, origin)
      const forecast = forecastCard(game, command(owner, direction), laneOf(origin))
      expect(effect.destination).toEqual(destination)
      expect(effect.path).toHaveLength(type === 'SEA' ? 1 : 2)
      expect(forecast).toMatchObject({ kind: 'MOVE', forecast: { destination, resolvedDestination: destination, path: effect.path } })
      resolveContact(game, [effect])
      expect(game.board[cellKey(destination)]).toBe('unit')
      const back = direction === 'NORTH' ? 'SOUTH' : 'NORTH'
      resolveContact(game, [move(game, owner, back, destination)])
      expect(game.board).toEqual({ [cellKey(origin)]: 'unit' })
      expect(game.eventLog.some(event => event.type === 'CITY_ATTACK')).toBe(false)
    }
  })

  it.each(OWNERS)('exhausts automatic destinations, waypoints and one activation for %s', owner => {
    for (const origin of cells) for (const type of ['SEA', 'AIR'] as const) {
      const game = createGame(0)
      const unit = addTroop(game, owner, 'unit', origin, type, 3)
      const front = owner === 'WEST' ? HEIGHT : 1
      const delta = owner === 'WEST' ? 1 : -1
      const route = autoMovement(unit, origin)
      const forecast = forecastTroop(game, unit, origin)
      const next = schedule(game, owner === 'WEST' ? ['unit'] : [], owner === 'EAST' ? ['unit'] : [])
      const events = last(next, game.eventLog.length)
      const destination = origin.y === front ? origin : {
        x: type === 'AIR' ? origin.x : columns.SEA.NORTH[origin.x - 1],
        y: Math.max(1, Math.min(HEIGHT, origin.y + 2 * delta)),
      }
      expect(boardTroops(next).map(({ cell }) => cell)).toEqual([destination])
      expect(forecast).toMatchObject({ destination, resolvedDestination: destination })
      expect(events.filter(event => event.type === 'ACTIVATE')).toHaveLength(1)
      const attacks = events.filter(event => event.type === 'CITY_ATTACK')
      expect(attacks).toHaveLength(destination.y === front ? 1 : 0)
      if (attacks.length) expect(attacks[0]).toMatchObject({ slot: slotKey(opponent(owner), laneOf(destination)) })
      if (origin.y === front) {
        expect(route).toEqual({ breach: true })
        expect(events.some(event => event.type === 'INTENT')).toBe(false)
      } else {
        if (route.breach) throw new Error('Unexpected stationary activation')
        expect(route.route.every(inBounds)).toBe(true)
        expect(events).toContainEqual(expect.objectContaining({ type: 'INTENT', destination, path: forecast.path }))
        if (type === 'AIR') {
          expect(route.route[2]).toEqual({ x: columns.AIR.NORTH[origin.x - 1], y: origin.y + delta })
          expect(route.lateral?.map(({ dx }) => dx)).toEqual([-2, 2])
          expect(route.lateral?.filter(leg => leg.crossing !== undefined)).toHaveLength(origin.x <= 2 ? 2 : 0)
        }
      }
    }
  })

  it('keeps Aircraft commands and automatic flight atomic through occupied wrapped transit cells', () => {
    const game = createGame(0)
    addTroop(game, 'WEST', 'air', { x: 1, y: 3 }, 'AIR', 3)
    addTroop(game, 'EAST', 'airCommandTransit', { x: 6, y: 3 }, 'LAND', 9)
    addTroop(game, 'EAST', 'airMidpoint', { x: 5, y: 4 }, 'LAND', 9)
    const next = schedule(game, ['air'])
    expect(next.board).toEqual({ '1,5': 'air', '6,3': 'airCommandTransit', '5,4': 'airMidpoint' })
    resolveContact(game, [move(game, 'WEST', 'NORTH', { x: 1, y: 3 })])
    expect(game.board).toEqual({ '5,3': 'air', '6,3': 'airCommandTransit', '5,4': 'airMidpoint' })
  })
})

describe('P2.3 wrapped contact', () => {
  const origin = { x: 6, y: 4 }, destination = { x: 1, y: 4 }
  it.each([[3, 2, ['defender']], [2, 2, ['defender']], [1, 2, ['boat', 'defender']], [1, 3, ['boat']]])(
    'resolves Surprise %i vs %i', (power, defense, destroyed) => {
      const game = createGame(0)
      addTroop(game, 'WEST', 'boat', origin, 'SEA', power)
      addTroop(game, 'EAST', 'defender', destination, 'LAND', defense)
      resolveContact(game, [move(game, 'WEST', 'SOUTH', origin)])
      expect(game.eventLog).toContainEqual(expect.objectContaining({ type: 'SURPRISE', destroyed }))
      expect(statistics(game).players.WEST.wrappedCombat).toBe(1)
    },
  )

  it.each([['clash', 2, 2], ['clash', 3, 2], ['swap', 2, 2], ['vacated', 2, 2]] as const)(
    'resolves paired %s at Power %i vs %i', (kind, westPower, eastPower) => {
      const game = createGame(0)
      addTroop(game, 'WEST', 'boat', origin, 'SEA', westPower)
      const east = { x: kind === 'clash' ? 2 : 1, y: 4 }
      addTroop(game, 'EAST', 'east', east, 'SEA', eastPower)
      const first = move(game, 'WEST', 'SOUTH', origin)
      const second = move(game, 'EAST', kind === 'vacated' ? 'SOUTH' : 'NORTH', east)
      const mirroredOrder = structuredClone(game)
      resolveContact(game, [first, second])
      resolveContact(mirroredOrder, [second, first])
      expect(game).toEqual(mirroredOrder)
      if (kind === 'vacated') expect(game.board).toEqual({ '1,4': 'boat', '2,4': 'east' })
      else {
        expect(game.eventLog).toContainEqual(expect.objectContaining({ type: 'CLASH' }))
        expect(game.board).toEqual(westPower === eastPower ? {} : { '1,4': 'boat' })
      }
    },
  )

  it.each(['single', 'recursive', 'blocked'])('keeps wrapped friendly Push %s on the snake', kind => {
    const game = createGame(0)
    addTroop(game, 'WEST', 'boat', origin, 'SEA', 2)
    addTroop(game, 'WEST', 'near', destination, 'LAND', 2)
    if (kind !== 'single') addTroop(game, 'WEST', 'far', { x: 1, y: 5 }, 'LAND', 2)
    if (kind === 'blocked') addTroop(game, 'EAST', 'enemy', { x: 2, y: 5 }, 'LAND', 2)
    const boardBefore = { ...game.board }
    resolveContact(game, [move(game, 'WEST', 'SOUTH', origin)])
    if (kind === 'blocked') {
      expect(game.board).toEqual(boardBefore)
      expect(game.eventLog).toContainEqual(expect.objectContaining({ type: 'BLOCKED', tokenId: 'boat' }))
    } else {
      expect(game.board).toMatchObject({ '1,4': 'boat', '1,5': 'near' })
      if (kind === 'recursive') expect(game.board['2,5']).toBe('far')
    }
    expect(game.players.WEST.ooc).toEqual([])
  })

  it.each(['friendly', 'enemy', 'final-defense'] as const)('resolves a wrapped terminal attack with %s', kind => {
    const game = createGame(0)
    const boat = addTroop(game, 'WEST', 'boat', { x: 1, y: 6 }, 'SEA', 2)
    let opposingRank: string[] = []
    if (kind !== 'final-defense') {
      addTroop(game, kind === 'friendly' ? 'WEST' : 'EAST', 'occupant', { x: 6, y: 8 }, 'LAND', 2)
      if (kind === 'friendly') addTroop(game, 'WEST', 'blocker', { x: 5, y: 8 }, 'LAND', 2)
    } else {
      addTroop(game, 'EAST', 'opposing', { x: 1, y: 1 }, 'LAND', 2)
      opposingRank = ['opposing']
      game.players.WEST.intactCityIds = ['WEST-CITY-1']
      game.players.EAST.intactCityIds = ['EAST-CITY-3']
    }
    const prediction = forecastTroop(game, boat, { x: 1, y: 6 })
    const next = schedule(game, ['boat'], opposingRank)
    const events = last(next, game.eventLog.length)
    if (kind === 'friendly') {
      expect(prediction).toMatchObject({ outcome: 'BLOCKED', citySlot: undefined })
      expect(events.some(event => event.type === 'CITY_ATTACK')).toBe(false)
      expect(next.board).toEqual(game.board)
    } else {
      expect(prediction.citySlot).toBe('EAST:3')
      expect(events).toContainEqual(expect.objectContaining({ type: 'CITY_ATTACK', tokenId: 'boat', slot: 'EAST:3' }))
      if (kind === 'enemy') {
        expect(events).toContainEqual(expect.objectContaining({ type: 'SURPRISE', destroyed: ['occupant'] }))
        expect(next.players.EAST.intactCityIds).not.toContain('EAST-CITY-3')
      } else {
        expect(events).toContainEqual(expect.objectContaining({ type: 'MUTUAL_FINAL_DEFENSE' }))
        expect(next.result).toBeNull()
      }
    }
  })

  it('charges once, recovers the Command next turn and preserves the trace through replay', () => {
    let session = aircraft21('P2.3')
    while (session.game.phase === 'RESOLUTION') session = step(session)
    // West Aircraft in L3 is at x=6, so a South Command crosses to x=2.
    session = commit(session, 'WEST', programNames(session, 'WEST', ['L3', 'Command SOUTH', 'END']))
    session = commit(session, 'EAST', programNames(session, 'EAST', ['END']))
    const resources = session.game.players.WEST.resources
    session = step(session)
    expect(session.game.players.WEST.resources).toBe(resources - 1)
    expect(session.game.players.WEST.staging).toContainEqual({ cardId: 'WEST-A8', returnTurn: session.game.turn + 1, twRemaining: 0 })
    const frame = session.frames.length - 1
    const wrapped = session.game.eventLog.find(event => event.type === 'MOVE' && event.phase === 'ORDER' && event.wrap)
    expect(wrapped).toMatchObject({ destination: { x: 2, y: 3 }, wrap: { origin: { x: 6, y: 3 }, lane: 1, lateral: [{ dx: 2, crossing: 0 }] } })
    const turn = session.game.turn
    while (session.game.turn === turn) session = step(session)
    expect(session.game.players.WEST.hand).toContain('WEST-A8')
    const loaded = restore(serialize(session))
    expect(loaded.game).toEqual(session.game)
    expect(historicalState(loaded, frame).eventLog).toContainEqual(wrapped)
  })
})
