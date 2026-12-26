import { laneOf, OWNERS } from '../engine/geometry'
import type { Lane, Owner } from '../engine/geometry'
import { analyzeProgram } from '../p21'
import type { Card, View, ViewEvent } from '../p21'
import type { Forecast } from '../p21/forecast'
import { side } from './board'
import { describeEvents } from './events'
import { cardinalArrow } from './projection'
import { viewSwitcher } from './shell'

export function scoreboard(view: View, phase: string, owner?: Owner): string {
  return `<section class="scoreboard siege-score" aria-label="Turn and player status">
    <div class="turn-block"><span class="data">TURN ${String(view.turn).padStart(2, '0')}</span><strong>${phase}</strong></div>
    ${OWNERS.map(sideId => {
      const state = view.players[sideId]
      return `<div class="score ${sideId.toLowerCase()}" ${owner === sideId ? 'aria-current="true"' : ''}><b>${side(sideId)}</b>
        <span><strong>${state.cityCount}/3</strong> Cities</span><span><strong>${state.resources}</strong> R</span></div>`
    }).join('')}
  </section>`
}

function mark(card: Card, perspective: Owner) {
  const { action } = card
  switch (action.kind) {
    case 'SIGNAL': return action.signal === 'END' ? '■' : '⊕'
    case 'DEPLOY': return { LAND: '◆', SEA: '≈', AIR: '▲' }[action.troop.type]
    case 'COMMAND': return cardinalArrow(action.direction === 'NORTH' ? 'North' : 'South', perspective)
    case 'CONSTRUCT': return '⬢'
    case 'INSTRUCTION': return '+'
  }
}

export function meta({ action }: Card) {
  if (action.kind === 'SIGNAL') return action.signal === 'END' ? 'Signal · seal the cards below' : 'Signal · select lane'
  const subtype = action.kind[0] + action.kind.slice(1).toLowerCase()
  return `${subtype} · ${action.cost} R · TW ${action.tw}${action.kind === 'DEPLOY' ? ` · ${action.troop.type} P${action.troop.power}` : ''}`
}

function cardSelector(card: Card) {
  const { action, id } = card
  switch (action.kind) {
    case 'SIGNAL': return action.signal === 'END' ? 'signal-end' : `signal-lane-${action.signal}`
    case 'INSTRUCTION': return 'card-draw-instruction'
    case 'CONSTRUCT': return 'card-construct-oil-rig'
    default: return `card-${id}`
  }
}

export function program(owner: Owner, budget: ReturnType<typeof analyzeProgram>, selection: string, resources: number, perspective: Owner): string {
  const index = budget.rows.findIndex(({ card }) => card.id === selection)
  const endIndex = budget.rows.findIndex(({ card }) => card.action.kind === 'SIGNAL' && card.action.signal === 'END')
  const count = budget.rows.slice(0, endIndex).filter(({ card }) => card.action.kind !== 'SIGNAL').length
  const rows = budget.rows.map(({ card, lane, reserved }, index) => {
    const { id, action } = card
    const signal = action.kind === 'SIGNAL' ? action.signal : undefined
    const accent = typeof signal === 'number' ? signal : action.kind === 'INSTRUCTION' ? undefined : lane
    const target = signal ? '' : action.kind === 'INSTRUCTION' ? 'Global' : lane ? `L${lane}` : reserved ? '—' : 'No lane'
    const unaffordable = budget.firstUnaffordable === id
    return `<li class="${signal === 'END' ? 'end-card' : reserved ? 'reserve-card' : signal ? 'signal-card' : ''}"
      data-card-row="${id}" ${accent ? `data-lane="${accent}"` : ''}>
      <button class="order-card" data-action="select" data-value="${id}" data-testid="${cardSelector(card)}" data-card-id="${id}" aria-pressed="${selection === id}">
        <span class="card-index">${index + 1}</span><span class="card-mark" aria-hidden="true">${mark(card, perspective)}</span>
        <span class="card-label"><strong>${card.name}${signal === 'END' ? '<small>Reserve below</small>' : ''}</strong></span>
        <span class="card-target">${target}</span>
        <span class="card-cost">${action.kind !== 'SIGNAL' ? `${action.cost} R` : ''}</span>
        ${unaffordable ? '<span class="card-warning" title="First Action estimated to exceed available Resources" aria-label="Over budget">!</span>' : ''}
      </button><span class="drag-handle" data-drag="${id}" aria-hidden="true">⠿</span>
    </li>`
  }).join('')
  return `<section class="operations panel orders ${owner.toLowerCase()}" id="orders-panel" data-testid="orders-panel" aria-labelledby="phase-title">
    <div class="orders-header">
      <span class="sheet-handle" data-sheet-handle data-testid="orders-drag-handle" aria-hidden="true"></span>
      ${viewSwitcher()}
      <div class="orders-summary">
        <div><h2 id="phase-title" tabindex="-1">${side(owner)} Orders</h2><small aria-label="${count} Actions above END">${count} ${count === 1 ? 'Action' : 'Actions'}</small></div>
        <div class="budget ${budget.over ? 'over-budget' : ''}" role="status" data-testid="resource-estimate">
          <strong aria-label="Estimated spending ${budget.estimate} of ${resources} Resources">${budget.estimate} / ${resources} R</strong>
          <span>${budget.over ? `Over budget by ${budget.over} R` : 'Estimated spend'}</span>
        </div>
      </div>
    </div>
    <ol class="stack" aria-label="Order stack">${rows}</ol>
    <div class="reorder" aria-label="Selected card controls">
      <button data-action="up" ${index <= 0 ? 'disabled' : ''} aria-label="Move up">↑ Up</button>
      <button data-action="down" ${index < 0 || index >= budget.rows.length - 1 ? 'disabled' : ''} aria-label="Move down">↓ Down</button>
      <button data-action="queue" ${index <= endIndex ? 'disabled' : ''}>Before END</button>
      <button data-action="card-details" aria-haspopup="dialog" ${index < 0 ? 'disabled' : ''}>Card info</button>
    </div>
    <div class="commit-footer">
      <button class="inspect-board" data-action="inspect-board">Inspect board</button>
      <button class="primary" data-action="commit" data-testid="commit-orders">Commit orders <span aria-hidden="true">→</span></button>
    </div>
  </section>`
}

export function playbackControls(index: number, length: number, playing: boolean, replay: boolean, finished: boolean, nextLabel: string, automatic: boolean) {
  const reviewing = index < length - 1
  const advance = !replay && !reviewing
  return `<div class="playback" data-testid="resolution-controls" aria-label="Playback controls">
    <button data-action="previous" aria-label="Previous Beat" data-testid="playback-previous" ${index === 0 ? 'disabled' : ''}><span data-testid="reveal-previous-beat">‹ <span class="playback-word">Previous</span></span></button>
    <button data-action="play" data-testid="playback-toggle" ${(replay || finished) && !reviewing && !playing ? 'disabled' : ''}>${playing ? 'Pause' : 'Play'}</button>
    <button class="primary" data-action="${advance ? 'advance' : 'next'}" data-testid="playback-next" ${!reviewing && (replay || finished) ? 'disabled' : ''}>
      <span data-testid="${advance && automatic ? 'resolve-next-activation' : 'reveal-next-beat'}">${advance ? nextLabel : 'Next beat'} <span aria-hidden="true">›</span></span></button>
    <button data-action="latest" aria-label="Return to Latest Beat" ${replay || !reviewing ? 'disabled' : ''}>Latest</button>
  </div>`
}

export function timelineControls(index: number, speed: number, replay: boolean, turns: readonly number[], turn: number) {
  return `<div class="timeline-controls">
    ${replay ? `<button data-action="first" ${index === 0 ? 'disabled' : ''}>Start of match</button>
      <button data-action="previous-turn" ${turn === turns[0] ? 'disabled' : ''}>Previous turn</button>
      <button data-action="next-turn" ${turn === turns.at(-1) ? 'disabled' : ''}>Next turn</button>
      <label>Jump to turn <select data-action="jump-turn">${turns.map(item => `<option ${item === turn ? 'selected' : ''}>${item}</option>`).join('')}</select></label>` : ''}
    <label>Speed <select data-action="speed">${[0.5, 1, 2, 4].map(item => `<option value="${item}" ${item === speed ? 'selected' : ''}>${item}×</option>`).join('')}</select></label>
  </div>`
}

export function activationSchedule(view: View, events: ViewEvent[], selected: string) {
  const entries = Math.max(...OWNERS.map(owner => view.activationOrder[owner].length))
  if (entries === 0) return ''
  const activePair = events.some(event => event.type === 'ACTIVATE' || event.type === 'ACTIVATE_SKIPPED') ? view.rank - 1 : -1
  const activationEvents = new Map(view.log.flatMap(event =>
    event.turn === view.turn && (event.type === 'ACTIVATE' || event.type === 'ACTIVATE_SKIPPED') ? [[event.tokenId, event.type]] : []))
  return `<section class="activation-list" aria-label="Automatic activation order"><h3>Automatic activation order</h3>
    <div class="activation-head"><span>Rank</span><strong>West</strong><strong>East</strong></div>
    <ol>${Array.from({ length: entries }, (_, index) => `<li class="${index === activePair ? 'active-rank' : ''}">
      <span>A${index + 1}</span>
      ${OWNERS.map(owner => {
        const id = view.activationOrder[owner][index]
        const token = view.tokens[id]
        if (!token || token.kind !== 'TROOP') return '<span>—</span>'
        const location = view.board.find(unit => unit.token.id === id)
        const recorded = activationEvents.get(id)
        const status = recorded === 'ACTIVATE_SKIPPED' || (!location && !recorded) ? 'Skipped' :
          index === activePair ? 'Active' : recorded ? 'Completed' : 'Pending'
        const origin = location?.cell ?? view.activationStartingCells[id]
        return `<button data-action="rank-token" data-value="${id}" aria-pressed="${selected === id}" class="${owner.toLowerCase()}"><strong>${token.name}</strong>
          <small>${origin ? `L${laneOf(origin)} · ` : ''}${token.type} · ${status}</small></button>`
      }).join('')}
    </li>`).join('')}</ol></section>`
}

export function forecastDiagnostic(forecast: { reason: string; movement?: { tokenId: string; origin: Forecast['origin']; destination: Forecast['destination'] } }, view: View) {
  if (forecast.movement) {
    const { origin, destination, tokenId } = forecast.movement
    return `${view.tokens[tokenId]?.name ?? 'Troop'} (${origin.x}, ${origin.y}) → (${destination.x}, ${destination.y}) would leave the board.`
  }
  return { RESOURCES: 'This Action costs more than the current Resources.', NO_LANE: 'Choose a lane Signal above this Action.',
    NO_TROOP: 'There is currently no friendly Troop in this lane.' }[forecast.reason]
}

export function handoffPanel(player: Owner, undo: boolean) {
  return `<section class="operations panel handoff ${player.toLowerCase()}" aria-labelledby="phase-title">
    <span class="phase-tag">PRIVATE HANDOFF</span>
    <h2 id="phase-title" tabindex="-1">Pass to ${side(player)}</h2>
    <p class="muted">Unlock your hand once you have the device to yourself.</p>
    <div class="button-row"><button class="primary" data-action="unlock">I’m ${side(player)} <span aria-hidden="true">→</span></button>${editOrders(undo)}</div>
  </section>`
}

function editOrders(undo: boolean) {
  return undo ? '<button data-action="undo" data-testid="edit-orders">Edit orders</button>' : ''
}

export function resolutionPanel(view: View, events: ViewEvent[], options: {
  index: number; frames: number; history: boolean; replay: boolean; playing: boolean; undo: boolean
}) {
  const reveals = events.filter(event => event.type === 'ACTION_REVEAL')
  const activations = events.filter(event => event.type === 'ACTIVATE' || event.type === 'ACTIVATE_SKIPPED')
  const title = view.result ? `${side(view.result)} wins` : reveals.length ? `Reveal beat ${view.beat}` :
    activations.length ? `Automatic rank ${view.rank}` : view.phase === 'RESOLUTION' ? 'Automatic Resolution' :
      view.beat ? `Orders · beat ${view.beat} complete` : options.history ? `Turn ${view.turn} · start` : 'Orders sealed'
  const next = view.phase === 'ORDER' ? (view.beat ? 'Next beat' : 'Reveal orders') :
    view.hasNextRank ? `Resolve rank ${view.rank + 1}` : 'Finish turn'
  const keyEffects = events.filter(event => ['CLASH', 'SURPRISE', 'PUSH', 'CITY_ATTACK', 'CITY_DESTROY', 'INFRA_DESTROY',
    'MUTUAL_FINAL_DEFENSE', 'PLAY_FAIL', 'MOVE', 'CONSTRUCT', 'DEPLOY', 'BLOCKED', 'TOKEN_OOC', 'ATTACK_EMPTY'].includes(event.type))
  const mutual = events.some(event => event.type === 'MUTUAL_FINAL_DEFENSE')
  const effects = mutual ? 'Mutual final defense. Both Cities survive.' : describeEvents(view, keyEffects).join(' · ')
  const paired = OWNERS.map(owner => {
    const reveal = reveals.find(event => event.owner === owner)
    const paid = events.find(event => event.type === 'RESOURCE_PAY' && event.owner === owner)
    const active = activations.find(event => view.tokens[event.tokenId]?.owner === owner)
    const token = active && view.tokens[active.tokenId]
    const intent = active && events.find(event => event.type === 'INTENT' && event.tokenId === active.tokenId)
    const origin = intent && intent.type === 'INTENT' && intent.origin || (active && view.activationStartingCells[active.tokenId])
    const name = reveal && 'card' in reveal ? reveal.card.name : token?.name ?? '—'
    const context = reveal ? (reveal.lane ? `L${reveal.lane}` :
      'card' in reveal && reveal.card.action.kind === 'INSTRUCTION' ? 'Global' : 'No lane') :
      origin ? `L${laneOf(origin)}` : ''
    return `<div class="${owner.toLowerCase()}"><span>${side(owner)}</span><strong>${name}</strong>
      ${context || paid || active?.type === 'ACTIVATE_SKIPPED' ? `<small>${[context,
        paid?.type === 'RESOURCE_PAY' ? `−${paid.amount} R` : '', active?.type === 'ACTIVATE_SKIPPED' ? 'Skipped' : ''].filter(Boolean).join(' · ')}</small>` : ''}</div>`
  }).join('')
  return `<section class="operations panel resolution" aria-labelledby="phase-title">
    <div class="resolution-heading"><h2 id="phase-title" tabindex="-1">${title}</h2>
      ${options.history ? '<span class="phase-tag">REPLAY</span>' : ''}
      ${editOrders(options.undo)}</div>
    <div class="pair">${paired}</div>
    <p class="effects" role="status">${effects || (view.result ? 'All opposing Cities destroyed.' : 'Awaiting next beat.')}</p>
    ${playbackControls(options.index, options.frames, options.playing, options.replay, Boolean(view.result), next, view.phase === 'RESOLUTION')}
    <div class="resolution-tools">
      <button data-action="events" data-testid="open-event-history" aria-haspopup="dialog">Events</button>
      <button data-action="activation" aria-haspopup="dialog" ${versionHasRanks(view) ? '' : 'disabled'}>Activations</button>
      <button data-action="timeline" aria-haspopup="dialog">Playback settings</button>
      ${view.result && !options.replay ? '<button data-action="history" data-testid="export-match">Match statistics &amp; export</button>' : ''}
    </div>
  </section>`
}

function versionHasRanks(view: View) {
  return OWNERS.some(owner => view.activationOrder[owner].length)
}

export function eventHistory(view: View, events: ViewEvent[]) {
  const lines = describeEvents(view, view.log)
  const current = describeEvents(view, events)
  return `<section id="event-log"><h3>Displayed beat</h3><ul>${current.map(line => `<li>${line}</li>`).join('') || '<li>No events on this beat.</li>'}</ul>
    <h3>Match history · ${lines.length} events</h3><ol reversed>${lines.reverse().map(line => `<li>${line}</li>`).join('')}</ol></section>`
}

export function zones(view: View) {
  return `<div class="zones">${OWNERS.map(owner => {
    const { staging, ooc, resources, nextIncome } = view.players[owner]
    return `<section class="${owner.toLowerCase()}"><h3>${side(owner)}</h3>
      <p>${resources} R available · +${nextIncome} next turn</p>
      <strong>Staging · ${staging.length}</strong>
      <ul>${staging.map(entry => `<li>${entry.card.name} · TW ${entry.twRemaining} · returns turn ${entry.returnTurn}</li>`).join('')}</ul>
      <strong>Out of Commission · ${ooc.length}</strong>
      <ul>${ooc.map(token => `<li>${token.name} · ${token.kind.toLowerCase()}</li>`).join('')}</ul>
    </section>`
  }).join('')}</div>`
}
