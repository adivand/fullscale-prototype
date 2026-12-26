import { describe, expect, it } from 'vitest'
import { cellKey, HEIGHT, LANES, OWNERS, pathStep, route } from '../src/engine/geometry'
import type { Cell, Military, Owner } from '../src/engine/geometry'
import { advance, analyzeProgram, autoMovement, commandDestination, commitOrders, createGame, prepare, slotKey } from '../src/p21'
import type { Game } from '../src/p21'
import { forecastCard, forecastTroop } from '../src/p21/forecast'
import { resolveContact, terminal } from '../src/p21/combat'
import type { Move } from '../src/p21/combat'
import { boardTroops, opponent } from '../src/p21/state'
import { ACTIONS, OPENING, SUPPLY } from '../src/p21/cards'
import type { Troop } from '../src/p21/cards'

export function addTroop(game: Game, owner: Owner, id: string, cell: Cell, type: Military, power: number): Troop {
  const unit: Troop = { kind: 'TROOP', owner, id, name: { LAND: 'Infantry', SEA: 'Patrol Boat', AIR: 'Aircraft' }[type],
    type, level: 1, power }
  game.tokenRegistry[id] = unit
  game.board[cellKey(cell)] = id
  return unit
}

const position = (x: number, y: number) => ({ x, y })
const orders = (game: Game, owner: Owner, names: string[] = ['END']) => {
  const hand = game.players[owner].hand
  const prefix = names.map(name => hand.find(id => game.cardRegistry[id].name === name)!)
  return [...prefix, ...hand.filter(id => !prefix.includes(id))]
}
const start = (game: Game, west?: string[], east?: string[]) =>
  commitOrders(commitOrders(game, 'WEST', orders(game, 'WEST', west)), 'EAST', orders(game, 'EAST', east))
function finishTurn(game: Game) {
  const turn = game.turn
  while (!game.result && game.turn === turn) game = advance(game)
  return game
}
const move = (tokenId: string, origin: Cell, destination: Cell): Move => ({ tokenId, origin, destination, path: [destination] })

describe('P2.1 economy and programming', () => {
  it('uses only the eight fixed starting cards and never draws during turn start', () => {
    let game = createGame(42)
    for (let turn = 1; turn <= 5; turn++) {
      for (const owner of OWNERS) {
        const { hand, drawPile, resources } = game.players[owner]
        expect(hand.map(id => game.cardRegistry[id].name)).toEqual(OPENING)
        expect(drawPile.map(id => game.cardRegistry[id].name).sort()).toEqual([...SUPPLY].sort())
        expect(new Set([...hand, ...drawPile]).size).toBe(18)
        expect(resources).toBe(3)
      }
      game = finishTurn(start(game))
    }
    expect(game.eventLog.some(event => event.type === 'DRAW')).toBe(false)
  })

  it('draws just one, pays even when empty, and returns Draw Card and Oil Rig on the next turn', () => {
    let game = start(createGame(42), ['L1', 'Draw Card', 'Oil Rig', 'END'])
    const { committedOrders, drawPile } = game.players.WEST
    const drawn = drawPile[0]
    game = advance(game)
    expect(game.players.WEST.hand).toContain(drawn)
    expect(committedOrders).not.toContain(drawn)
    expect(game.players.WEST.drawPile).toHaveLength(9)
    game = advance(game)
    expect(game.players.WEST.resources).toBe(0)
    expect(game.players.WEST.staging.map(entry => [entry.twRemaining, entry.returnTurn])).toEqual([[0, 2], [0, 2]])
    const rig = game.citySlots[slotKey('WEST', 1)].at(-1)!
    game = finishTurn(game)
    expect(game.players.WEST.resources).toBe(4)
    expect(game.citySlots[slotKey('WEST', 1)]).toContain(rig)
    expect(game.players.WEST.hand).toEqual(expect.arrayContaining(orders(createGame(42), 'WEST')))
    game.players.WEST.drawPile = []
    game = advance(start(game, ['Draw Card', 'END']))
    expect(game.players.WEST.resources).toBe(3)
    expect(game.players.WEST.staging).toHaveLength(1)
    expect(game.eventLog.filter(event => event.type === 'DRAW')).toHaveLength(1)
  })

  it('preserves printed TW 1 and 2 and does not return destroyed Assets', () => {
    let game = createGame(5)
    const names = ['Patrol Boat Deploy', 'Aircraft Deploy']
    const ids = names.map(name => game.players.WEST.drawPile.find(id => game.cardRegistry[id].name === name)!)
    game.players.WEST.drawPile = game.players.WEST.drawPile.filter(id => !ids.includes(id))
    game.players.WEST.hand.push(...ids)
    game.players.WEST.resources = 5
    game = start(game, ['L1', names[0], 'L2', names[1], 'END'])
    game = advance(advance(game))
    expect(game.players.WEST.staging.map(entry => entry.returnTurn)).toEqual([3, 4])
    const ship = `${ids[0]}-T1`
    addTroop(game, 'EAST', 'hunter', position(1, 1), 'AIR', 3)
    resolveContact(game, [move('hunter', position(1, 1), position(2, 1))])
    game = finishTurn(game)
    expect(game.players.WEST.hand).not.toContain(ids[0])
    game = finishTurn(start(game))
    expect(game.players.WEST.hand).toContain(ids[0])
    expect(game.players.WEST.hand).not.toContain(ids[1])
    game = finishTurn(start(game))
    expect(game.players.WEST.hand).toContain(ids[1])
    expect(game.players.WEST.ooc).toContainEqual({ tokenId: ship })
  })

  it('accepts overplaying, rejects the costly middle Action for free, and plays a cheaper later Action', () => {
    const game = createGame(42)
    game.players.WEST.resources = 2
    const names = ['L1', 'Infantry Deploy', 'Oil Rig', 'Draw Card', 'END']
    const draft = orders(game, 'WEST', names)
    const estimate = analyzeProgram(draft.map(id => game.cardRegistry[id]), 2)
    expect(estimate).toMatchObject({ estimate: 4, over: 2, firstUnaffordable: 'WEST-A6' })
    const resolved = advance(advance(advance(start(game, names))))
    expect(resolved.players.WEST.resources).toBe(0)
    expect(resolved.players.WEST.hand).toContain('WEST-A6')
    expect(resolved.players.WEST.staging.map(entry => entry.cardId)).toEqual(['WEST-A7', 'WEST-A5'])
  })
})

describe('P2.1 simultaneous combat and terminal rows', () => {
  it.each([[3, 2, ['defender']], [2, 2, ['defender']], [1, 2, ['attacker', 'defender']],
    [2, 3, ['attacker', 'defender']], [1, 3, ['attacker']]] as const)(
    'resolves Surprise %i vs %i without changing stored Power', (attackerPower, defenderPower, destroyed) => {
      const game = createGame(0)
      const origin = position(2, 4)
      const destination = position(2, 5)
      const attacker = addTroop(game, 'WEST', 'attacker', origin, 'LAND', attackerPower)
      const defender = addTroop(game, 'EAST', 'defender', destination, 'SEA', defenderPower)
      resolveContact(game, [move(attacker.id, origin, destination)])
      expect(game.eventLog.find(event => event.type === 'SURPRISE')).toMatchObject({ attackerPower, defenderPower, destroyed })
      expect(game.tokenRegistry.attacker).toMatchObject({ power: attackerPower })
      expect(game.tokenRegistry.defender).toMatchObject({ power: defenderPower })
      expect(OWNERS.flatMap(owner => game.players[owner].ooc.map(entry => entry.tokenId))).toEqual(destroyed)
      expect(ACTIONS['Infantry Deploy'].troop.power).toBe(2)
      expect(ACTIONS['Patrol Boat Deploy'].troop.power).toBe(2)
    },
  )

  it.each(OWNERS)('clamps Air and Sea without extra contact or lateral drift for %s', owner => {
    const row = owner === 'WEST' ? 8 : 1
    const back = owner === 'WEST' ? -1 : 1
    for (let x = 1; x <= 6; x++) {
      for (const distance of [1, 2, 3]) {
        const cell = position(x, row + back * distance)
        const y = row + back * Math.max(0, distance - 2)
        const air = autoMovement({ owner, type: 'AIR' }, cell)
        const sea = autoMovement({ owner, type: 'SEA' }, cell)
        expect(air).toMatchObject({ breach: false, destination: { x, y } })
        expect(sea).toMatchObject({ breach: false, destination: { x: x === 1 ? 2 : x - 1, y } })
        if (!air.breach) expect(new Set([cell, ...air.route].map(cellKey)).size).toBe(air.route.length + 1)
      }
      for (const type of ['LAND', 'SEA', 'AIR'] as const) expect(autoMovement({ owner, type }, { x, y: row })).toEqual({ breach: true })
    }
  })

  it.each([
    ['WEST', 4, 3, 2, 4, 5], ['WEST', 6, 2, 4, 3, 4],
    ['EAST', 4, 6, 2, 5, 4], ['EAST', 6, 7, 4, 6, 5],
    ['WEST', 1, 3, 1, 4, 5], ['EAST', 2, 6, 1, 5, 4],
    ['WEST', 3, 3, 1, 4, 5],
  ] as const)('flies North first for %s from (%i,%i)', (owner, x, y, north, middle, final) => {
    const origin = position(x, y)
    const move = autoMovement({ owner, type: 'AIR' }, origin)
    const northSteps = Array.from({ length: x - north }, (_, i) => position(x - i - 1, y))
    const returnSteps = Array.from({ length: x - north }, (_, i) => position(north + i + 1, middle))
    expect(move).toEqual({ breach: false, destination: position(x, final),
      route: [...northSteps, position(north, middle), ...returnSteps, position(x, final)] })
  })

  it.each(OWNERS)('resolves a single atomic Aircraft activation and City hit for %s near terminal', owner => {
    const wall = owner === 'WEST' ? 8 : 1
    const forward = owner === 'WEST' ? 1 : -1
    const other = opponent(owner)
    for (const distance of [0, 1, 2]) {
      const origin = position(6, wall - forward * distance)
      const destination = position(6, wall)
      const game = createGame(0)
      const air = addTroop(game, owner, 'air', origin, 'AIR', 3)
      const midpoint = position(4, origin.y + forward)
      if (distance) addTroop(game, other, 'transit', midpoint, 'LAND', 9)
      const slot = slotKey(other, 3)
      game.tokenRegistry.rig = { id: 'rig', owner: other, kind: 'INFRASTRUCTURE', name: 'Oil Rig', production: 1 }
      game.citySlots[slot].push('rig')
      // Isolate this scheduled rank so an enemy at the midpoint is stationary.
      game.phase = 'RESOLUTION'
      game.activationOrder[owner] = [air.id]
      const forecast = forecastTroop(game, air, origin)
      const next = advance(game)
      const events = next.eventLog.slice(game.eventLog.length)
      expect(forecast).toMatchObject({ destination, citySlot: slot, collision: undefined })
      expect(next.board[cellKey(destination)]).toBe(air.id)
      expect(next.citySlots[slot]).toEqual([other + '-CITY-3'])
      expect(events.filter(event => event.type === 'ACTIVATE')).toMatchObject([{ tokenId: air.id }])
      expect(events.filter(event => event.type === 'CITY_ATTACK')).toMatchObject([{ tokenId: air.id, slot }])
      expect(events.filter(event => event.type === 'MOVE')).toHaveLength(Number(distance > 0))
      expect(events.some(event => event.type === 'CLASH' || event.type === 'SURPRISE')).toBe(false)
      expect(advance(next).eventLog.filter(event => event.type === 'ACTIVATE')).toHaveLength(1)
      if (distance) {
        expect(next.board[cellKey(midpoint)]).toBe('transit')
        expect(forecast.path).toContainEqual(midpoint)
        expect(events.filter(event => event.type === 'INTENT')).toMatchObject([{ path: forecast.path, destination }])
      } else expect(forecast.path).toEqual([])
    }
  })

  it.each(OWNERS)('keeps %s Aircraft Commands lateral and deployment on its own entry row', owner => {
    const game = createGame(0)
    const origin = position(4, 4)
    addTroop(game, owner, 'air', origin, 'AIR', 3)
    for (const [direction, x] of [['NORTH', 2], ['SOUTH', 6]] as const) {
      const name = `Command ${direction}` as const
      const forecast = forecastCard(game, { id: 'command', owner, name, action: ACTIONS[name] }, 2)
      expect(forecast).toMatchObject({ kind: 'MOVE', forecast: { origin, destination: position(x, 4), path: [position(x, 4)] } })
    }
    for (const lane of LANES) {
      const name = 'Aircraft Deploy'
      const [entry, destination] = route(owner, lane)
      expect(forecastCard(game, { id: 'deploy', owner, name, action: ACTIONS[name] }, lane)).toMatchObject({
        kind: 'DEPLOY', forecast: { origin: entry, destination, path: [destination] },
      })
    }
  })

  it.each(OWNERS)('walks the complete snake in all lanes for %s and stops at the first terminal cell', owner => {
    for (const lane of LANES) {
      const path = route(owner, lane)
      for (let index = 0; index < path.length; index++) {
        const cell = path[index]
        const arrived = index >= 14
        expect(terminal({ owner }, cell)).toBe(arrived)
        expect(commandDestination(owner, 'LAND', cell, 'NORTH')).toEqual(path[index - 1])
        expect(commandDestination(owner, 'LAND', cell, 'SOUTH')).toEqual(arrived ? cell : path[index + 1])
        if (!arrived) expect(autoMovement({ owner, type: 'LAND' }, cell)).toMatchObject({ destination: path[Math.min(index + 2, 14)] })
      }
    }
  })

  it.each(OWNERS)('distinguishes legal compass Commands from a furthest-Troop boundary failure for %s', owner => {
    const game = createGame(0)
    const front = [...route(owner, 3)].reverse().find(cell => cell.x === 6)!
    const rear = route(owner, 3)[0]
    const unit = addTroop(game, owner, 'front', front, 'SEA', 2)
    addTroop(game, owner, 'rear', rear, 'LAND', 2)
    const south = game.cardRegistry[`${owner}-A8`]
    expect(prepare(game, south, 3)).toEqual({ reason: 'OFF_BOARD', movement: {
      tokenId: 'front', origin: front, destination: position(7, front.y) } })
    expect(commandDestination(owner, unit.type, front, 'NORTH')).toEqual(position(5, front.y))
    expect(commandDestination(owner, 'AIR', position(2, front.y), 'SOUTH')).toEqual(position(4, front.y))
    expect(commandDestination(owner, 'AIR', position(2, front.y), 'NORTH')).toBeUndefined()
  })

  it.each(OWNERS)('attacks exactly once on terminal entry and once on a later activation for %s', owner => {
    const other = owner === 'WEST' ? 'EAST' : 'WEST'
    for (const type of ['LAND', 'SEA', 'AIR'] as const) {
      let game = createGame(0)
      const path = route(owner, 1)
      const origin = type === 'LAND' ? path[13] : position(2, owner === 'WEST' ? 7 : 2)
      addTroop(game, owner, 'mover', origin, type, 2)
      const slot = slotKey(other, 1)
      game.tokenRegistry.rig = { id: 'rig', owner: other, kind: 'INFRASTRUCTURE', name: 'Oil Rig', production: 1 }
      game.citySlots[slot].push('rig')
      game = finishTurn(start(game))
      expect(game.eventLog.filter(event => event.type === 'CITY_ATTACK')).toHaveLength(1)
      expect(game.citySlots[slot]).toHaveLength(1)
      game = finishTurn(start(game))
      expect(game.eventLog.filter(event => event.type === 'CITY_ATTACK')).toHaveLength(2)
      expect(game.citySlots[slot]).toHaveLength(0)
      expect(Object.values(game.board)).toContain('mover')
    }
  })

  it.each(OWNERS)('attacks on an Order Push into the row, and only once when forced within that row for %s', owner => {
    const game = createGame(0)
    const path = route(owner, 1)
    addTroop(game, owner, 'entrant', path[12], 'LAND', 2)
    addTroop(game, owner, 'pushed', path[13], 'LAND', 2)
    addTroop(game, owner, 'already-terminal', path[14], 'LAND', 2)
    resolveContact(game, [move('entrant', path[12], path[13])])
    expect(game.board[cellKey(path[14])]).toBe('pushed')
    expect(game.board[cellKey(path[15])]).toBe('already-terminal')
    expect(game.eventLog.filter(event => event.type === 'CITY_ATTACK')).toMatchObject([{ tokenId: 'pushed' }])
  })

  it('follows a vacated origin without Surprise and blocks when the opposing dependency cannot vacate', () => {
    const game = createGame(0)
    const w = position(4, 6), e = position(3, 6), clear = position(2, 6)
    addTroop(game, 'WEST', 'a', w, 'LAND', 2)
    addTroop(game, 'EAST', 'b', e, 'LAND', 2)
    const normal = structuredClone(game)
    resolveContact(normal, [move('a', w, e), move('b', e, clear)])
    expect(normal.board).toEqual({ [cellKey(e)]: 'a', [cellKey(clear)]: 'b' })
    expect(normal.eventLog.some(event => event.type === 'SURPRISE')).toBe(false)

    const next = pathStep('EAST', clear, 1)!
    addTroop(game, 'EAST', 'ally', clear, 'LAND', 2)
    addTroop(game, 'WEST', 'blocker', next, 'LAND', 2)
    const board = structuredClone(game.board)
    resolveContact(game, [move('b', e, clear), move('a', w, e)])
    expect(game.board).toEqual(board)
    expect(game.eventLog.filter(event => event.type === 'BLOCKED')).toHaveLength(2)
  })

  it('skips dead scheduled Troops and activates displaced survivors from their current locations', () => {
    const game = createGame(0)
    const path = route('WEST', 1)
    addTroop(game, 'WEST', 'moving', path[11], 'LAND', 2)
    addTroop(game, 'WEST', 'displaced', path[13], 'LAND', 2)
    game.activationOrder.WEST = ['moving', 'destroyed-earlier', 'displaced']
    game.phase = 'RESOLUTION'
    const pushed = advance(game)
    expect(pushed.board[cellKey(path[14])]).toBe('displaced')
    const skipped = advance(pushed)
    expect(skipped.eventLog.at(-1)).toMatchObject({ type: 'ACTIVATE_SKIPPED', tokenId: 'destroyed-earlier' })
    const activated = advance(skipped)
    expect(activated.eventLog.filter(event => event.type === 'CITY_ATTACK')).toMatchObject([
      { tokenId: 'displaced' }, { tokenId: 'displaced' },
    ])
    expect(activated.eventLog.filter(event => event.type === 'ACTIVATE').map(event => event.tokenId)).toEqual(['moving', 'displaced'])
  })
})

describe('P2.1 placement and City-stack simultaneity', () => {
  it.each([true, false])('compares printed Power in a direct swap regardless of submission order (%s)', reversed => {
    const game = createGame(1)
    const a = position(2, 4), b = position(3, 4)
    addTroop(game, 'WEST', 'west-unit', a, 'SEA', 2)
    addTroop(game, 'EAST', 'east-unit', b, 'SEA', 3)
    const moves = [move('west-unit', a, b), move('east-unit', b, a)]
    resolveContact(game, reversed ? moves.reverse() : moves)
    expect(game.board).toEqual({ [cellKey(a)]: 'east-unit' })
    expect(game.eventLog.find(event => event.type === 'CLASH')).toMatchObject({ powers: [3, 2], destroyed: ['west-unit'] })
    expect(game.eventLog.some(event => event.type === 'SURPRISE')).toBe(false)
  })

  it('cancels equally viable Push chains competing for the same empty cell regardless of input order', () => {
    const game = createGame(1)
    const path = route('WEST', 2)
    const a = position(2, 3), b = position(5, 4)
    addTroop(game, 'WEST', 'west-mover', a, 'AIR', 3)
    addTroop(game, 'EAST', 'east-mover', b, 'AIR', 3)
    addTroop(game, 'WEST', 'west-ally', path[5], 'LAND', 2)
    addTroop(game, 'EAST', 'east-ally', path[7], 'LAND', 2)
    const moves = [move('west-mover', a, path[5]), move('east-mover', b, path[7])]
    const single = moves.map(intent => {
      const snapshot = structuredClone(game)
      resolveContact(snapshot, [intent])
      return snapshot.board[cellKey(path[6])]
    })
    expect(single).toEqual(['west-ally', 'east-ally'])
    const reverse = structuredClone(game)
    const original = { ...game.board }
    resolveContact(reverse, [...moves].reverse())
    resolveContact(game, moves)
    expect(game).toEqual(reverse)
    expect(game.board).toEqual(original)
    expect(game.eventLog.filter(event => event.type === 'BLOCKED')).toHaveLength(2)
  })

  it.each(OWNERS)('rotates home and away terminal tests for %s, with no City hit after a tie Clash', owner => {
    const defender = owner === 'WEST' ? 'EAST' : 'WEST'
    const game = createGame(0)
    const path = route(owner, 1)
    const origin = path[13]
    const contact = path[14]
    const oppositeOrigin = path[15]
    addTroop(game, owner, 'primary', origin, 'LAND', 2)
    addTroop(game, defender, 'opposing', oppositeOrigin, 'LAND', 2)
    resolveContact(game, [{ ...move('primary', origin, contact), terminalAttack: true }, move('opposing', oppositeOrigin, contact)])
    expect(game.board).toEqual({})
    expect(game.eventLog.filter(event => event.type === 'CITY_ATTACK')).toHaveLength(0)
    expect(game.citySlots[slotKey(defender, 1)]).toHaveLength(1)
  })

  it.each([false, true])('handles simultaneous layered final stacks without assigning side priority (West exposed %s)', westExposed => {
    const game = createGame(0)
    const attacks = OWNERS.flatMap(owner => {
      game.players[owner].intactCityIds = [`${owner}-CITY-1`]
      for (const lane of [2, 3] as const) game.citySlots[slotKey(owner, lane)] = []
      if (owner === 'EAST' || !westExposed) {
        const rig = `${owner}-rig`
        game.tokenRegistry[rig] = { id: rig, owner, kind: 'INFRASTRUCTURE', name: 'Oil Rig', production: 1 }
        game.citySlots[slotKey(owner, 1)].push(rig)
      }
      return route(owner, 1).slice(-2).map((cell, index) => {
        const token = addTroop(game, owner, `${owner}-${index}`, cell, 'LAND', 2)
        return { tokenId: token.id, cell }
      })
    })
    resolveContact(game, [], attacks)
    expect(game.eventLog.filter(event => event.type === 'MUTUAL_FINAL_DEFENSE')).toHaveLength(0)
    expect(game.eventLog.filter(event => event.type === 'ATTACK_DEFERRED')).toHaveLength(westExposed ? 1 : 2)
    expect(game.citySlots[slotKey('EAST', 1)]).toEqual(['EAST-CITY-1'])
    expect(game.citySlots[slotKey('WEST', 1)]).toEqual(westExposed ? [] : ['WEST-CITY-1'])
    expect(game.result).toBe(westExposed ? 'EAST' : null)
  })
})

it('mirrors a multi-turn engagement state for state with the same owner-swapped initial inventories', () => {
  let game = createGame(52)
  let mirror = createGame(52)
  const mirroredId = (id: string) => id.startsWith('WEST') ?
    id.replace('WEST', 'EAST') : id.replace('EAST', 'WEST')
  for (const owner of OWNERS) {
    const player = game.players[owner]
    const next = ['Aircraft Deploy', 'Patrol Boat Deploy'].map(name =>
      player.drawPile.find(id => game.cardRegistry[id].name === name)!)
    player.drawPile = [...next, ...player.drawPile.filter(id => !next.includes(id))]
    mirror.players[opponent(owner)].drawPile = player.drawPile.map(mirroredId)
  }
  function compare() {
    for (const owner of OWNERS) {
      const left = game.players[owner]
      const right = mirror.players[opponent(owner)]
      expect(right.resources).toBe(left.resources)
      expect(right.hand).toEqual(left.hand.map(mirroredId))
      expect(right.drawPile).toEqual(left.drawPile.map(mirroredId))
      expect(right.ooc.map(row => row.tokenId).sort()).toEqual(left.ooc.map(row => mirroredId(row.tokenId)).sort())
      const occupied = boardTroops(game).filter(({ token }) => token.owner === owner)
      for (const { cell, token } of occupied) {
        expect(mirror.board[cellKey({ x: cell.x, y: HEIGHT + 1 - cell.y })]).toBe(mirroredId(token.id))
      }
      for (const lane of LANES) {
        expect(mirror.citySlots[slotKey(opponent(owner), lane)]).toEqual(game.citySlots[slotKey(owner, lane)].map(mirroredId))
      }
    }
    expect(Object.keys(mirror.board)).toHaveLength(Object.keys(game.board).length)
    expect(mirror.result).toBe(game.result ? opponent(game.result) : null)
  }
  for (let turn = 1; turn <= 9 && !game.result; turn++) {
    const west = turn === 1 ? ['L1', 'Oil Rig', 'Draw Card', 'END'] :
      turn === 2 ? ['L2', 'Aircraft Deploy', 'Draw Card', 'END'] :
      turn === 3 ? ['L1', 'Patrol Boat Deploy', 'L3', 'Infantry Deploy', 'END'] : ['END']
    const east = turn === 1 ? ['L3', 'Infantry Deploy', 'Draw Card', 'END'] :
      turn === 2 ? ['L2', 'Aircraft Deploy', 'END'] :
      turn === 3 ? ['L1', 'Infantry Deploy', 'Oil Rig', 'END'] : ['END']
    game = start(game, west, east)
    mirror = start(mirror, east, west)
    while (game.turn === turn && !game.result) {
      game = advance(game)
      mirror = advance(mirror)
      compare()
    }
  }
})
