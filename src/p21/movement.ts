import { HEIGHT, WIDTH, lateralStep } from '../engine/geometry'
import type { Cell, Military, Owner } from '../engine/geometry'

export type LateralLeg = {
  dx: number
  // Zero-based index of the arrival cell within the path (which excludes the origin).
  crossing?: number
  boundary?: 'North' | 'South'
}

function appendLateral(path: Cell[], origin: Cell, dx: number): LateralLeg {
  let crossing: number | undefined
  const direction = Math.sign(dx)
  for (let step = 1; step <= Math.abs(dx); step++) {
    const previous = path.at(-1) ?? origin
    if (previous.x + direction < 1 || previous.x + direction > WIDTH) crossing = path.length
    path.push(lateralStep(previous, direction))
  }
  return crossing === undefined ? { dx } : { dx, crossing, boundary: dx < 0 ? 'North' : 'South' }
}

export function lateralDistance(type: Exclude<Military, 'LAND'>, direction: 'NORTH' | 'SOUTH') {
  return (type === 'AIR' ? 2 : 1) * (direction === 'NORTH' ? -1 : 1)
}

export function cylindricalCommand(origin: Cell, dx: number) {
  const path: Cell[] = []
  const lateral = [appendLateral(path, origin, dx)]
  return { destination: path.at(-1)!, path, lateral }
}

// Called only after the terminal-row check. Transit steps describe the route, not contacts.
export function cylindricalAutomatic(owner: Owner, type: Exclude<Military, 'LAND'>, origin: Cell) {
  const forward = owner === 'WEST' ? 1 : -1
  const terminal = owner === 'WEST' ? HEIGHT : 1
  const { path, lateral } = cylindricalCommand(origin, lateralDistance(type, 'NORTH'))
  path.push({ x: path.at(-1)!.x, y: origin.y + forward })
  if (type === 'AIR') lateral.push(appendLateral(path, origin, lateralDistance(type, 'SOUTH')))
  const finalLeg = path.at(-1)!
  if (finalLeg.y !== terminal) path.push({ x: finalLeg.x, y: finalLeg.y + forward })
  return { breach: false, destination: path.at(-1)!, route: path, lateral } as const
}
