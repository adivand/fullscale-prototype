import { BARRIERS, BORDERS, cellKey, HEIGHT, LANES, laneOf, OWNERS, WIDTH } from '../engine/geometry'
import type { Cell, Lane, Owner } from '../engine/geometry'
import { autoMovement } from '../p21'
import type { ViewEvent, View } from '../p21'
import { terminal } from '../p21/combat'
import type { Forecast } from '../p21/forecast'
import { opponent, RULES_VERSION } from '../p21/state'
import type { LateralLeg } from '../p21/movement'
import { cardinalArrow, compassDirections, movementArrow, routeSegments, screenDelta, screenToWorld, worldToScreen } from './projection'

export { side } from '../city-ui/board'
import { side } from '../city-ui/board'

const barriers = new Set(BARRIERS.map(cellKey))
const layouts = Object.fromEntries(OWNERS.map(perspective => {
  const tiles = Array.from({ length: WIDTH * HEIGHT }, (_, index) => {
    const x = index % WIDTH + 1
    const y = Math.floor(index / WIDTH) + 1
    const cell = screenToWorld({ x, y }, perspective)
    const right = screenToWorld({ x: x + 1, y }, perspective)
    const below = screenToWorld({ x, y: y + 1 }, perspective)
    return {
      cell,
      border: BORDERS.some(edge => edge === Math.min(cell.x, right.x)),
      barrier: barriers.has(cellKey({ x: cell.x, y: Math.min(cell.y, below.y) })),
    }
  })
  const lanes = LANES.map((_, index) => laneOf(tiles[index * 2].cell))
  return [perspective, { tiles, lanes, compass: compassDirections(perspective) }]
}))

type BoardOptions = {
  events: ViewEvent[]; perspective: Owner; forecast?: Forecast; lane?: Lane
  highlighted?: string; showRanks?: boolean; canRotate?: boolean; cityTarget?: string
  invalid?: { tokenId: string; origin: Cell; destination: Cell }; diagnostic?: string; global?: boolean
}

export function board(view: View, options: BoardOptions): string {
  const { events, perspective, forecast, lane: previewLane, highlighted, showRanks, canRotate, cityTarget, invalid, diagnostic, global } = options
  const top = opponent(perspective)
  const { tiles, lanes, compass } = layouts[perspective]
  const occupants = new Map(view.board.map(unit => [cellKey(unit.cell), unit]))
  const paths = new Map<string, Cell[]>()
  const crossings = new Map<string, number[]>()
  const wrappedTraces: string[] = []
  const forecastCrossings = crossingSteps(forecast?.lateral)
  const visiblePath = forecastCrossings.length ? forecast! : undefined
  const landingLane = visiblePath && laneOf(visiblePath.destination)
  const previewWrap = visiblePath ? wrapTrace(visiblePath.origin, visiblePath.path, forecastCrossings, perspective, 'preview-route') : ''
  const impact = new Set<string>()
  const previewSteps = new Map(forecast?.path.map((cell, index) => [cellKey(cell), index + 1]))
  const intents = new Map<string, Extract<ViewEvent, { type: 'INTENT' }>>()
  for (const event of events) {
    if (event.type === 'INTENT') {
      intents.set(event.tokenId, event)
      const crossed = crossingSteps(event.lateral)
      if (event.origin && crossed.length) {
        crossings.set(event.tokenId, crossed)
        wrappedTraces.push(wrapTrace(event.origin, event.path, crossed, perspective, 'resolved-route'))
      }
    }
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
  const cityTargets = new Set([cityTarget, ...forecast?.attacks.map(attack => attack.slot) ?? []])
  const cylindrical = view.rulesVersion === RULES_VERSION
  const traces = new Set([...paths.values()].flat().map(cellKey))

  return `<section class="board-panel panel" id="board-panel" aria-labelledby="board-title">
    <div class="panel-heading board-heading"><h2 id="board-title">Battlefield</h2>
      ${canRotate ? `<button data-action="rotate" data-testid="rotate-board" aria-label="Rotate board, ${side(perspective)} perspective"><span class="rotate-label">View · ${side(perspective)} </span>↻</button>` : ''}
      <div class="compass" role="img" aria-label="World compass. Up ${compass.up}, right ${compass.right}, down ${compass.down}, left ${compass.left}">
        ${Object.entries(compass).map(([position, name]) => `<span class="compass-${position}">${name[0]}</span>`).join('')}
        <i aria-hidden="true">✦</i>
      </div>
    </div>
    <div class="board-stage"><div class="board-wrap" data-perspective="${perspective}">
      ${slots(view, top, lanes, events, cityTargets)}
      <div class="wall ${top.toLowerCase()} top-wall">${top} WALL</div>
      <div class="lane-labels">${lanes.map(lane => `<span data-lane="${lane}" class="${previewLane === lane ? 'preview' : ''} ${landingLane === lane ? 'wrap-landing' : ''}">L${lane}</span>`).join('')}</div>
      <div class="board" data-home="${perspective}" role="group" aria-label="Six columns, eight rows. ${side(perspective)} Cities at bottom.${cylindrical ? ' North and South edges connect.' : ''}">
        ${tiles.map(({ cell, border, barrier }) => {
          const key = cellKey(cell)
          const unit = occupants.get(key)
          const card = unit?.token
          const path = unit && paths.get(unit.token.id)
          const crossed = card ? crossings.get(card.id) : undefined
          const shift = path?.map(point => cellKey(screenDelta(cell, point, perspective))).join(' ')
          const segments = path && crossed?.length ?
            routeSegments(path[0], path.slice(1), crossed, perspective).map(segment => {
              const end = worldToScreen(cell, perspective)
              return segment.map(point => cellKey({ x: point.x - end.x, y: point.y - end.y })).join(' ')
            }).join('|') : ''
          const step = previewSteps.get(key)
          const origin = forecast && key === cellKey(forecast.origin)
          const destination = forecast && key === cellKey(forecast.destination)
          const classes = ['cell', laneOf(cell) === 2 && 'middle-lane',
            border && 'border', barrier && 'barrier',
            traces.has(key) && 'trace', impact.has(key) && 'impact', previewLane === laneOf(cell) && 'preview',
            step && 'forecast-step', destination && 'forecast-destination', origin && 'forecast-origin',
            (card?.id === highlighted && highlighted || card && activeIds.has(card.id)) && 'identified',
            invalid && key === cellKey(invalid.origin) && 'invalid-origin']
          const rank = card && showRanks ? view.activationOrder[card.owner].indexOf(card.id) + 1 : 0
          const rankDisplay = rank && rank >= view.rank ? `<span class="board-rank" aria-label="Activation ${rank}">A${rank}</span>` : ''
          const next = card ? autoMovement(card, cell, view.rulesVersion) : undefined
          const arrow = next ? next.breach ? '⚔' : routeArrow(cell, next.route[0], perspective, next.lateral, 0) : ''
          const preceding = step && forecast ? forecast.path[step - 2] ?? forecast.origin : undefined
          return `<div class="${classes.filter(Boolean).join(' ')}" data-testid="cell-x${cell.x}-y${cell.y}" data-x="${cell.x}" data-y="${cell.y}" data-lane="${laneOf(cell)}">
            ${card ? `<div class="unit-position"${shift ? ` data-path="${shift}"` : ''}${segments ? ` data-segments="${segments}"` : ''}>
              <button class="unit ${card.owner.toLowerCase()}" data-action="troop" data-value="${card.id}" data-testid="troop-${card.id}"
                aria-label="${side(card.owner)} ${card.name}, Power ${card.power}, column ${cell.x}, row ${cell.y}" aria-pressed="${forecast?.tokenId === card.id}">
                <span class="unit-mark" aria-hidden="true">${{ LAND: '◆', SEA: '≈', AIR: '▲' }[card.type]}</span>
                <small>${card.owner[0]} · P${card.power}</small>
                <span class="unit-arrow" aria-label="${next?.breach ? 'City attack' : 'Next movement direction'}">${arrow}</span>
              </button></div>` : ''}
            ${rankDisplay}
            ${step && preceding ? `<span class="path-step">${routeArrow(preceding, cell, perspective, forecast?.lateral, step - 1)}${step}</span>` : ''}
          </div>`
        }).join('')}
        ${cylindrical ? `<svg class="cylinder-overlay" viewBox="0.5 0.5 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true">
          <g class="boundary-indicators"><title>North and South edges connect.</title>
            <path d="M .58 4.86 l .12 .14 -.12 .14 M 6.42 4.86 l -.12 .14 .12 .14"/>
          </g>${wrappedTraces.join('')}${previewWrap}</svg>` : ''}
      </div>
      <div class="wall ${perspective.toLowerCase()} bottom-wall">${perspective} WALL</div>
      ${slots(view, perspective, lanes, events, cityTargets)}
    </div></div>
    <div class="forecast-caption">
      ${forecast || diagnostic || cityTarget || global ? `<div role="status"><strong>${forecast ? 'Movement preview' : diagnostic ? 'Action preview' : cityTarget ? 'Construction preview' : 'Global effect'}</strong>
      <p>${forecast ? `(${forecast.origin.x}, ${forecast.origin.y}) → (${forecast.destination.x}, ${forecast.destination.y})
        ${forecastCrossings.length ? ` · ${forecastCrossings.length === 2 ? 'Wraps twice' : 'Wraps'}` : ''}
        ${forecast.outcome === 'BLOCKED' ? ' · Blocked' : forecast.outcome === 'DESTROYED' ? ' · Troop lost' : ''}
        ${forecast.collision ? ` · Possible ${forecast.collision.kind.toLowerCase()}` : ''}
        ${forecast.attacks.map(attack => ` · City attack L${attack.slot.at(-1)}`).join('')}
        ${forecast.tokenId === highlighted && view.activationOrder[view.tokens[highlighted]?.owner]?.includes(highlighted) ?
          ` · A${view.activationOrder[view.tokens[highlighted].owner].indexOf(highlighted) + 1}` : ''}` :
        diagnostic ?? (cityTarget ? `Add an Oil Rig to L${cityTarget.at(-1)}` : 'Draw Card · no lane target.')}</p></div>
      <button data-action="dismiss-preview" aria-label="Dismiss movement preview">×</button>` : '<span class="muted">Select a Troop to preview movement.</span>'}
    </div>
  </section>`
}

function slots(view: View, owner: Owner, lanes: readonly Lane[], events: ViewEvent[], preview: ReadonlySet<string | undefined>): string {
  return `<div class="city-row ${owner.toLowerCase()}" role="group" aria-label="${side(owner)} City slots">
    ${lanes.map(selectedLane => {
      const { stack, lane, key } = view.citySlots.find(slot => slot.owner === owner && slot.lane === selectedLane)!
      const city = stack.some(token => token.kind === 'CITY')
      const rigs = stack.filter(token => token.kind === 'INFRASTRUCTURE').length
      const hit = events.some(event => event.type === 'CITY_ATTACK' && event.slot === key)
      const saved = events.some(event => event.type === 'MUTUAL_FINAL_DEFENSE' && event.slots.includes(key))
      const threatened = city && !rigs && view.players[owner].cityCount === 1 && view.board.some(({ token, cell }) =>
        token.owner !== owner && laneOf(cell) === lane && terminal(token, cell))
      return `<div class="city-slot ${city ? '' : 'fallen'} ${rigs ? 'shielded' : ''} ${hit ? 'attacked' : ''} ${saved ? 'defended' : ''} ${preview.has(key) ? 'city-target' : ''}"
        data-slot="${key}" aria-label="${side(owner)} L${lane}, ${city ? 'City intact' : 'City destroyed'}, ${rigs} Oil Rigs">
        <small>L${lane}<span class="slot-owner"> · ${side(owner)}</span></small>
        <strong>${rigs ? 'Oil Rig × ' + rigs : city ? 'City' : 'Ruins'}</strong>
        <span class="city-condition">${saved ? 'City saved' : threatened ? 'Last City threatened' : rigs ? city ? 'City intact' : 'City destroyed' : ''}</span>
      </div>`
    }).join('')}
  </div>`
}

function crossingSteps(lateral?: readonly LateralLeg[]) {
  return lateral?.flatMap(({ crossing }) => crossing === undefined ? [] : [crossing]) ?? []
}

function routeArrow(from: Cell, to: Cell, perspective: Owner, lateral: readonly LateralLeg[] | undefined, step: number) {
  const crossing = lateral?.find(leg => leg.crossing === step)
  return crossing ? cardinalArrow(crossing.dx < 0 ? 'North' : 'South', perspective) : movementArrow(from, to, perspective)
}

function wrapTrace(origin: Cell, path: readonly Cell[], crossings: number[], perspective: Owner, style: string) {
  const segments = routeSegments(origin, path, crossings, perspective)
  return `<g class="wrap-route ${style}">${segments.map((segment, index) => {
    const line = `<polyline points="${segment.map(cellKey).join(' ')}"/>`
    const chevrons = [
      ...(index > 0 ? [{ edge: segment[0], departing: false }] : []),
      ...(index < segments.length - 1 ? [{ edge: segment.at(-1)!, departing: true }] : []),
    ].map(({ edge, departing }) => {
      const left = edge.x < 1
      const intoBoard = left ? 1 : -1
      const arrow = departing ? -intoBoard : intoBoard
      const x = edge.x + intoBoard * 0.12
      const y = edge.y
      return `<path data-edge="${left ? 'left' : 'right'}" data-crossing="${departing ? 'departure' : 'arrival'}"
        d="M ${x - arrow * 0.08} ${y - 0.08} L ${x} ${y} L ${x - arrow * 0.08} ${y + 0.08}"/>`
    }).join('')
    return line + chevrons
  }).join('')}</g>`
}
