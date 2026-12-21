import { BARRIERS, BORDERS, cellKey, HEIGHT, LANES, laneOf, WIDTH } from '../engine'
import type { Cell, Owner } from '../engine/geometry'
import type { ViewEvent, View } from '../p2'
import { terminal } from '../p2/combat'

const barriers = new Set(BARRIERS.map(cellKey))
const tiles = Array.from({ length: WIDTH * HEIGHT }, (_, index) => ({
  x: index % WIDTH + 1, y: Math.floor(index / WIDTH) + 1,
}))

export const side = (owner: 'WEST' | 'EAST') => owner === 'WEST' ? 'West' : 'East'

export function board(view: View, events: ViewEvent[], preview?: number): string {
  const occupants = new Map(view.board.map(unit => [cellKey(unit.cell), unit]))
  const routes = new Set<string>()
  const impact = new Set<string>()
  const paths = new Map<string, Cell[]>()
  const intents = new Map<string, Extract<ViewEvent, { type: 'INTENT' }>>()
  const trace = (id: string, cells: readonly Cell[]) => {
    paths.set(id, [...(paths.get(id) ?? []), ...cells])
    for (const cell of cells) routes.add(cellKey(cell))
  }

  for (const event of events) {
    if (event.type === 'INTENT') {
      intents.set(event.tokenId, event)
    }
    if (event.type === 'MOVE') {
      const intent = intents.get(event.tokenId)
      if (intent) trace(event.tokenId, intent.origin ? [intent.origin, ...intent.path] : intent.path)
    }
    if (event.type === 'PUSH') trace(event.tokenId, [event.from, event.to])
    const hitIds = event.type === 'CLASH' ? event.tokenIds : event.type === 'SURPRISE' ? [event.attacker] : []
    for (const id of hitIds) {
      const hit = intents.get(id)?.destination
      if (hit) impact.add(cellKey(hit))
    }
  }

  return `<section class="board-panel panel" id="board-panel" aria-labelledby="board-title">
    <div class="panel-heading"><h2 id="board-title">Battlefield</h2><span class="muted data">6 × 8</span></div>
    <div class="board-wrap">
      ${slots(view, 'WEST', events)}
      <div class="wall west">WEST WALL <span aria-hidden="true">↓</span></div>
      <div class="lane-labels">${LANES.map(lane => `<span class="${preview === lane ? 'preview' : ''}">
        L${lane}</span>`).join('')}</div>
      <div class="board" role="img" aria-label="Six columns, eight rows. West Wall at top. ${view.board.map(({ token: card, cell }) =>
        `${side(card.owner)} ${card.name} at column ${cell.x}, row ${cell.y}`).join('. ') || 'No Troops on the board.'}">
        ${tiles.map(cell => {
          const key = cellKey(cell)
          const unit = occupants.get(key)
          const card = unit?.token
          const path = unit && paths.get(unit.token.id)
          const shift = path?.map(point => `${point.x - cell.x},${point.y - cell.y}`).join(' ')
          const classes = ['cell', laneOf(cell) === 2 && 'middle-lane', BORDERS.some(x => x === cell.x) && 'border',
            barriers.has(key) && 'barrier', routes.has(key) && 'trace', impact.has(key) && 'impact', preview === laneOf(cell) && 'preview']
          return `<div class="${classes.filter(Boolean).join(' ')}" aria-hidden="true">${card ? `
            <div class="unit-position"${shift ? ` data-path="${shift}"` : ''}><div class="unit ${card.owner.toLowerCase()}">
              <span>${{ LAND: '◆', SEA: '≈', AIR: '▲' }[card.type]}</span><small>${card.owner[0]} · ${card.type}</small>
            </div></div>` : ''}</div>`
        }).join('')}
      </div>
      <div class="wall east">EAST WALL <span aria-hidden="true">↑</span></div>
      ${slots(view, 'EAST', events)}
    </div>
    <div class="board-key"><span><i class="barrier-key"></i> Barrier</span><span><i class="border-key"></i> Border</span><span><i class="boundary-key"></i> Boundary</span></div>
  </section>`
}

function slots(view: View, owner: Owner, events: ViewEvent[]): string {
  return `<div class="city-row ${owner.toLowerCase()}" role="group" aria-label="${side(owner)} City slots">
    ${view.citySlots.filter(slot => slot.owner === owner).map(({ stack, lane, key }) => {
      const city = stack.some(token => token.kind === 'CITY')
      const rigs = stack.filter(token => token.kind === 'INFRASTRUCTURE').length
      const hit = events.some(event => 'slot' in event && event.slot === key &&
        (event.type === 'CITY_ATTACK' || event.type === 'ATTACK_EMPTY'))
      const saved = events.some(event => event.type === 'MUTUAL_FINAL_DEFENSE' && event.slots.includes(key))
      const threatened = city && !rigs && view.players[owner].cityCount === 1 && view.board.some(({ token, cell }) =>
        token.owner !== owner && laneOf(cell) === lane && terminal(token, cell))
      return `<div class="city-slot ${city ? '' : 'fallen'} ${rigs ? 'shielded' : ''} ${hit ? 'attacked' : ''} ${saved ? 'defended' : ''}"
        data-slot="${key}" aria-label="${side(owner)} L${lane}, ${city ? 'City intact' : 'City destroyed'}, ${rigs} Oil Rigs">
        <small>${owner[0]} · L${lane}</small>
        <strong>${rigs ? 'Oil Rig × ' + rigs : city ? 'City exposed' : 'Empty slot'}</strong>
        <span>${saved ? 'City saved' : threatened ? 'Last City threatened' : city ? 'City intact' : 'City destroyed'}</span>
      </div>`
    }).join('')}
  </div>`
}
