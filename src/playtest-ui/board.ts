import { BARRIERS, BORDERS, cellKey, HEIGHT, LANES, laneOf, WIDTH } from '../engine/geometry'
import type { Cell, Lane, Owner } from '../engine/geometry'
import { autoMovement } from '../p21'
import type { ViewEvent, View } from '../p21'
import { terminal } from '../p21/combat'
import type { Forecast } from '../p21/forecast'
import { opponent } from '../p21/state'

export { side } from '../city-ui/board'
import { side } from '../city-ui/board'

const barriers = new Set(BARRIERS.map(cellKey))
const tiles = Array.from({ length: WIDTH * HEIGHT }, (_, index) => ({
  x: index % WIDTH + 1, y: Math.floor(index / WIDTH) + 1,
}))

function direction(from: Cell, to: Cell, sign: number) {
  if (from.x !== to.x) return (to.x - from.x) * sign > 0 ? '→' : '←'
  return (to.y - from.y) * sign > 0 ? '↓' : '↑'
}

type BoardOptions = {
  events: ViewEvent[]; perspective: Owner; forecast?: Forecast; lane?: Lane
  highlighted?: string; showRanks?: boolean; canRotate?: boolean; cityTarget?: string
  invalid?: { tokenId: string; origin: Cell; destination: Cell }; diagnostic?: string; global?: boolean
}

export function board(view: View, options: BoardOptions): string {
  const { events, perspective, forecast, lane: previewLane, highlighted, showRanks, canRotate, cityTarget, invalid, diagnostic, global } = options
  const top = opponent(perspective)
  const rotate = perspective === 'WEST'
  const sign = rotate ? -1 : 1
  const displayTiles = rotate ? [...tiles].reverse() : tiles
  const lanes = rotate ? [...LANES].reverse() : LANES
  const occupants = new Map(view.board.map(unit => [cellKey(unit.cell), unit]))
  const paths = new Map<string, Cell[]>()
  const impact = new Set<string>()
  const previewSteps = new Map(forecast?.path.map((cell, index) => [cellKey(cell), index + 1]))
  const intents = new Map<string, Extract<ViewEvent, { type: 'INTENT' }>>()
  for (const event of events) {
    if (event.type === 'INTENT') intents.set(event.tokenId, event)
    if (event.type === 'MOVE') {
      const intent = intents.get(event.tokenId)
      if (intent) paths.set(event.tokenId, intent.origin ? [intent.origin, ...intent.path] : [...intent.path])
    }
    if (event.type === 'PUSH') paths.set(event.tokenId, [event.from, event.to])
    const hitIds = event.type === 'CLASH' ? event.tokenIds : event.type === 'SURPRISE' ? [event.attacker] : []
    for (const id of hitIds) {
      const hit = intents.get(id)?.destination
      if (hit) impact.add(cellKey(hit))
    }
  }
  const activeIds = new Set(events.flatMap(event => event.type === 'ACTIVATE' ? [event.tokenId] : []))
  const traces = new Set([...paths.values()].flat().map(cellKey))

  return `<section class="board-panel panel" id="board-panel" aria-labelledby="board-title">
    <div class="panel-heading board-heading"><h2 id="board-title">Battlefield</h2>
      ${canRotate ? `<button data-action="rotate" data-testid="rotate-board" aria-label="Rotate board, ${side(perspective)} perspective"><span class="rotate-label">View · ${side(perspective)} </span>↻</button>` : ''}
      <div class="compass" role="img" aria-label="World compass. Up ${rotate ? 'East' : 'West'}, right ${rotate ? 'North' : 'South'}, down ${rotate ? 'West' : 'East'}, left ${rotate ? 'South' : 'North'}">
        <span>${rotate ? 'E' : 'W'}</span><span>${rotate ? 'S' : 'N'}</span><i>✦</i><span>${rotate ? 'N' : 'S'}</span><span>${rotate ? 'W' : 'E'}</span>
      </div>
    </div>
    <div class="board-stage"><div class="board-wrap" data-perspective="${perspective}">
      ${slots(view, top, lanes, events, cityTarget ?? forecast?.citySlot)}
      <div class="wall ${top.toLowerCase()} top-wall">${top} WALL</div>
      <div class="lane-labels">${lanes.map(lane => `<span data-lane="${lane}" class="${previewLane === lane ? 'preview' : ''}">L${lane}</span>`).join('')}</div>
      <div class="board" data-home="${perspective}" role="group" aria-label="Six columns, eight rows. ${side(perspective)} Cities at bottom.">
        ${displayTiles.map(cell => {
          const key = cellKey(cell)
          const unit = occupants.get(key)
          const card = unit?.token
          const path = unit && paths.get(unit.token.id)
          const shift = path?.map(point => `${(point.x - cell.x) * sign},${(point.y - cell.y) * sign}`).join(' ')
          const step = previewSteps.get(key)
          const origin = forecast && key === cellKey(forecast.origin)
          const destination = forecast && key === cellKey(forecast.destination)
          const classes = ['cell', laneOf(cell) === 2 && 'middle-lane',
            BORDERS.some(x => x === cell.x - (rotate ? 1 : 0)) && 'border',
            barriers.has(cellKey({ x: cell.x, y: cell.y - (rotate ? 1 : 0) })) && 'barrier',
            traces.has(key) && 'trace', impact.has(key) && 'impact', previewLane === laneOf(cell) && 'preview',
            step && 'forecast-step', destination && 'forecast-destination', origin && 'forecast-origin',
            (card?.id === highlighted && highlighted || card && activeIds.has(card.id)) && 'identified',
            invalid && key === cellKey(invalid.origin) && 'invalid-origin']
          const rank = card && showRanks ? view.activationOrder[card.owner].indexOf(card.id) + 1 : 0
          const rankDisplay = rank && rank >= view.rank ? `<span class="board-rank" aria-label="Activation ${rank}">A${rank}</span>` : ''
          const next = card ? autoMovement(card, cell) : undefined
          const arrow = next ? next.breach ? '⚔' : direction(cell, next.route[0], sign) : ''
          const preceding = step && forecast ? forecast.path[step - 2] ?? forecast.origin : undefined
          return `<div class="${classes.filter(Boolean).join(' ')}" data-testid="cell-x${cell.x}-y${cell.y}" data-x="${cell.x}" data-y="${cell.y}" data-lane="${laneOf(cell)}">
            ${card ? `<div class="unit-position"${shift ? ` data-path="${shift}"` : ''}>
              <button class="unit ${card.owner.toLowerCase()}" data-action="troop" data-value="${card.id}" data-testid="troop-${card.id}"
                aria-label="${side(card.owner)} ${card.name}, Power ${card.power}, column ${cell.x}, row ${cell.y}" aria-pressed="${forecast?.tokenId === card.id}">
                <span class="unit-mark" aria-hidden="true">${{ LAND: '◆', SEA: '≈', AIR: '▲' }[card.type]}</span>
                <small>${card.owner[0]} · P${card.power}</small>
                <span class="unit-arrow" aria-label="${next?.breach ? 'City attack' : 'Next movement direction'}">${arrow}</span>
              </button></div>` : ''}
            ${rankDisplay}
            ${step && preceding ? `<span class="path-step">${direction(preceding, cell, sign)}${step}</span>` : ''}
          </div>`
        }).join('')}
      </div>
      <div class="wall ${perspective.toLowerCase()} bottom-wall">${perspective} WALL</div>
      ${slots(view, perspective, lanes, events, cityTarget ?? forecast?.citySlot)}
    </div></div>
    <div class="forecast-caption">
      ${forecast || diagnostic || cityTarget || global ? `<div role="status"><strong>${forecast ? 'Movement preview' : diagnostic ? 'Action preview' : cityTarget ? 'Construction preview' : 'Global effect'}</strong>
      <p>${forecast ? `(${forecast.origin.x}, ${forecast.origin.y}) → (${forecast.destination.x}, ${forecast.destination.y})
        ${forecast.collision ? ` · Possible ${forecast.collision.kind.toLowerCase()}` : ''}
        ${forecast.citySlot ? ` · City attack L${forecast.citySlot.at(-1)}` : ''}
        ${forecast.tokenId === highlighted && view.activationOrder[view.tokens[highlighted]?.owner]?.includes(highlighted) ?
          ` · A${view.activationOrder[view.tokens[highlighted].owner].indexOf(highlighted) + 1}` : ''}` :
        diagnostic ?? (cityTarget ? `Add an Oil Rig to L${cityTarget.at(-1)}` : 'Draw Card · no lane target.')}</p></div>
      <button data-action="dismiss-preview" aria-label="Dismiss movement preview">×</button>` : '<span class="muted">Select a Troop to preview movement.</span>'}
    </div>
  </section>`
}

function slots(view: View, owner: Owner, lanes: readonly Lane[], events: ViewEvent[], preview?: string): string {
  return `<div class="city-row ${owner.toLowerCase()}" role="group" aria-label="${side(owner)} City slots">
    ${lanes.map(selectedLane => {
      const { stack, lane, key } = view.citySlots.find(slot => slot.owner === owner && slot.lane === selectedLane)!
      const city = stack.some(token => token.kind === 'CITY')
      const rigs = stack.filter(token => token.kind === 'INFRASTRUCTURE').length
      const hit = events.some(event => event.type === 'CITY_ATTACK' && event.slot === key)
      const saved = events.some(event => event.type === 'MUTUAL_FINAL_DEFENSE' && event.slots.includes(key))
      const threatened = city && !rigs && view.players[owner].cityCount === 1 && view.board.some(({ token, cell }) =>
        token.owner !== owner && laneOf(cell) === lane && terminal(token, cell))
      return `<div class="city-slot ${city ? '' : 'fallen'} ${rigs ? 'shielded' : ''} ${hit ? 'attacked' : ''} ${saved ? 'defended' : ''} ${preview === key ? 'city-target' : ''}"
        data-slot="${key}" aria-label="${side(owner)} L${lane}, ${city ? 'City intact' : 'City destroyed'}, ${rigs} Oil Rigs">
        <small>L${lane}<span class="slot-owner"> · ${side(owner)}</span></small>
        <strong>${rigs ? 'Oil Rig × ' + rigs : city ? 'City' : 'Ruins'}</strong>
        <span class="city-condition">${saved ? 'City saved' : threatened ? 'Last City threatened' : rigs ? city ? 'City intact' : 'City destroyed' : ''}</span>
      </div>`
    }).join('')}
  </div>`
}
