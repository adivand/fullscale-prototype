import { OWNERS } from '../engine/geometry'
import type { Lane, Owner } from '../engine/geometry'
import type { Card, View, ViewEvent } from '../p2'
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

function meta({ action }: Card) {
  if (action.kind === 'SIGNAL') return action.signal === 'END' ? 'Signal · seal the cards below' : 'Signal · select lane'
  const subtype = action.kind[0] + action.kind.slice(1).toLowerCase()
  return `${subtype} · ${action.cost} R · TW ${action.tw}${action.kind === 'DEPLOY' ? ` · ${action.troop.type} P${action.troop.power}` : ''}`
}

export function program(owner: Owner, hand: Card[], draft: string[], selection: string): string {
  const cards = new Map(hand.map(card => [card.id, card]))
  const index = draft.indexOf(selection)
  const selected = cards.get(selection)
  const endIndex = draft.findIndex(id => cards.get(id)?.name === 'END')
  let lane: Lane | undefined
  let missingLane = false
  const rows = draft.map((id, index) => {
    const card = cards.get(id)!
    const { action } = card
    if (index < endIndex && action.kind === 'SIGNAL' && action.signal !== 'END') lane = action.signal
    const laneRequired = action.kind !== 'SIGNAL' && action.kind !== 'INSTRUCTION' && index < endIndex
    if (laneRequired && !lane) missingLane = true
    return `<li class="${index === endIndex ? 'end-card' : index > endIndex ? 'reserve-card' : ''}">
      <button class="order-card" data-action="select" data-value="${id}" aria-pressed="${selection === id}">
        <span class="card-index">${index + 1}</span><span class="card-mark" aria-hidden="true">${mark(card)}</span>
        <span class="card-label"><strong>${card.name}</strong><small>${meta(card)}</small></span>
        ${laneRequired ? `<span class="lane-badge ${lane ? '' : 'unset'}">${lane ? `L${lane}` : 'No lane'}</span>` : ''}
      </button>
    </li>`
  }).join('')
  return `<section class="operations panel ${owner.toLowerCase()}" aria-labelledby="phase-title">
    <div class="panel-heading"><span class="phase-tag"><i></i> ${side(owner)} · PRIVATE</span><a href="#board-panel">View board ↓</a></div>
    <h2 id="phase-title" tabindex="-1">Program your orders</h2>
    <p class="muted">Place an L1, L2 or L3 Signal above a Command, Deploy or Construct to select its lane. Cards below END stay hidden.</p>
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
      ${missingLane ? '<p class="muted validation" role="status">Actions marked No lane will fail for free.</p>' : ''}
      <button class="primary" data-action="commit">Commit orders <span aria-hidden="true">→</span></button>
    </div>
  </section>`
}

export function sharedPanel(view: View, player: Owner | undefined, events: ViewEvent[]): string {
  if (player) return `<section class="operations panel handoff ${player.toLowerCase()}" aria-labelledby="phase-title">
    <span class="phase-tag"><i></i> PRIVATE HANDOFF</span>
    <h2 id="phase-title" tabindex="-1">Pass to ${side(player)}</h2>
    <p class="muted">Unlock your hand once you have the device to yourself.</p>
    <button class="primary" data-action="unlock">I’m ${side(player)} <span aria-hidden="true">→</span></button>
  </section>`

  const reveals = events.filter(event => event.type === 'ACTION_REVEAL')
  const activation = events.some(event => event.type === 'ACTIVATE')
  const title = view.result ? `${side(view.result)} wins` : reveals.length ? `Reveal beat ${view.beat}` :
    activation ? `Automatic rank ${view.rank}` : view.phase === 'RESOLUTION' ? 'Automatic Resolution' :
      view.beat ? `Orders · beat ${view.beat} complete` : 'Orders sealed'
  const next = view.phase === 'ORDER' ? (view.beat ? 'Continue orders' : 'Reveal orders') :
    view.hasNextRank ? `Resolve rank ${view.rank + 1}` : 'Finish turn'
  const effects = describeEvents(view, events.filter(event => event.type !== 'ACTION_REVEAL'))
  const mutual = events.some(event => event.type === 'MUTUAL_FINAL_DEFENSE')
  return `<section class="operations panel" aria-labelledby="phase-title">
    <span class="phase-tag"><i></i> ${view.result ? 'MATCH COMPLETE' : 'SHARED VIEW'}</span>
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
    ${view.result ? '<button class="primary" data-action="new">New P2 Game →</button>' :
      `<button class="primary" data-action="advance">${next} <span aria-hidden="true">→</span></button>`}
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
