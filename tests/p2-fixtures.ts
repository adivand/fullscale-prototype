import type { Lane, Owner } from '../src/engine/geometry'
import { commit, newSession, step } from '../src/p2/session'
import type { Session } from '../src/p2/session'

function deploy(session: Session, owner: Owner, lane?: Lane) {
  const hand = session.game.players[owner].hand
  const names = lane ? [`L${lane}`, 'Infantry Deploy', 'END'] : ['END']
  const top = names.map(name => hand.find(id => session.game.cardRegistry[id].name === name)!)
  return commit(session, owner, [...top, ...hand.filter(id => !top.includes(id))])
}

/** Build a match entirely from legal commands, including the seeded opening draws. */
export function siegeFixture(goal: 'before-mutual' | 'victory'): Session {
  let session = newSession(42)
  while (session.game.turn < 20 && !session.game.result) {
    const turn = session.game.turn
    const west = turn === 1 ? 1 : turn === 2 ? 2 : turn === 9 ? 3 : undefined
    const east = turn === 1 ? 2 : turn === 2 ? 3 : turn === 9 && goal === 'before-mutual' ? 1 : undefined
    session = deploy(deploy(session, 'WEST', west), 'EAST', east)
    while (session.game.turn === turn && !session.game.result) {
      const next = step(session)
      if (goal === 'before-mutual' && next.game.eventLog.slice(session.game.eventLog.length)
        .some(event => event.type === 'MUTUAL_FINAL_DEFENSE')) return session
      session = next
    }
  }
  if (goal === 'victory' && session.game.result) return session
  throw new Error(`Fixture did not reach ${goal}`)
}
