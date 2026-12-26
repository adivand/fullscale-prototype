import { LANES, OWNERS, laneOf } from '../engine/geometry'
import type { Military, Owner } from '../engine/geometry'
import { createGame, gameView } from './index'
import type { Game } from './index'
import { IMPORT_LIMIT, readMatch } from './session'
import type { Session } from './session'
import { opponent, slotKey } from './state'

const units = (): Record<Military, number> => ({ LAND: 0, SEA: 0, AIR: 0 })
const empty = () => ({
  generated: 0, spent: 0, unused: 0, drawn: 0, played: 0, failed: 0, overBudget: 0,
  troopsDeployed: units(), troopsDestroyed: units(), troopKills: units(),
  wrappedMovements: 0, wrappedCommands: 0, wrappedAutomatic: 0, wrappedCombat: 0,
  clashes: 0, surprises: 0, pushes: 0, commands: 0, failedCommands: 0, activations: 0,
  rigsConstructed: 0, rigsDestroyed: 0, enemyRigsDestroyed: 0, oilIncome: 0, citiesDestroyed: 0,
  firstCityTurn: null as number | null, finalCityTurn: null as number | null,
  cards: {} as Record<string, { drawn: number; played: number; failed: number }>,
})

export function describeWrap(tokenName: string, wrap: NonNullable<Extract<Game['eventLog'][number], { type: 'MOVE' }>['wrap']>) {
  const sides = wrap.lateral.flatMap(leg => leg.boundary ?? [])
  const from = laneOf(wrap.origin)
  const ending = from === wrap.lane ? `and returned to L${from}` : `from L${from} to L${wrap.lane}`
  return `${tokenName} wrapped ${sides.join(' then ')} ${ending}`
}

export function statistics(game: Game) {
  const data = { WEST: empty(), EAST: empty() }
  const casualties = { WEST: 0, EAST: 0 }
  const troop = (id: string) => {
    const token = game.tokenRegistry[id]
    return token?.kind === 'TROOP' ? token : undefined
  }
  const timeline: { turn: number; beat: number; rank: number; destroyed: Owner; lane: number }[] = []
  let encounter = ''
  const wrappedIntents = new Set<string>()
  for (const event of game.eventLog) {
    const position = `${event.turn}:${event.phase}:${event.beat}:${event.rank}`
    if (position !== encounter) {
      encounter = position
      wrappedIntents.clear()
    }
    const player = 'owner' in event ? data[event.owner] : undefined
    const token = 'tokenId' in event ? game.tokenRegistry[event.tokenId] : undefined
    if (event.type === 'PLAY_OK' || event.type === 'PLAY_FAIL' || event.type === 'DRAW') {
      const card = game.cardRegistry[event.cardId]
      const usage = player!.cards[card.name] ??= { drawn: 0, played: 0, failed: 0 }
      if (event.type === 'DRAW') usage.drawn++
      if (event.type === 'PLAY_OK') usage.played++
      if (event.type === 'PLAY_FAIL') usage.failed++
    }
    switch (event.type) {
      case 'RESOURCE_PRODUCE': player!.generated += event.amount; player!.oilIncome += event.oilRigs; break
      case 'RESOURCE_PAY': player!.spent += event.amount; break
      case 'CLEANUP': for (const owner of OWNERS) data[owner].unused += event.unused[owner]; break
      case 'DRAW': player!.drawn++; break
      case 'PLAY_OK':
        player!.played++
        if (game.cardRegistry[event.cardId].action.kind === 'COMMAND') player!.commands++
        break
      case 'PLAY_FAIL':
        player!.failed++
        if (game.cardRegistry[event.cardId].action.kind === 'COMMAND') player!.failedCommands++
        break
      case 'OVER_BUDGET': player!.overBudget++; break
      case 'DEPLOY': if (token?.kind === 'TROOP') data[token.owner].troopsDeployed[token.type]++; break
      case 'TOKEN_OOC': if (token?.kind === 'TROOP') data[token.owner].troopsDestroyed[token.type]++; break
      case 'INTENT':
        if (event.lateral?.some(leg => leg.crossing !== undefined)) wrappedIntents.add(event.tokenId)
        break
      case 'MOVE':
        if (event.wrap) {
          const row = data[event.wrap.owner]
          row.wrappedMovements++
          if (event.phase === 'ORDER') row.wrappedCommands++
          else row.wrappedAutomatic++
        }
        break
      case 'CLASH':
      case 'SURPRISE': {
        const [first, second] = event.type === 'CLASH' ? event.tokenIds : [event.attacker, event.defender]
        for (const [id, enemy] of [[first, second], [second, first]]) {
          const unit = troop(id)
          if (!unit) continue
          if (wrappedIntents.has(id)) data[unit.owner].wrappedCombat++
          if (event.type === 'CLASH') data[unit.owner].clashes++
          else data[unit.owner].surprises++
          if (event.destroyed.includes(enemy)) data[unit.owner].troopKills[unit.type]++
        }
        break
      }
      case 'PUSH': if (token) data[token.owner].pushes++; break
      case 'ACTIVATE': if (token) data[token.owner].activations++; break
      case 'CONSTRUCT': if (token) data[token.owner].rigsConstructed++; break
      case 'INFRA_DESTROY':
        if (token) {
          data[token.owner].rigsDestroyed++
          data[opponent(token.owner)].enemyRigsDestroyed++
        }
        break
      case 'CITY_DESTROY': if (token) {
        const us = data[opponent(token.owner)]
        casualties[token.owner]++
        us.citiesDestroyed++
        us.firstCityTurn ??= event.turn
        if (casualties[token.owner] === LANES.length) us.finalCityTurn = event.turn
        timeline.push({ turn: event.turn, beat: event.beat, rank: event.rank, destroyed: token.owner,
          lane: Number(event.slot.at(-1)) })
      } break
    }
  }
  if (game.result) for (const owner of OWNERS) data[owner].unused += game.players[owner].resources
  return { players: data, cityTimeline: timeline }
}

type Stats = ReturnType<typeof empty>
export const statLabels: Record<Exclude<keyof Stats, 'cards'>, string> = {
  generated: 'Resources generated', spent: 'Resources spent', unused: 'Unused Resources',
  drawn: 'Cards drawn', played: 'Actions played', failed: 'Failed Actions', overBudget: 'Over-budget programs',
  troopsDeployed: 'Troops deployed', troopsDestroyed: 'Troops lost', troopKills: 'Troop kills',
  wrappedMovements: 'Successful wrapped movements', wrappedCommands: 'Wrapped Commands',
  wrappedAutomatic: 'Wrapped automatic movements', wrappedCombat: 'Troop contacts on wrapped routes',
  clashes: 'Clashes', surprises: 'Surprises', pushes: 'Troops pushed', commands: 'Commands played',
  failedCommands: 'Failed Commands', activations: 'Automatic activations', rigsConstructed: 'Oil Rigs constructed',
  rigsDestroyed: 'Own Oil Rigs lost', enemyRigsDestroyed: 'Enemy Oil Rigs destroyed', oilIncome: 'Resources from Oil Rigs', citiesDestroyed: 'Enemy Cities destroyed',
  firstCityTurn: 'First enemy City lost on turn', finalCityTurn: 'Final enemy City lost on turn',
}

export function statRows(data: ReturnType<typeof statistics>) {
  return (Object.keys(statLabels) as (keyof typeof statLabels)[]).flatMap<{ key: string; label: string; values: (number | null)[] }>(key =>
    typeof data.players.WEST[key] === 'object' && data.players.WEST[key] !== null ?
      (['LAND', 'SEA', 'AIR'] as const).map(type => ({
        key: `${key}.${type}`, label: `${statLabels[key]} · ${type}`,
        values: OWNERS.map(owner => (data.players[owner][key] as Record<Military, number>)[type]),
      })) : [{ key, label: statLabels[key], values: OWNERS.map(owner => data.players[owner][key] as number | null) }],
  )
}

export function matchSummary(session: Session) {
  const { match, game } = session
  return { matchId: match.id, gameVersion: match.gameVersion, rulesVersion: match.rulesVersion,
    startedAt: match.startedAt, endedAt: match.endedAt ?? null, durationMs: (match.endedAt ?? match.updatedAt) - match.startedAt,
    status: match.status, winner: game.result, turns: game.turn }
}

export function publicMatch(session: Session) {
  const { log, ...state } = gameView(session.game)
  return { format: 'FULLSCALE_PUBLIC', summary: matchSummary(session), state, events: log }
}

export function fullMatch(session: Session) {
  if (session.match.status !== 'completed') throw new Error('Full exports require a completed match')
  return { format: 'FULLSCALE_MATCH', match: session.match, summary: matchSummary(session),
    initialState: createGame(session.match.seed, session.match.rulesVersion), events: session.game.eventLog, checkpoints: session.frames }
}

function stableJSON(value: unknown) {
  return JSON.stringify(value, (_key, item) => {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      return Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]))
    }
    return item
  })
}

export function importMatch(raw: string): Session {
  if (raw.length > IMPORT_LIMIT) throw new Error('Import exceeds the match file size limit')
  const value = JSON.parse(raw)
  if (value?.format !== 'FULLSCALE_MATCH') throw new Error('Choose a complete FULLSCALE match JSON file')
  const session = readMatch(value.match)
  const expected = fullMatch(session)
  if (stableJSON(value) !== stableJSON(expected)) throw new Error('Match events or checkpoints do not match a replay of its orders')
  return session
}

function csvCell(value: unknown) {
  if (value === null || value === undefined) return '""'
  const cell = typeof value === 'object' ? JSON.stringify(value) : String(value)
  return `"${cell.replaceAll('"', '""')}"`
}

export function exportCSV(session: Session) {
  const completed = session.match.status === 'completed'
  const events = completed ? session.game.eventLog : gameView(session.game).log
  const { id } = session.match
  const rows: unknown[][] = [['record_type', 'match_id', 'event_id', 'turn', 'phase', 'beat', 'rank', 'owner', 'key', 'value', 'details']]
  for (const [key, value] of Object.entries(matchSummary(session))) rows.push(['match', id, '', '', '', '', '', '', key, value, ''])
  for (const event of events) {
    const { id: eventId, turn, phase, type, beat, rank, ...details } = event
    const owner = 'owner' in details ? details.owner : 'tokenId' in details ?
      session.game.tokenRegistry[details.tokenId]?.owner : ''
    rows.push(['event', id, eventId, turn, phase, beat, rank, owner, type, '', details])
  }
  if (completed) {
    const stats = statistics(session.game)
    for (const { key, values } of statRows(stats)) {
      OWNERS.forEach((owner, index) => rows.push(['statistic', id, '', '', '', '', '', owner, key, values[index], '']))
    }
    for (const owner of OWNERS) {
      for (const [card, counts] of Object.entries(stats.players[owner].cards)) {
        rows.push(['card_usage', id, '', '', '', '', '', owner, card, '', counts])
      }
    }
  }
  return rows.map(row => row.map(csvCell).join(',')).join('\r\n')
}

export function exportMarkdown(session: Session) {
  const summary = matchSummary(session)
  const completed = session.match.status === 'completed'
  const events = completed ? session.game.eventLog : gameView(session.game).log
  const stats = completed ? statistics(session.game) : undefined
  const lines = [`# FULLSCALE ${summary.gameVersion} · Match ${summary.matchId}`, '',
    `Status **${summary.status}** · Winner **${summary.winner ?? '—'}**`,
    `Turn ${summary.turns} · Duration ${Math.round(summary.durationMs / 1000)} seconds`, '']
  if (stats) {
    lines.push('## Statistics', '', '| Statistic | West | East |', '| --- | ---: | ---: |')
    for (const { label, values } of statRows(stats)) lines.push(`| ${label} | ${values[0] ?? '—'} | ${values[1] ?? '—'} |`)
    lines.push('', '## Card usage', '', '| Player | Card | Drawn | Played | Failed |', '| --- | --- | ---: | ---: | ---: |')
    for (const owner of OWNERS) for (const [card, counts] of Object.entries(stats.players[owner].cards)) {
      lines.push(`| ${owner} | ${card} | ${counts.drawn} | ${counts.played} | ${counts.failed} |`)
    }
  }
  lines.push('', '## City destruction timeline and important events', '')
  for (const event of events) {
    if (event.type === 'MOVE' && event.wrap) {
      const name = session.game.tokenRegistry[event.tokenId].name
      lines.push(`- Turn ${event.turn} · ${describeWrap(`${event.wrap.owner} ${name}`, event.wrap)} · (${event.destination.x}, ${event.destination.y})`)
    }
    if (event.type === 'CITY_DESTROY') lines.push(`- Turn ${event.turn} · ${event.phase} · ${event.slot.replace(':', ' lane ')} City destroyed`)
    if (event.type === 'MUTUAL_FINAL_DEFENSE') lines.push(`- Turn ${event.turn} · Mutual final defense preserved both Cities`)
    if (event.type === 'WIN') lines.push(`- Turn ${event.turn} · ${event.owner} won`)
  }
  lines.push('', '## Cities remaining', '')
  for (const owner of OWNERS) {
    const intact = LANES.filter(lane => session.game.citySlots[slotKey(owner, lane)]
      .some(id => session.game.tokenRegistry[id].kind === 'CITY'))
    lines.push(`- ${owner} · ${intact.length} of 3`)
  }
  return lines.join('\n')
}
