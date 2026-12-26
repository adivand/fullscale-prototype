import { cellKey } from '../src/engine/geometry'
import type { Cell, Lane, Military, Owner } from '../src/engine/geometry'
import { commit, newSession, step } from '../src/p21/session'
import { HISTORICAL_RULES_VERSION, RULES_VERSION } from '../src/p21/state'
import type { RulesVersion } from '../src/p21/state'
import type { Troop } from '../src/p21/cards'
import type { Game } from '../src/p21'
import type { Session } from '../src/p21/session'

export function programNames(session: Session, owner: Owner, names: string[]) {
  const hand = session.game.players[owner].hand
  const prefix: string[] = []
  for (const name of names) {
    const id = hand.find(id => !prefix.includes(id) && session.game.cardRegistry[id].name === name)
    if (!id) throw new Error(`${owner} does not hold ${name}`)
    prefix.push(id)
  }
  return [...prefix, ...hand.filter(id => !prefix.includes(id))]
}

export function siege21(goal: 'before-mutual' | 'victory'): Session {
  let session = newSession(42, '00000000-0000-4000-8000-000000000021', 1000)
  const place = (owner: Owner, lane?: Lane) => {
    const names = lane ? [`L${lane}`, 'Infantry Deploy', 'END'] : ['END']
    session = commit(session, owner, programNames(session, owner, names), 1000 + session.game.turn)
  }
  while (session.game.turn < 22 && !session.game.result) {
    const { turn } = session.game
    place('WEST', turn === 1 ? 1 : turn === 2 ? 2 : turn === (goal === 'victory' ? 3 : 9) ? 3 : undefined)
    place('EAST', goal !== 'before-mutual' ? undefined : turn === 1 ? 2 : turn === 2 ? 3 : turn === 9 ? 1 : undefined)
    while (session.game.turn === turn && !session.game.result) {
      const next = step(session, 1000 + turn)
      if (goal === 'before-mutual' && next.game.eventLog.slice(session.game.eventLog.length)
        .some(event => event.type === 'MUTUAL_FINAL_DEFENSE')) return session
      session = next
    }
  }
  if (goal === 'victory' && session.game.result) return session
  throw new Error(`Fixture did not reach ${goal}`)
}

// Build real, replayable late-game positions from ordinary commands.
export function stocked21(size: 8 | 10 | 15 | 18, withTroops = false, version: RulesVersion = RULES_VERSION): Session {
  let session = newSession(42, '00000000-0000-4000-8000-000000000022', 1000, version)
  for (let draw = 0; draw < size - 8; draw++) {
    const turn = session.game.turn
    session = commit(session, 'WEST', programNames(session, 'WEST', ['L1', 'Draw Card', 'Oil Rig', 'END']), 1000 + turn)
    session = commit(session, 'EAST', programNames(session, 'EAST', ['L3', 'Draw Card', 'Oil Rig', 'END']), 1000 + turn)
    while (session.game.turn === turn) session = step(session, 1000 + turn)
  }
  if (withTroops) {
    const turn = session.game.turn
    for (const owner of ['WEST', 'EAST'] as const) {
      const { hand } = session.game.players[owner]
      const infantry = hand.filter(id => session.game.cardRegistry[id].name === 'Infantry Deploy')
      const signal = (name: string) => hand.find(id => session.game.cardRegistry[id].name === name)!
      const prefix = [signal('L1'), infantry[0], signal('L2'), infantry[1], signal('L3'), infantry[2], infantry[3], signal('END')]
      session = commit(session, owner, [...prefix, ...hand.filter(id => !prefix.includes(id))], 1000 + turn)
    }
    while (session.game.phase === 'ORDER') session = step(session, 1000 + turn)
  }
  return session
}

// Deploy a mixed battlefield using ordinary plays so the browser can restore and replay it.
export function aircraft21(version: RulesVersion = HISTORICAL_RULES_VERSION): Session {
  let session = stocked21(18, false, version)
  const turn = session.game.turn
  session = commit(session, 'WEST', programNames(session, 'WEST',
    ['L1', 'Aircraft Deploy', 'L2', 'Infantry Deploy', 'L3', 'Aircraft Deploy', 'END']), 1000 + turn)
  session = commit(session, 'EAST', programNames(session, 'EAST',
    ['L1', 'Infantry Deploy', 'L2', 'Aircraft Deploy', 'L3', 'Patrol Boat Deploy', 'END']), 1000 + turn)
  while (session.game.phase === 'ORDER') session = step(session, 1000 + turn)
  return session
}

export function addTroop(game: Game, owner: Owner, id: string, cell: Cell, type: Military, power: number): Troop {
  const unit: Troop = { kind: 'TROOP', owner, id, name: { LAND: 'Infantry', SEA: 'Patrol Boat', AIR: 'Aircraft' }[type],
    type, level: 1, power }
  game.tokenRegistry[id] = unit
  game.board[cellKey(cell)] = id
  return unit
}
