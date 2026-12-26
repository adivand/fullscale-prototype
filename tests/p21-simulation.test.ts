import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { inBounds, LANES, laneOf, OWNERS, progress } from '../src/engine/geometry'
import type { Lane, Owner } from '../src/engine/geometry'
import { advance, commitOrders, createGame, prepare, replay } from '../src/p21'
import type { Card, Command, Game } from '../src/p21'
import { statistics } from '../src/p21/analytics'
import { boardTroops, HISTORICAL_RULES_VERSION, opponent, RULES_VERSION, slotKey } from '../src/p21/state'

const policies = ['random', 'infantry', 'aircraft', 'sea', 'economy', 'mixed'] as const
type Policy = typeof policies[number]
const maxTurns = 36
const eachPolicy = () => ({ wins: 0, losses: 0, unfinished: 0 })

function randomGenerator(seed: number) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

function weight(card: Card, policy: Policy, rigs: number, drawCount: number, random: () => number) {
  const { action } = card
  if (policy === 'random') return 1 + random() * 8
  if (action.kind === 'INSTRUCTION') {
    if (!drawCount) return -1
    return policy === 'aircraft' || policy === 'sea' ? 9 : policy === 'infantry' ? 3 : 5
  }
  if (action.kind === 'CONSTRUCT') return rigs < (policy === 'economy' ? 8 : 3) ? policy === 'economy' ? 12 : 5 : 1
  if (action.kind === 'DEPLOY') {
    if (policy === 'infantry' && action.troop.type === 'LAND') return 12
    if (policy === 'aircraft' && action.troop.type === 'AIR') return 12
    if (policy === 'sea' && action.troop.type === 'SEA') return 12
    return action.troop.type === 'LAND' ? 6 : policy === 'mixed' ? 8 : 4
  }
  return 2
}

function program(game: Game, owner: Owner, policy: Policy, random: () => number) {
  const player = game.players[owner]
  const cards = player.hand.map(id => game.cardRegistry[id])
  const board = boardTroops(game).filter(({ token }) => token.owner === owner)
  const rigs = LANES.reduce((sum, lane) => sum + game.citySlots[slotKey(owner, lane)]
    .filter(id => game.tokenRegistry[id].kind === 'INFRASTRUCTURE').length, 0)
  const candidates = cards.filter(card => card.action.kind !== 'SIGNAL')
    .map(card => ({ card, preference: weight(card, policy, rigs, player.drawPile.length, random) + random() * 0.4 }))
    .sort((a, b) => b.preference - a.preference)
  const available = new Set<Lane>(LANES)
  const result: string[] = []
  let balance = player.resources
  let lane: Lane | undefined
  for (const { card, preference } of candidates) {
    const { action, id } = card
    if (preference < 0 || action.cost > balance) continue
    if (action.kind === 'COMMAND' && !board.length) continue
    if (action.kind !== 'INSTRUCTION') {
      const choices = [...available, ...(lane ? [lane] : [])].flatMap(target => {
        const own = board.filter(unit => laneOf(unit.cell) === target)
        let landingLane = target
        if (action.kind === 'COMMAND') {
          if (game.version === RULES_VERSION) {
            const effect = prepare(game, card, target)
            if ('reason' in effect) return []
            if (effect.kind === 'MOVE') landingLane = laneOf(effect.move.destination)
          } else if (!own.length ||
              (policy !== 'random' && (action.direction === 'NORTH' || !own.some(unit => unit.token.type === 'LAND')))) return []
        }
        const city = game.citySlots[slotKey(opponent(owner), landingLane)].some(token => game.tokenRegistry[token].kind === 'CITY')
        const wealth = game.citySlots[slotKey(owner, target)].length
        const threatened = boardTroops(game).filter(unit => unit.token.owner !== owner && laneOf(unit.cell) === target)
          .some(unit => progress(unit.token.owner, unit.cell) >= 12)
        return [{ target, score: policy === 'random' ? random() : action.kind === 'CONSTRUCT' ?
          (threatened ? 2 : 0) - wealth * 0.15 + random() : (city ? 4 : 0) - own.length + random() }]
      }).sort((a, b) => b.score - a.score)
      const requested = choices[0]?.target
      if (!requested) continue
      if (requested !== lane) {
        lane = requested
        available.delete(lane)
        result.push(cards.find(card => card.action.kind === 'SIGNAL' && card.action.signal === requested)!.id)
      }
    }
    result.push(id)
    balance -= action.cost
  }
  result.push(cards.find(card => card.name === 'END')!.id)
  return [...result, ...player.hand.filter(id => !result.includes(id))]
}

function confirm(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function invariant(game: Game, offset: number, activated: Set<string>, destroyed: Set<string>, lostCities: Set<string>, previous: Game) {
  const board = Object.values(game.board)
  confirm(new Set(board).size === board.length, 'a Troop appears twice on the board')
  const onGrid = boardTroops(game)
  confirm(onGrid.length === board.length && onGrid.every(unit => inBounds(unit.cell)), 'invalid playable cell')
  const assets = [...board, ...Object.values(game.citySlots).flat()]
  for (const owner of OWNERS) {
    const player = game.players[owner]
    confirm(player.resources >= 0, 'negative Resources')
    const cards = [...player.hand, ...player.drawPile, ...player.staging.map(row => row.cardId)]
    confirm(new Set(cards).size === 18 && cards.length === 18, 'card missing or in incompatible zones')
    confirm(player.intactCityIds.every(id => assets.includes(id) && !lostCities.has(id)), 'destroyed City returned')
    confirm(player.ooc.every(({ tokenId }) => !assets.includes(tokenId)), 'OOC asset returned')
  }
  const events = game.eventLog.slice(offset)
  for (const id of Object.values(previous.board)) {
    confirm(board.includes(id) || events.some(event => event.type === 'TOKEN_OOC' && event.tokenId === id),
      'existing Troop disappeared without going OOC')
  }
  confirm(onGrid.every(({ token }) => OWNERS.includes(token.owner)), 'invalid Troop owner')
  for (const event of events) {
    if (event.type === 'INTENT') {
      confirm(inBounds(event.destination) && event.path.every(inBounds), 'invalid route coordinate')
      if (event.lateral) for (const leg of event.lateral) {
        if (leg.crossing === undefined) continue
        const from = event.path[leg.crossing - 1] ?? event.origin
        const to = event.path[leg.crossing]
        confirm(from && to && from.y === to.y && (leg.dx < 0 ? from.x === 1 && to.x === 6 : from.x === 6 && to.x === 1),
          'invalid crossing')
      }
    }
    if (game.version === RULES_VERSION && event.type === 'PLAY_FAIL' && event.reason === 'OFF_BOARD' && event.movement) {
      const token = game.tokenRegistry[event.movement.tokenId]
      confirm(token?.kind === 'TROOP' && token.type === 'LAND', 'lateral Command failed off board')
    }
    if (event.type === 'ACTIVATE') {
      const key = `${event.turn}:${event.tokenId}`
      confirm(!activated.has(key), 'Troop activated twice')
      activated.add(key)
    }
    if (event.type === 'TOKEN_OOC') {
      confirm(!destroyed.has(event.tokenId), 'Asset destroyed twice')
      destroyed.add(event.tokenId)
    }
    if (event.type === 'CITY_DESTROY') {
      confirm(!lostCities.has(event.tokenId), 'City destroyed twice')
      lostCities.add(event.tokenId)
    }
  }
  if (game.result) confirm(game.players[opponent(game.result)].intactCityIds.length === 0 &&
    game.players[game.result].intactCityIds.length > 0, 'illegal victory')
  else confirm(OWNERS.every(owner => game.players[owner].intactCityIds.length > 0), 'missing victory')
}

it.each([[HISTORICAL_RULES_VERSION, 60], [RULES_VERSION, 100]] as const)(
  '%s plays %i seeded pairs and reproduces each replay', { timeout: 180_000 }, (version, pairs) => {
  const result = { version, wrapped: 0, wrappedCommands: 0, wrappedAutomatic: 0, wrappedCombat: 0,
    activationCounts: { LAND: 0, SEA: 0, AIR: 0 }, cityHitCounts: { LAND: 0, SEA: 0, AIR: 0 },
    games: 0, westWins: 0, eastWins: 0, unfinished: 0, totalTurns: 0, maxTurns,
    suspectedStalemates: 0, unfinishedMatches: [] as { seed: number; west: Policy; east: Policy; lastCityTurn: number;
      westCities: number; eastCities: number }[], invalidStates: 0, engineExceptions: 0, generated: { WEST: 0, EAST: 0 },
    policies: Object.fromEntries(policies.map(policy => [policy, eachPolicy()])),
    deployments: { LAND: 0, SEA: 0, AIR: 0 }, losses: { LAND: 0, SEA: 0, AIR: 0 }, kills: { LAND: 0, SEA: 0, AIR: 0 } }
  for (let pair = 0; pair < pairs; pair++) {
    const seed = (Math.imul(pair + 43, 2654435761)) >>> 0
    const first = policies[pair % policies.length]
    const second = policies[(pair + 1 + Math.floor(pair / policies.length) % 5) % policies.length]
    for (const sides of [{ WEST: first, EAST: second }, { WEST: second, EAST: first }]) {
      let game = createGame(seed, version)
      const commands: Command[] = []
      const activated = new Set<string>(), destroyed = new Set<string>(), lostCities = new Set<string>()
      const rng = { WEST: randomGenerator(seed ^ (policies.indexOf(sides.WEST) + 1)),
        EAST: randomGenerator(seed ^ (policies.indexOf(sides.EAST) + 1)) }
      let offset = game.eventLog.length
      try {
        while (game.turn <= maxTurns && !game.result) {
          for (const owner of OWNERS) {
            const orders = program(game, owner, sides[owner], rng[owner])
            game = commitOrders(game, owner, orders)
            commands.push({ type: 'commit', owner, orders })
          }
          const { turn } = game
          while (game.turn === turn && !game.result) {
            const previous = game
            game = advance(game)
            commands.push({ type: 'advance' })
            try {
              invariant(game, offset, activated, destroyed, lostCities, previous)
            } catch (error) {
              result.invalidStates++
              throw error
            }
            offset = game.eventLog.length
          }
        }
        if (JSON.stringify(replay(seed, commands, undefined, 0, version)) !== JSON.stringify(game)) throw new Error('deterministic replay mismatch')
      } catch (error) {
        result.engineExceptions++
        throw new Error(`Seed ${seed}, ${sides.WEST} vs ${sides.EAST}, turn ${game.turn} · ${error}`, { cause: error })
      }
      result.games++
      result.totalTurns += Math.min(maxTurns, game.turn)
      const stats = statistics(game.result ? game : { ...game, eventLog: game.eventLog.filter(event => event.turn <= maxTurns) })
      for (const event of game.eventLog) {
        if (event.type !== 'ACTIVATE' && event.type !== 'CITY_ATTACK') continue
        const token = game.tokenRegistry[event.tokenId]
        if (token.kind === 'TROOP') {
          if (event.type === 'ACTIVATE') result.activationCounts[token.type]++
          else result.cityHitCounts[token.type]++
        }
      }
      for (const owner of OWNERS) {
        const row = stats.players[owner]
        result.wrapped += row.wrappedMovements
        result.wrappedCommands += row.wrappedCommands
        result.wrappedAutomatic += row.wrappedAutomatic
        result.wrappedCombat += row.wrappedCombat
        result.generated[owner] += row.generated
        for (const type of ['LAND', 'SEA', 'AIR'] as const) {
          result.deployments[type] += row.troopsDeployed[type]
          result.losses[type] += row.troopsDestroyed[type]
          result.kills[type] += row.troopKills[type]
        }
      }
      if (game.result) {
        if (game.result === 'WEST') result.westWins++
        else result.eastWins++
        result.policies[sides[game.result]].wins++
        result.policies[sides[opponent(game.result)]].losses++
      } else {
        result.unfinished++
        result.policies[sides.WEST].unfinished++
        result.policies[sides.EAST].unfinished++
        const lastFall = stats.cityTimeline.at(-1)?.turn ?? 0
        if (maxTurns - lastFall >= 12) result.suspectedStalemates++
        result.unfinishedMatches.push({ seed, west: sides.WEST, east: sides.EAST, lastCityTurn: lastFall,
          westCities: game.players.WEST.intactCityIds.length, eastCities: game.players.EAST.intactCityIds.length })
      }
    }
  }
  const summary = { ...result, averageTurns: Number((result.totalTurns / result.games).toFixed(2)) }
  if (process.env.FULLSCALE_SIMULATION_REPORT) writeFileSync(process.env.FULLSCALE_SIMULATION_REPORT + `-${version}.json`, JSON.stringify(summary, null, 2) + '\n')
  console.info('FULLSCALE simulations', JSON.stringify(summary))
  expect(result.games).toBe(pairs * 2)
  expect(result.westWins + result.eastWins + result.unfinished).toBe(pairs * 2)
  expect(result.engineExceptions).toBe(0)
  expect(result.invalidStates).toBe(0)
  if (version === RULES_VERSION) {
    expect(result.wrappedCommands).toBeGreaterThan(0)
    expect(result.wrappedAutomatic).toBeGreaterThan(0)
    expect(result.wrappedCombat).toBeGreaterThan(0)
  }
})
