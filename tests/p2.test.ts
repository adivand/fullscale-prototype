import { expect, it } from 'vitest'
import {
  automaticMove, BARRIERS, BORDERS, BOUNDARIES, cellKey, HEIGHT, LANES, laneOf, OWNERS, progress, route, WALLS, WIDTH,
} from '../src/engine/geometry'
import type { Cell, Lane, Military, Owner } from '../src/engine/geometry'
import { advance, commandDestination, commitOrders, createGame, gameView, replay, slotKey } from '../src/p2'
import type { Game } from '../src/p2'
import { resolveAttacks, resolveContact } from '../src/p2/combat'
import { production } from '../src/p2/state'
import { newSession, restore, SAVE_KEY, serialize } from '../src/p2/session'
import { siegeFixture } from './p2-fixtures'

const xy = (x: number, y: number): Cell => ({ x, y })
const cell = (owner: Owner, index: number, lane: Lane = 1) => route(owner, lane)[index]
const log = (game: Game, type: Game['eventLog'][number]['type']) => game.eventLog.filter(event => event.type === type)
const names = (game: Game, ids: string[]) => ids.map(id => game.cardRegistry[id].name)

function orders(game: Game, owner: Owner, top: string[]) {
  const remaining = [...game.players[owner].hand]
  const head = [...top, 'END'].map(name => {
    const index = remaining.findIndex(id => game.cardRegistry[id].name === name)
    if (index < 0) throw new Error(`Missing ${name} for ${owner}`)
    return remaining.splice(index, 1)[0]
  })
  return [...head, ...remaining]
}

function seal(game: Game, west: string[] = [], east: string[] = []) {
  return commitOrders(commitOrders(game, 'WEST', orders(game, 'WEST', west)), 'EAST', orders(game, 'EAST', east))
}

function finish(game: Game) {
  const start = game.turn
  while (game.turn === start && !game.result) game = advance(game)
  return game
}

function spawn(game: Game, owner: Owner, id: string, at: Cell, type: Military = 'LAND', power = 2) {
  game.tokenRegistry[id] = { kind: 'TROOP', owner, id, name: id, type, power, level: 1 }
  game.board[cellKey(at)] = id
}

function rig(game: Game, owner: Owner, lane: Lane, id: string) {
  game.tokenRegistry[id] = { id, name: 'Oil Rig', kind: 'INFRASTRUCTURE', owner, production: 1 }
  game.citySlots[slotKey(owner, lane)].push(id)
}

function leaveCities(game: Game, owner: Owner, ...lanes: Lane[]) {
  for (const lane of LANES) {
    if (lanes.includes(lane)) continue
    const id = game.citySlots[slotKey(owner, lane)].shift()!
    const player = game.players[owner]
    player.intactCityIds = player.intactCityIds.filter(city => city !== id)
    player.ooc.push({ tokenId: id })
  }
}

function attack(game: Game, tokenId: string, at: Cell) {
  resolveAttacks(game, [{ tokenId, cell: at }])
}

function move(tokenId: string, origin: Cell, destination: Cell) {
  return { tokenId, origin, destination, path: [destination] }
}

it('P2-TEST-01 · retained 6×8 geometry and exact mirrored snakes', () => {
  expect([WIDTH, HEIGHT, BORDERS, WALLS, BOUNDARIES]).toEqual([6, 8, [2, 4], { WEST: 0, EAST: 8 }, { NORTH: 0, SOUTH: 6 }])
  expect(BARRIERS).toHaveLength(21)
  for (const lane of LANES) {
    const a = lane * 2 - 1
    const west = route('WEST', lane)
    expect(west.map(cellKey)).toEqual([
      [a, 1], [a + 1, 1], [a + 1, 2], [a, 2], [a, 3], [a + 1, 3], [a + 1, 4], [a, 4],
      [a, 5], [a + 1, 5], [a + 1, 6], [a, 6], [a, 7], [a + 1, 7], [a + 1, 8], [a, 8],
    ].map(([x, y]) => cellKey({ x, y })))
    expect(new Set(west.map(cellKey)).size).toBe(16)
    expect(route('EAST', lane)).toEqual([...west].reverse())
    west.forEach((position, index) => {
      expect(laneOf(position)).toBe(lane)
      expect(progress('WEST', position)).toBe(index)
      expect(progress('EAST', position)).toBe(15 - index)
    })
  }
})

it('P2-TEST-02 · six disconnected City slots', () => {
  const game = createGame(42)
  expect(game.board).toEqual({})
  expect(Object.keys(game.citySlots)).toHaveLength(6)
  for (const owner of OWNERS) {
    expect(game.players[owner].intactCityIds).toHaveLength(3)
    for (const lane of LANES) {
      const stack = game.citySlots[slotKey(owner, lane)]
      expect(stack).toHaveLength(1)
      expect(game.tokenRegistry[stack[0]]).toMatchObject({ owner, kind: 'CITY' })
    }
  }
})

it('P2-TEST-03 · intact City income remains 3 through turn 10', () => {
  let game = createGame(42)
  while (game.turn < 10) {
    expect(game.players.WEST.resources).toBe(3)
    game = finish(seal(game))
  }
  expect(game.players.WEST.resources).toBe(3)
})

it('P2-TEST-04 · two Cities and two Rigs produce 4, including a Rig above ruins', () => {
  let game = createGame(42)
  leaveCities(game, 'WEST', 1, 2)
  rig(game, 'WEST', 3, 'rig1')
  rig(game, 'WEST', 2, 'rig2')
  game = finish(seal(game))
  expect(game.players.WEST.resources).toBe(4)
  spawn(game, 'EAST', 'attacker', cell('EAST', 15))
  attack(game, 'attacker', cell('EAST', 15))
  expect(game.players.WEST.resources).toBe(4)
  expect(production(game, 'WEST')).toBe(3)
  expect(game.citySlots['WEST:3']).toEqual(['rig1'])
  expect(finish(seal(game)).players.WEST.resources).toBe(3)
})

it('P2-TEST-05 · construction raises next-turn income and budget does not carry', () => {
  let game = advance(seal(createGame(42), ['L1', 'Oil Rig Construct']))
  expect(game.players.WEST.resources).toBe(1)
  expect(game.players.WEST.income).toBe(3)
  game = finish(game)
  expect(game.players.WEST.resources).toBe(4)
  expect(log(game, 'RESOURCE_PRODUCE').at(-2)).toMatchObject({ turn: 2, owner: 'WEST', amount: 4 })
})

it('P2-TEST-06 · all required opening Actions and printed costs', () => {
  const game = createGame(42)
  for (const owner of OWNERS) {
    const cards = game.players[owner].hand.map(id => game.cardRegistry[id])
    expect(cards).toHaveLength(9)
    expect(cards.slice(0, 8).map(card => card.name)).toEqual([
      'L1', 'L2', 'L3', 'END', 'Draw Card', 'Oil Rig Construct', 'Infantry Deploy', 'Command SOUTH',
    ])
    expect(cards[4].action).toMatchObject({ kind: 'INSTRUCTION', cost: 1, tw: 1 })
    expect(cards[5].action).toMatchObject({ kind: 'CONSTRUCT', cost: 2, tw: 1 })
  }
})

it('P2-TEST-07 · paid Draw Card adds one physical card outside the committed stack, even when empty', () => {
  for (const empty of [false, true]) {
    const game = createGame(42)
    if (empty) game.players.WEST.drawPile = []
    const initial = seal(game, ['Draw Card'])
    const next = advance(initial)
    const player = next.players.WEST
    const drawn = initial.players.WEST.drawPile[0]
    expect(player.resources).toBe(2)
    expect(player.drawPile.length).toBe(initial.players.WEST.drawPile.length - Number(!empty))
    expect(names(next, player.staging.map(entry => entry.cardId))).toEqual(['Draw Card'])
    expect(player.committedOrders).toEqual(initial.players.WEST.committedOrders)
    if (!empty) {
      expect(player.hand).toContain(drawn)
      expect(player.committedOrders).not.toContain(drawn)
      expect(gameView(next).log).not.toContainEqual(expect.objectContaining({ type: 'DRAW', cardId: drawn }))
    }
  }
})

it('P2-TEST-08 · Rig token shields a City independently of its staged source', () => {
  const game = advance(seal(createGame(42), ['L2', 'Oil Rig Construct']))
  const [city, tokenId] = game.citySlots['WEST:2']
  const entry = game.players.WEST.staging[0]
  expect(game.tokenRegistry[city].kind).toBe('CITY')
  expect(game.tokenRegistry[tokenId]).toMatchObject({ kind: 'INFRASTRUCTURE', production: 1 })
  expect(game.players.WEST.resources).toBe(1)
  expect(entry).toMatchObject({ twRemaining: 1, returnTurn: 3 })
  expect(entry.cardId).not.toBe(tokenId)
  const turn3 = finish(seal(finish(game)))
  expect(turn3.players.WEST.hand).toContain(entry.cardId)
  expect(turn3.citySlots['WEST:2']).toContain(tokenId)
})

it('P2-TEST-09 · recover at turn boundaries, never stage Signals', () => {
  const first = seal(createGame(42), ['L1', 'Infantry Deploy', 'Oil Rig Construct'])
  const played = advance(advance(first))
  const [infantry, construct] = played.players.WEST.staging
  expect(infantry).toMatchObject({ twRemaining: 0, returnTurn: 2 })
  expect(construct).toMatchObject({ twRemaining: 1, returnTurn: 3 })
  expect(played.players.WEST.hand).not.toContain(infantry.cardId)
  const second = finish(played)
  expect(second.players.WEST.hand).toContain(infantry.cardId)
  expect(second.players.WEST.hand).not.toContain(construct.cardId)
  expect(second.players.WEST.staging[0].twRemaining).toBe(0)
  expect(finish(seal(second)).players.WEST.hand).toContain(construct.cardId)
})

it('P2-TEST-10 · Troop, Infrastructure and City tokens go OOC independently of Actions', () => {
  let game = advance(advance(seal(createGame(42), ['L1', 'Infantry Deploy', 'Oil Rig Construct'])))
  const original = game.players.WEST.staging.map(entry => entry.cardId)
  const infantry = game.board[cellKey(cell('WEST', 1))]!
  const terminal = cell('EAST', 15)
  const origin = xy(2, 2)
  spawn(game, 'EAST', 'attacker', origin, 'LAND', 3)
  resolveContact(game, [move('attacker', origin, cell('WEST', 1))])
  delete game.board[cellKey(cell('WEST', 1))]
  game.board[cellKey(terminal)] = 'attacker'
  const [city, oil] = game.citySlots['WEST:1']
  attack(game, 'attacker', terminal)
  attack(game, 'attacker', terminal)
  expect(game.players.WEST.ooc).toEqual([infantry, oil, city].map(tokenId => ({ tokenId })))
  expect(game.players.WEST.staging.map(entry => entry.cardId)).toEqual(original)
  game = finish(seal(finish(game)))
  expect(game.players.WEST.hand).toEqual(expect.arrayContaining(original))
  expect(game.players.WEST.ooc).toHaveLength(3)
})

it('P2-TEST-11 · lane Signals and END consume zero actual beats', () => {
  let game = seal(createGame(42), ['L2', 'Infantry Deploy', 'L1', 'Command SOUTH'])
  game = advance(advance(advance(game)))
  expect(game.beat).toBe(2)
  expect(game.phase).toBe('RESOLUTION')
  expect(log(game, 'ACTION_REVEAL')).toMatchObject([{ beat: 1, lane: 2 }, { beat: 2, lane: 1 }])
  expect(log(game, 'PLAY_FAIL')).toMatchObject([{ reason: 'NO_TROOP' }])
})

it('P2-TEST-12 · latest lane is noted, global Instruction pairs across differing Signal counts', () => {
  const game = advance(seal(createGame(42), ['L1', 'L3', 'Draw Card'], ['L2', 'Infantry Deploy']))
  expect(game.players.WEST.activeLane).toBe(3)
  expect(log(game, 'SIGNAL_NOTE')).toMatchObject([{ lane: 1 }, { lane: 3 }, { lane: 2 }])
  expect(log(game, 'ACTION_REVEAL')).toMatchObject([{ beat: 1, lane: undefined }, { beat: 1, lane: 2 }])
  expect(log(game, 'PLAY_OK')).toHaveLength(2)
})

it('P2-TEST-13 · END keeps lower cards private while the opponent continues', () => {
  let game = seal(createGame(42), [], ['Draw Card', 'L2', 'Oil Rig Construct'])
  const west = gameView(game, 'WEST')
  expect(west.players.EAST).not.toHaveProperty('hand')
  expect(west.players.EAST).not.toHaveProperty('orders')
  expect(gameView(game).players.WEST).not.toHaveProperty('hand')
  expect(gameView(game).players.EAST.activeLane).toBeUndefined()
  game = advance(advance(advance(game)))
  expect(log(game, 'ACTION_REVEAL')).toMatchObject([{ owner: 'EAST' }, { owner: 'EAST' }])
  expect(log(game, 'END')).toMatchObject([{ owner: 'WEST' }, { owner: 'EAST' }])
  expect(game.players.WEST.hand).toHaveLength(9)
})

it('P2-TEST-14 · Command targets the furthest friendly Troop and fails free without one', () => {
  const game = createGame(42)
  spawn(game, 'WEST', 'front', cell('WEST', 5))
  spawn(game, 'WEST', 'rear', cell('WEST', 2))
  rig(game, 'EAST', 1, 'rig')
  const after = advance(seal(game, ['L1', 'Command SOUTH'], ['L1', 'Command SOUTH']))
  expect(after.board[cellKey(cell('WEST', 6))]).toBe('front')
  expect(after.board[cellKey(cell('WEST', 2))]).toBe('rear')
  expect(after.players.EAST.resources).toBe(3)
  expect(after.players.EAST.staging).toEqual([])
  expect(log(after, 'PLAY_FAIL')).toMatchObject([{ reason: 'NO_TROOP' }])
})

it('P2-TEST-15 · owner-relative Land Commands', () => {
  for (const owner of OWNERS) {
    expect(commandDestination(owner, 'LAND', cell(owner, 5), 'SOUTH')).toEqual(cell(owner, 6))
    expect(commandDestination(owner, 'LAND', cell(owner, 5), 'NORTH')).toEqual(cell(owner, 4))
    expect(commandDestination(owner, 'LAND', cell(owner, 0), 'NORTH')).toBeUndefined()
  }
})

it('P2-TEST-16 · compass-fixed Sea and Air Commands', () => {
  for (const owner of OWNERS) {
    expect(commandDestination(owner, 'SEA', xy(3, 4), 'NORTH')).toEqual(xy(2, 4))
    expect(commandDestination(owner, 'SEA', xy(2, 4), 'SOUTH')).toEqual(xy(3, 4))
    expect(commandDestination(owner, 'AIR', xy(3, 4), 'NORTH')).toEqual(xy(1, 4))
    expect(commandDestination(owner, 'AIR', xy(2, 4), 'SOUTH')).toEqual(xy(4, 4))
    expect(commandDestination(owner, 'SEA', xy(1, 4), 'NORTH')).toBeUndefined()
    expect(commandDestination(owner, 'AIR', xy(5, 4), 'SOUTH')).toBeUndefined()
  }
})

it('P2-TEST-17 · both Deploys create distinct index-1 Troops that activate that turn', () => {
  let game = advance(seal(createGame(42), ['L1', 'Infantry Deploy'], ['L1', 'Infantry Deploy']))
  for (const owner of OWNERS) {
    const id = game.board[cellKey(cell(owner, 1))]!
    expect(game.tokenRegistry[id]).toMatchObject({ kind: 'TROOP', owner })
    expect(game.players[owner].staging[0].cardId).not.toBe(id)
  }
  game = advance(advance(game))
  expect(log(game, 'ACTIVATE')).toHaveLength(2)
  for (const owner of OWNERS) expect(game.tokenRegistry[game.board[cellKey(cell(owner, 3))]!].owner).toBe(owner)
})

it('P2-TEST-18 · two-step auto geometry and Air final-only contact', () => {
  expect(automaticMove('WEST', 'LAND', cell('WEST', 12))).toMatchObject({ destination: cell('WEST', 14) })
  expect(automaticMove('WEST', 'SEA', xy(2, 2))).toMatchObject({ destination: xy(1, 4) })
  const game = createGame(42)
  spawn(game, 'WEST', 'air', xy(4, 2), 'AIR', 3)
  spawn(game, 'EAST', 'flyover', xy(1, 3))
  spawn(game, 'EAST', 'landing', xy(4, 4))
  let next = advance(seal(game))
  // Isolate the Air rank so the landing defender is stationary for this geometry test.
  next.activationOrder.EAST = []
  next = advance(next)
  expect(next.board[cellKey(xy(1, 3))]).toBe('flyover')
  expect(next.board[cellKey(xy(4, 4))]).toBe('air')
  expect(next.players.EAST.ooc).toContainEqual({ tokenId: 'landing' })
})

it('P2-TEST-19 · all Troops activate once, paired by progress and lane without Signals', () => {
  const game = createGame(42)
  spawn(game, 'WEST', 'w1', cell('WEST', 5, 1))
  spawn(game, 'WEST', 'w2', cell('WEST', 5, 2))
  spawn(game, 'WEST', 'lead', cell('WEST', 8, 3))
  spawn(game, 'EAST', 'e1', cell('EAST', 2, 2))
  const after = finish(seal(game))
  expect(log(after, 'ACTIVATE')).toMatchObject([
    { tokenId: 'lead', rank: 1 }, { tokenId: 'e1', rank: 1 }, { tokenId: 'w1', rank: 2 }, { tokenId: 'w2', rank: 3 },
  ])
})

it('P2-TEST-20 · simultaneous Clash, direct swap and stationary Surprise', () => {
  for (const scenario of ['stronger', 'tie', 'swap', 'surprise']) {
    const game = createGame(42)
    const a = xy(2, 2), b = xy(2, 4), landing = xy(2, 3)
    spawn(game, 'WEST', 'west', a, 'LAND', scenario === 'stronger' ? 3 : 2)
    spawn(game, 'EAST', 'east', b)
    const moves = [move('west', a, scenario === 'swap' || scenario === 'surprise' ? b : landing)]
    if (scenario !== 'surprise') moves.push(move('east', b, scenario === 'swap' ? a : landing))
    resolveContact(game, moves)
    expect(game.players.EAST.ooc).toEqual([{ tokenId: 'east' }])
    expect(game.players.WEST.ooc).toHaveLength(['tie', 'swap'].includes(scenario) ? 1 : 0)
    expect(log(game, scenario === 'surprise' ? 'SURPRISE' : 'CLASH')).toHaveLength(1)
  }
})

it('P2-TEST-21 · friendly Push is an atomic farthest-first chain', () => {
  for (const obstacle of ['none', 'enemy', 'wall']) {
    const game = createGame(42)
    const start = obstacle === 'wall' ? 13 : 0
    const at = (index: number) => cell('WEST', start + index)
    spawn(game, 'WEST', 'mover', at(0))
    spawn(game, 'WEST', 'near', at(1))
    spawn(game, 'WEST', 'far', at(2))
    if (obstacle === 'enemy') spawn(game, 'EAST', 'blocker', at(3))
    const before = { ...game.board }
    resolveContact(game, [move('mover', at(0), at(1))])
    if (obstacle === 'none') {
      expect(log(game, 'PUSH')).toMatchObject([{ tokenId: 'far' }, { tokenId: 'near' }])
      expect(game.board[cellKey(at(3))]).toBe('far')
    } else expect(game.board).toEqual(before)
    expect(game.players.WEST.ooc).toEqual([])
  }
})

it('P2-TEST-22 · terminal arrival attacks once and stays on the grid', () => {
  const game = createGame(42)
  spawn(game, 'WEST', 'west', cell('WEST', 13))
  rig(game, 'EAST', 1, 'shield')
  const after = advance(advance(seal(game)))
  expect(after.board[cellKey(cell('WEST', 15))]).toBe('west')
  expect(after.citySlots['EAST:1']).toEqual(['EAST-CITY-1'])
  expect(log(after, 'CITY_ATTACK')).toHaveLength(1)
})

it('P2-TEST-23 · terminal repeats strip two shields in different turns without moving', () => {
  let game = createGame(42)
  spawn(game, 'WEST', 'west', cell('WEST', 15))
  rig(game, 'EAST', 1, 'bottom')
  rig(game, 'EAST', 1, 'top')
  game = finish(seal(game))
  expect(game.citySlots['EAST:1']).toEqual(['EAST-CITY-1', 'bottom'])
  game = finish(seal(game))
  expect(game.citySlots['EAST:1']).toEqual(['EAST-CITY-1'])
  expect(log(game, 'MOVE')).toHaveLength(0)
  expect(log(game, 'CITY_ATTACK')).toHaveLength(2)
})

it('P2-TEST-24 · Order Push from index 14 attacks by the pushed Troop only', () => {
  for (const blocked of [false, true]) {
    const game = createGame(42)
    spawn(game, 'WEST', 'sea', xy(3, 8), 'SEA')
    spawn(game, 'WEST', 'pushed', cell('WEST', 14))
    if (blocked) spawn(game, 'WEST', 'terminal', cell('WEST', 15))
    // Make the printed NORTH command available in this isolated test.
    const north = game.players.WEST.drawPile.find(id => game.cardRegistry[id].name === 'Command NORTH') ??
      game.players.WEST.hand.find(id => game.cardRegistry[id].name === 'Command NORTH')!
    if (!game.players.WEST.hand.includes(north)) {
      game.players.WEST.drawPile = game.players.WEST.drawPile.filter(id => id !== north)
      game.players.WEST.hand.push(north)
    }
    const after = advance(seal(game, ['L2', 'Command NORTH']))
    expect(log(after, 'CITY_ATTACK')).toMatchObject(blocked ? [] : [{ tokenId: 'pushed', slot: 'EAST:1' }])
    expect(after.players.WEST.staging).toHaveLength(1)
  }
})

it('P2-TEST-25 · Land SOUTH attacks on terminal arrival or in place, NORTH retreats', () => {
  for (const start of [14, 15]) {
    const game = createGame(42)
    spawn(game, 'WEST', 'land', cell('WEST', start))
    const after = advance(seal(game, ['L1', 'Command SOUTH']))
    expect(log(after, 'CITY_ATTACK')).toHaveLength(1)
    expect(log(after, 'MOVE')).toHaveLength(start === 14 ? 1 : 0)
  }
  const game = createGame(42)
  spawn(game, 'WEST', 'land', cell('WEST', 15))
  const north = Object.values(game.cardRegistry).find(card => card.owner === 'WEST' && card.name === 'Command NORTH')!.id
  if (!game.players.WEST.hand.includes(north)) {
    game.players.WEST.drawPile = game.players.WEST.drawPile.filter(id => id !== north)
    game.players.WEST.hand.push(north)
  }
  const after = advance(seal(game, ['L1', 'Command NORTH']))
  expect(after.board[cellKey(cell('WEST', 14))]).toBe('land')
  expect(log(after, 'CITY_ATTACK')).toHaveLength(0)
})

it('P2-TEST-26 · Sea/Air Commands, Deploy and Instruction never directly attack in Order', () => {
  for (const type of ['SEA', 'AIR'] as const) {
    const game = createGame(42)
    spawn(game, 'WEST', 'troop', xy(2, 8), type)
    let after = seal(game, ['L1', 'Command SOUTH', 'Infantry Deploy', 'Draw Card'])
    after = advance(advance(advance(after)))
    expect(log(after, 'PLAY_OK')).toHaveLength(3)
    expect(after.board[cellKey(xy(type === 'SEA' ? 3 : 4, 8))]).toBe('troop')
    expect(log(after, 'CITY_ATTACK')).toHaveLength(0)
  }
})

it('P2-TEST-27 · a City stack loses top Rig, bottom Rig, then City to OOC', () => {
  const game = createGame(42)
  const terminal = cell('WEST', 15)
  spawn(game, 'WEST', 'troop', terminal)
  rig(game, 'EAST', 1, 'bottom')
  rig(game, 'EAST', 1, 'top')
  for (const defender of ['top', 'bottom', 'EAST-CITY-1']) {
    attack(game, 'troop', terminal)
    expect(game.players.EAST.ooc.at(-1)).toEqual({ tokenId: defender })
  }
  expect(game.citySlots['EAST:1']).toEqual([])
  expect(game.players.EAST.intactCityIds).toHaveLength(2)
})

it('P2-TEST-28 · Construct on a destroyed City slot adds production without revival', () => {
  const game = createGame(42)
  leaveCities(game, 'WEST', 1, 3)
  const next = advance(seal(game, ['L2', 'Oil Rig Construct']))
  expect(next.citySlots['WEST:2'].map(id => next.tokenRegistry[id].kind)).toEqual(['INFRASTRUCTURE'])
  expect(next.players.WEST.intactCityIds).toHaveLength(2)
  expect(production(next, 'WEST')).toBe(3)
})

it('P2-TEST-29 · defeat at third distinct City, with no twelve-turn limit', () => {
  let game = createGame(42)
  while (game.turn <= 12) game = finish(seal(game))
  expect(game.result).toBeNull()
  for (const lane of LANES) {
    const terminal = cell('WEST', 15, lane)
    spawn(game, 'WEST', `troop${lane}`, terminal)
    attack(game, `troop${lane}`, terminal)
    expect(game.result).toBe(lane === 3 ? 'WEST' : null)
  }
  expect(game.phase).toBe('FINISHED')
})

it('P2-TEST-30 · mutual final defense is independent of attacker order', () => {
  const game = createGame(42)
  leaveCities(game, 'WEST', 1)
  leaveCities(game, 'EAST', 1)
  const west = { tokenId: 'west', cell: cell('WEST', 15) }
  const east = { tokenId: 'east', cell: cell('EAST', 15) }
  spawn(game, 'WEST', west.tokenId, west.cell)
  spawn(game, 'EAST', east.tokenId, east.cell)
  const reverse = structuredClone(game)
  resolveAttacks(game, [west, east])
  resolveAttacks(reverse, [east, west])
  expect(game).toEqual(reverse)
  expect(game.result).toBeNull()
  expect(game.citySlots['WEST:1']).toHaveLength(1)
  expect(game.citySlots['EAST:1']).toHaveLength(1)
  expect(game.players.WEST.ooc.at(-1)).toEqual({ tokenId: 'west' })
  expect(game.players.EAST.ooc.at(-1)).toEqual({ tokenId: 'east' })
  expect(log(game, 'MUTUAL_FINAL_DEFENSE')).toHaveLength(1)
})

it('P2-TEST-31 · one lethal attack or a shield prevents the mutual-defense exception', () => {
  for (const shield of [false, true]) {
    const game = createGame(42)
    leaveCities(game, 'WEST', 1)
    leaveCities(game, 'EAST', 1)
    const west = { tokenId: 'a', cell: cell('WEST', 15) }
    const east = { tokenId: 'b', cell: cell('EAST', 15) }
    spawn(game, 'WEST', west.tokenId, west.cell)
    spawn(game, 'EAST', east.tokenId, east.cell)
    if (shield) rig(game, 'WEST', 1, 'rig')
    resolveAttacks(game, shield ? [west, east] : [west])
    expect(game.result).toBe('WEST')
    expect(log(game, 'MUTUAL_FINAL_DEFENSE')).toHaveLength(0)
    expect(game.players.WEST.intactCityIds).toHaveLength(1)
    if (shield) expect(game.players.WEST.ooc).toContainEqual({ tokenId: 'rig' })
  }
})

it('P2-TEST-32 · same seed and committed streams replay byte-for-byte through a victory', () => {
  const game = siegeFixture('victory')
  expect(game.game.result).toBe('WEST')
  expect(JSON.stringify(gameView(replay(game.game.seed, game.commands)))).toBe(JSON.stringify(gameView(game.game)))
  expect(JSON.stringify(replay(game.game.seed, game.commands))).toBe(JSON.stringify(game.game))
})

it('P2-TEST-33 · versioned save validates and projects hidden orders safely', () => {
  const fixture = siegeFixture('before-mutual')
  const encoded = serialize(fixture)
  expect(restore(encoded)).toEqual(fixture)
  expect(gameView(restore(encoded)!.game).players.WEST).not.toHaveProperty('orders')
  expect(gameView(restore(encoded)!.game, 'EAST').players.WEST).not.toHaveProperty('hand')
  expect(SAVE_KEY).toBe('fullscale.p2.session')
  expect(restore('{"version":1,"seed":42,"commands":[]}')).toBeUndefined()
  expect(restore('{"version":2,"seed":42,"commands":[{"type":"commit","owner":"WEST","orders":[{}]}]}')).toBeUndefined()
  expect(restore('{"version":2,"seed":42,"commands":[{"type":"advance","lane":3}]}')).toBeUndefined()
  expect(restore('{"version":2,"seed":42,"commands":[{"type":"advance"}]}')).toBeUndefined()
  expect(restore('x'.repeat(1_000_001))).toBeUndefined()
  expect(restore(serialize(newSession(1)))).toEqual(newSession(1))
})

it('validates paid Actions together and applies Construct before a same-beat terminal hit', () => {
  const game = createGame(42)
  spawn(game, 'WEST', 'attacker', cell('WEST', 15))
  const after = advance(seal(game, ['L1', 'Command SOUTH'], ['L1', 'Oil Rig Construct']))
  expect(log(after, 'ACTION_REVEAL')).toMatchObject([{ beat: 1 }, { beat: 1 }])
  expect(log(after, 'INFRA_DESTROY')).toHaveLength(1)
  expect(log(after, 'CITY_DESTROY')).toHaveLength(0)
  expect(after.players.EAST.staging).toHaveLength(1)
  expect(after.players.EAST.ooc).toHaveLength(1)
  expect(after.citySlots['EAST:1']).toEqual(['EAST-CITY-1'])
})

it('lane-dependent Actions before any Signal fail without spending or staging', () => {
  const game = advance(seal(createGame(42), ['Infantry Deploy'], ['Oil Rig Construct']))
  expect(log(game, 'PLAY_FAIL')).toMatchObject([{ reason: 'NO_LANE' }, { reason: 'NO_LANE' }])
  expect(log(game, 'RESOURCE_PAY')).toHaveLength(0)
  expect(game.players.WEST.staging).toHaveLength(0)
  expect(game.players.EAST.staging).toHaveLength(0)
  expect(game.board).toEqual({})
})

it('a Resolution Push and landing attack each resolve at most one layer in stable token order', () => {
  const game = createGame(42)
  spawn(game, 'WEST', 'sea', xy(3, 6), 'SEA')
  spawn(game, 'WEST', 'pushed', cell('WEST', 14))
  rig(game, 'EAST', 1, 'bottom')
  rig(game, 'EAST', 1, 'top')
  const after = advance(seal(game))
  after.activationOrder.WEST = ['sea', 'pushed']
  const moved = advance(after)
  expect(log(moved, 'DEFERRED_ATTACK_PAIRING')).toHaveLength(1)
  expect(log(moved, 'CITY_ATTACK')).toMatchObject([
    { tokenId: 'pushed', defender: 'top' }, { tokenId: 'sea', defender: 'bottom' },
  ])
  expect(moved.citySlots['EAST:1']).toEqual(['EAST-CITY-1'])
  expect(advance(moved).citySlots['EAST:1']).toEqual([])
})
