import { laneOf, OWNERS } from '../engine/geometry'
import type { Lane, Owner } from '../engine/geometry'
import { analyzeProgram } from '../p21'
import type { Card, View, ViewEvent } from '../p21'
import type { Forecast } from '../p21/forecast'
import { side } from './board'
import { describeEvents } from './events'

export function scoreboard(view: View, waiting: boolean): string {
  const phase = view.phase === 'FINISHED' ? 'Match complete' :
    view.phase === 'RESOLUTION' ? 'Automatic Resolution' : waiting ? 'Order phase' : 'Reveal beats'
  return `<section class="scoreboard siege-score" aria-label="Turn and player status">
    ${OWNERS.map(owner => {
      const state = view.players[owner]
      return `<div class="score panel ${owner.toLowerCase()}"><b><i></i>${side(owner)}</b>
        <span><strong>${state.cityCount}/3</strong> Cities</span>
        <span><strong>${state.resources}</strong> R available</span>
        <span><strong>+${state.nextIncome}</strong> next turn</span></div>`
    }).join('')}
    <div class="turn-block"><span class="data">TURN ${String(view.turn).padStart(2, '0')}</span><strong>${phase}</strong></div>
  </section>`
}

function mark(card: Card) {
  const { action } = card
  switch (action.kind) {
    case 'SIGNAL': return action.signal === 'END' ? '■' : '⊕'
    case 'DEPLOY': return { LAND: '◆', SEA: '≈', AIR: '▲' }[action.troop.type]
    case 'COMMAND': return action.direction === 'NORTH' ? '←' : '→'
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

export function program(owner: Owner, hand: Card[], draft: string[], selection: string, resources: number, ai: boolean, diagnostic?: string): string {
  const cards = new Map(hand.map(card => [card.id, card]))
  const index = draft.indexOf(selection)
  const selected = cards.get(selection)
  const endIndex = draft.findIndex(id => cards.get(id)?.name === 'END')
  const budget = analyzeProgram(draft.map(id => cards.get(id)!), resources)
  const rows = budget.rows.map(({ card, lane, reserved }, index) => {
    const { id, action } = card
    const laneRequired = action.kind !== 'SIGNAL' && action.kind !== 'INSTRUCTION' && !reserved
    const unaffordable = budget.firstUnaffordable === id
    return `<li class="${index === endIndex ? 'end-card' : reserved ? 'reserve-card' : ''}" data-card-row="${id}">
      <button class="order-card" data-action="select" data-value="${id}" data-testid="${cardSelector(card)}" data-card-id="${id}" aria-pressed="${selection === id}">
        <span class="card-index">${index + 1}</span><span class="card-mark" aria-hidden="true">${mark(card)}</span>
        <span class="card-label"><strong>${card.name}</strong><small>${meta(card)}</small></span>
        ${laneRequired || unaffordable ? `<span class="card-badges">
          ${laneRequired ? `<span class="lane-badge ${lane ? '' : 'unset'}">${lane ? `L${lane}` : 'No lane'}</span>` : ''}
          ${unaffordable ? '<span class="lane-badge unset" title="First Action estimated to exceed available Resources">Budget</span>' : ''}
        </span>` : ''}
      </button><span class="drag-handle" data-drag="${id}" aria-hidden="true">⠿</span>
    </li>`
  }).join('')
  return `<section class="operations panel ${owner.toLowerCase()}" aria-labelledby="phase-title">
    <div class="panel-heading"><span class="phase-tag"><i></i> ${side(owner)} · PRIVATE</span><a href="#board-panel">View board ↓</a></div>
    <h2 id="phase-title" tabindex="-1">Program your orders</h2>
    <div class="budget ${budget.over ? 'over-budget' : ''}" role="status" data-testid="resource-estimate">
      <span>Estimated cost</span><strong>${budget.estimate} / ${resources} R</strong>${budget.over ? `<span>Over budget by ${budget.over} R</span>` : ''}
    </div>
    <p class="muted">Lane Signals target the Actions below them. END conceals the rest. Costs are paid when Actions resolve.</p>
    <div class="draft-tools">
      <div class="selection"><span class="card-mark" aria-hidden="true">${selected ? mark(selected) : '⊕'}</span><strong>${selected?.name ?? 'Select a card'}</strong></div>
      <div class="reorder">
        <button data-action="up" ${index <= 0 ? 'disabled' : ''} aria-label="Move up">↑ Up</button>
        <button data-action="down" ${index < 0 || index >= draft.length - 1 ? 'disabled' : ''} aria-label="Move down">↓ Down</button>
        <button data-action="queue" ${index <= endIndex ? 'disabled' : ''}>Before END</button>
      </div>
    </div>
    <ol class="stack" aria-label="Order stack">${rows}</ol>
    <div class="commit-footer">
      ${diagnostic ? `<p class="muted validation" role="status">${diagnostic}</p>` : ''}
      <button class="primary" data-action="commit" data-testid="commit-orders">Commit orders <span aria-hidden="true">→</span></button>
    </div>
    <details id="ai-playtest" ${ai ? 'open' : ''}>
      <summary>AI Playtest Mode</summary>
      <label for="order-ids">Card IDs in order, including END and every card in hand</label>
      <textarea id="order-ids" rows="3" spellcheck="false" placeholder="Paste a JSON array or line-separated IDs"></textarea>
      <button data-action="apply-ids">Review draft</button><p id="ai-error" role="status"></p>
    </details>
  </section>`
}

export function playbackControls(index: number, length: number, playing: boolean, speed: number, replay: boolean,
  turns: readonly number[] = [], turn = 1, finished = false) {
  return `<div class="playback" aria-label="Playback controls">
    ${replay ? `<button data-action="first" ${index === 0 ? 'disabled' : ''}>Start of match</button>
      <button data-action="previous-turn" ${turn === turns[0] ? 'disabled' : ''}>Previous turn</button>
      <button data-action="next-turn" ${turn === turns.at(-1) ? 'disabled' : ''}>Next turn</button>
      <label>Jump to turn <select data-action="jump-turn">${turns.map(item => `<option ${item === turn ? 'selected' : ''}>${item}</option>`).join('')}</select></label>` : ''}
    <button data-action="previous" data-testid="reveal-previous-beat" ${index === 0 ? 'disabled' : ''}>Previous Beat</button>
    ${replay || index < length - 1 ? `<button data-action="next" data-testid="reveal-next-beat" ${index >= length - 1 ? 'disabled' : ''}>Next Beat</button>` : ''}
    <button data-action="play" ${(replay || finished) && index >= length - 1 && !playing ? 'disabled' : ''}>${playing ? 'Pause' : 'Play'}</button>
    <label>Speed <select data-action="speed">${[0.5, 1, 2, 4].map(item => `<option value="${item}" ${item === speed ? 'selected' : ''}>${item}×</option>`).join('')}</select></label>
    ${!replay && index < length - 1 ? '<button data-action="latest">Return to Latest Beat</button>' : ''}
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

export function sharedPanel(view: View, player: Owner | undefined, events: ViewEvent[], options: { undo?: boolean; history?: boolean; playback?: string; concealed?: boolean } = {}): string {
  const undo = options.undo ? '<button data-action="undo" data-testid="edit-orders">Edit orders</button>' : ''
  if (player && !options.history) return `<section class="operations panel handoff ${player.toLowerCase()}" aria-labelledby="phase-title">
    <span class="phase-tag"><i></i> PRIVATE HANDOFF</span>
    <h2 id="phase-title" tabindex="-1">Pass to ${side(player)}</h2>
    <p class="muted">Unlock your hand once you have the device to yourself.</p>
    <div class="button-row"><button class="primary" data-action="unlock">I’m ${side(player)} <span aria-hidden="true">→</span></button>${undo}</div>
  </section>`

  const reveals = events.filter(event => event.type === 'ACTION_REVEAL')
  const activation = events.some(event => event.type === 'ACTIVATE')
  const title = view.result ? `${side(view.result)} wins` : reveals.length ? `Reveal beat ${view.beat}` :
    activation ? `Automatic rank ${view.rank}` : view.phase === 'RESOLUTION' ? 'Automatic Resolution' :
      view.beat ? `Orders · beat ${view.beat} complete` : options.history ? `Turn ${view.turn} · start` : 'Orders sealed'
  const next = view.phase === 'ORDER' ? (view.beat ? 'Continue orders' : 'Reveal orders') :
    view.hasNextRank ? `Resolve rank ${view.rank + 1}` : 'Finish turn'
  const effects = describeEvents(view, events.filter(event => event.type !== 'ACTION_REVEAL'))
  const mutual = events.some(event => event.type === 'MUTUAL_FINAL_DEFENSE')
  return `<section class="operations panel" aria-labelledby="phase-title">
    <span class="phase-tag"><i></i> ${options.history ? 'REPLAY' : view.result ? 'MATCH COMPLETE' : options.concealed ? 'PRIVATE HANDOFF' : 'SHARED VIEW'}</span>
    <h2 id="phase-title" tabindex="-1">${title}</h2>
    ${view.result ? `<p class="muted">${side(view.result === 'WEST' ? 'EAST' : 'WEST')} lost all three Cities.</p>` : ''}
    ${mutual ? '<p class="mutual-message" role="status">Mutual final defense. Both Cities survive.</p>' : ''}
    ${reveals.length ? `<div class="pair">${OWNERS.map(owner => {
      const reveal = reveals.find(event => event.owner === owner)
      return `<div class="${owner.toLowerCase()}"><span>${side(owner)}</span><strong>${
        reveal && 'card' in reveal ? reveal.card.name : 'Ended'}</strong>
        ${reveal ? `<small>${reveal.lane ? `Target L${reveal.lane}` :
          'card' in reveal && reveal.card.action.kind === 'INSTRUCTION' ? 'Global effect' : 'No lane'}</small>` : ''}</div>`
    }).join('')}</div>` : ''}
    ${effects.length ? `<ul class="effects">${effects.map(line => `<li>${line}</li>`).join('')}</ul>` : ''}
    ${options.history ? '' : view.result ? '<button class="primary" data-action="new">New P2.1 Game →</button>' :
      `<div class="button-row"><button class="primary" data-action="advance" data-testid="${view.phase === 'RESOLUTION' ? 'resolve-next-activation' : 'reveal-next-beat'}">${next} <span aria-hidden="true">→</span></button>${undo}</div>`}
    ${options.playback ?? ''}
  </section>`
}

export function logsAndZones(view: View, expanded: Set<string>): string {
  const lines = describeEvents(view, view.log)
  return `<details class="feed panel" id="event-log" ${expanded.has('event-log') ? 'open' : ''}>
    <summary>Event log <span class="muted data">${lines.length} ENTRIES</span></summary>
    <ol reversed>${lines.reverse().map(line => `<li>${line}</li>`).join('')}</ol>
  </details>
  <details class="feed panel" id="zones" ${expanded.has('zones') ? 'open' : ''}>
    <summary>Staging &amp; Out of Commission</summary>
    <div class="zones">${OWNERS.map(owner => {
      const { staging, ooc } = view.players[owner]
      return `<section class="${owner.toLowerCase()}"><h3>${side(owner)}</h3>
        <strong>Staging · ${staging.length}</strong>
        <ul>${staging.map(entry => `<li>${entry.card.name} · TW ${entry.twRemaining} · returns turn ${entry.returnTurn}</li>`).join('')}</ul>
        <strong>Out of Commission · ${ooc.length}</strong>
        <ul>${ooc.map(token => `<li>${token.name} · ${token.kind.toLowerCase()}</li>`).join('')}</ul>
      </section>`
    }).join('')}</div>
  </details>`
}
