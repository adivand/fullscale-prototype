import { HISTORICAL_RULES_VERSION } from '../src/p21/state'
import { expect, it } from 'vitest'
import { gameView, replay } from '../src/p21'
import { archive, commit, HISTORICAL_GAME_VERSION, historicalState, newSession, restore, resume, serialize, step, undo, unlock } from '../src/p21/session'
import { exportCSV, exportMarkdown, fullMatch, importMatch, publicMatch, statistics } from '../src/p21/analytics'
import { observableState } from '../src/p21/observer'
import { aircraft21, programNames, siege21, stocked21 } from './p21-fixtures'

function fresh() {
  return newSession(42, '00000000-0000-4000-8000-000000000021', 1000)
}

it('restores the exact draft, locks on unlock or reveal, and supports undo for both players', () => {
  let session = unlock(fresh(), 'WEST')
  const cards = programNames(session, 'WEST', ['L3', 'Oil Rig', 'END'])
  session.draft!.cards = cards
  session = restore(serialize(session))
  expect(session.draft).toEqual({ owner: 'WEST', cards })
  session = commit(session, 'WEST', cards)
  expect(undo(restore(serialize(session))).draft).toEqual({ owner: 'WEST', cards })
  session = unlock(session, 'EAST')
  expect(() => undo(restore(serialize(session)))).toThrow('locked')
  session = commit(session, 'EAST', session.draft!.cards)
  expect(undo(session).draft?.owner).toBe('EAST')
  session = step(session)
  expect(() => undo(session)).toThrow('locked')
  expect(restore(serialize(session)).game).toEqual(session.game)
  expect(session.game.eventLog.filter(event => event.type === 'CONSTRUCT')).toHaveLength(1)
})

it('records completed and archived games and round-trips a self-contained replay exactly', () => {
  const victory = siege21('victory')
  const imported = importMatch(JSON.stringify(fullMatch(victory)))
  expect(imported.game).toEqual(victory.game)
  expect(imported.frames).toEqual(victory.frames)
  for (const index of [0, 7, victory.frames.length - 1]) {
    expect(historicalState(imported, index)).toEqual(historicalState(victory, index))
  }
  expect(historicalState(victory, 0).eventLog).toHaveLength(2)
  expect(historicalState(victory, victory.frames.length - 1)).toEqual(victory.game)
  const archived = restore(serialize({ ...fresh(), match: archive(fresh(), 2000) }))
  expect(archived.match).toMatchObject({ status: 'abandoned', endedAt: 2000 })
  expect(resume(archived).match.status).toBe('active')
})

it('aggregates event-driven analytics and exports structured CSV and Markdown', () => {
  const victory = siege21('victory')
  const stats = statistics(victory.game)
  expect(stats.players.WEST).toMatchObject({ citiesDestroyed: 3, firstCityTurn: 7,
    finalCityTurn: victory.game.turn, troopsDeployed: { LAND: 3, SEA: 0, AIR: 0 } })
  expect(stats.cityTimeline.filter(event => event.destroyed === 'EAST')).toHaveLength(3)
  const csv = exportCSV(victory)
  expect(csv.split('\r\n')).toHaveLength(Object.keys(fullMatch(victory).summary).length + victory.game.eventLog.length +
    csv.split('\r\n').filter(line => line.startsWith('"statistic"') || line.startsWith('"card_usage"')).length + 1)
  expect(csv).toContain('"CITY_DESTROY"')
  expect(csv).toContain('"troopsDeployed.LAND","3"')
  expect(exportMarkdown(victory)).toContain('Winner **WEST**')
  expect(exportMarkdown(victory)).toContain('## Card usage')
})

it('rejects malformed, incomplete, tampered, or incompatible files', () => {
  const exported = fullMatch(siege21('victory'))
  for (const invalid of [
    '{', JSON.stringify({ format: 'FULLSCALE_MATCH', match: exported.match }),
    JSON.stringify({ ...exported, checkpoints: exported.checkpoints.slice(1) }),
    JSON.stringify({ ...exported, initialState: { ...exported.initialState, seed: 98 } }),
    JSON.stringify({ ...exported, match: { ...exported.match, rulesVersion: 'P2.0' } }),
    JSON.stringify({ ...exported, match: { ...exported.match, commands: [{ type: 'advance' }] } }),
  ]) expect(() => importMatch(invalid)).toThrow()
  expect(() => restore('{"version":2,"seed":42,"commands":[]}')).toThrow()
  expect(() => importMatch(JSON.stringify(publicMatch(fresh())))).toThrow()
})

it('exposes only the current private draft and public information, even after a draw', () => {
  let session = fresh()
  session = commit(session, 'WEST', programNames(session, 'WEST', ['Draw Card', 'END']))
  session = unlock(session, 'EAST')
  const east = observableState(session, 'EAST', ['commit-orders'])
  expect(east.availableCards).toHaveLength(8)
  expect(east.draft.every(id => id.startsWith('EAST'))).toBe(true)
  expect(JSON.stringify(east)).not.toMatch(/WEST-A[5-9]|drawPile|"seed"/)
  session = commit(session, 'EAST', session.draft!.cards)
  session = step(session)
  const drawn = session.game.eventLog.find(event => event.type === 'DRAW')!
  expect(gameView(session.game).log).not.toContainEqual(drawn)
  expect(JSON.stringify(publicMatch(session))).not.toMatch(/drawPile|"seed"|"orders"/)
  expect(JSON.stringify(publicMatch(session))).not.toContain(drawn.cardId)
  expect(exportCSV(session)).not.toContain(drawn.cardId)
  expect(observableState(session, 'WEST', []).availableCards).toEqual([])
  expect(() => fullMatch(session)).toThrow()
})

it('replays a seeded mutual final defense and resumes with both last Cities intact', () => {
  const before = siege21('before-mutual')
  const result = step(before)
  expect(result.game.eventLog.at(-3)).toMatchObject({ type: 'MUTUAL_FINAL_DEFENSE' })
  expect(result.game.result).toBeNull()
  expect(result.game.players.WEST.intactCityIds).toHaveLength(1)
  expect(result.game.players.EAST.intactCityIds).toHaveLength(1)
  expect(step(result).game.turn).toBe(result.game.turn + 1)
})

it('does not disclose over-budget commitments through timing gaps in the public event stream', () => {
  let session = fresh()
  session = commit(session, 'WEST', programNames(session, 'WEST', ['L1', 'Infantry Deploy', 'Oil Rig', 'Draw Card', 'END']))
  session = unlock(session, 'EAST')
  const state = observableState(session, 'EAST', [])
  expect(state.publicEvents.map(event => event.id)).toEqual([1, 2, 3])
  expect(state.publicEvents.at(-1)).toMatchObject({ type: 'COMMIT', owner: 'WEST' })
  expect(session.game.eventLog.at(-1)).toMatchObject({ type: 'OVER_BUDGET', privateTo: 'WEST' })
})

it('preserves existing Aircraft traces while switching a resumed match to the corrected movement', () => {
  let session = aircraft21()
  const westAircraft = session.game.board['6,1']!
  for (let rank = 0; rank < 3; rank++) session = step(session)
  const historical = session.frames.length - 1
  while (session.game.phase === 'RESOLUTION') session = step(session)
  for (const owner of ['WEST', 'EAST'] as const) session = commit(session, owner, programNames(session, owner, ['END']))
  session = step(session)
  // Serialize in the original P2.1/P2.2 format with no geometry metadata.
  const legacy = { ...session.match, gameVersion: 'P2.1' }
  const loaded = restore(JSON.stringify({ match: legacy }))
  const westPath = (game: typeof session.game) => game.eventLog
    .filter(event => event.type === 'INTENT' && event.tokenId === westAircraft && event.phase === 'RESOLUTION')
  const recorded = westPath(historicalState(loaded, historical))
  expect(recorded).toMatchObject([{ path: expect.arrayContaining([{ x: 3, y: 2 }]) }])
  expect(observableState(loaded, undefined, []).movementForecasts.find(move => move.tokenId === westAircraft)?.path)
    .not.toContainEqual({ x: 3, y: 3 })

  let patched = loaded
  for (let rank = 0; rank < 3; rank++) patched = step(patched)
  expect(patched.match).toMatchObject({ gameVersion: HISTORICAL_GAME_VERSION, legacyAircraftCommands: legacy.commands.length })
  expect(westPath(patched.game)).toHaveLength(2)
  expect(westPath(patched.game)[1]).toMatchObject({
    path: [{ x: 5, y: 3 }, { x: 4, y: 3 }, { x: 4, y: 4 }, { x: 5, y: 4 }, { x: 6, y: 4 }, { x: 6, y: 5 }],
  })
  const reloaded = restore(serialize(patched))
  expect(reloaded.game).toEqual(patched.game)
  expect(westPath(historicalState(reloaded, historical))).toEqual(recorded)
})

it('imports a completed legacy match containing original Aircraft paths', () => {
  let session = stocked21(18, false, HISTORICAL_RULES_VERSION)
  while (!session.game.result && session.game.turn < 25) {
    const turn = session.game.turn
    const west = turn === 11 ? ['L1', 'Aircraft Deploy', 'L3', 'Aircraft Deploy', 'END'] :
      turn === 12 ? ['L2', 'Infantry Deploy', 'END'] : ['END']
    session = commit(session, 'WEST', programNames(session, 'WEST', west))
    session = commit(session, 'EAST', programNames(session, 'EAST', ['END']))
    while (!session.game.result && session.game.turn === turn) session = step(session)
  }
  expect(session.game.result).not.toBeNull()
  const match = { ...session.match, gameVersion: 'P2.1' as const }
  const game = replay(match.seed, match.commands, undefined, match.commands.length, HISTORICAL_RULES_VERSION)
  const exported = fullMatch({ ...session, match, game })
  expect(importMatch(JSON.stringify(exported)).game).toEqual(game)
  expect(exported.events).not.toEqual(session.game.eventLog)
})
