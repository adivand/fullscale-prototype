import { HEIGHT, WIDTH } from '../engine/geometry'
import type { Cell, Owner } from '../engine/geometry'

// Screen columns run left to right and rows run top to bottom, both one-based.
export function worldToScreen({ x, y }: Cell, perspective: Owner): Cell {
  return perspective === 'WEST' ? { x, y: HEIGHT + 1 - y } : { x: WIDTH + 1 - x, y }
}

// Each view reflects exactly one axis, so its inverse is the same transform.
export const screenToWorld = worldToScreen

export function screenDelta(from: Cell, to: Cell, perspective: Owner): Cell {
  const origin = worldToScreen(from, perspective)
  const destination = worldToScreen(to, perspective)
  return { x: destination.x - origin.x, y: destination.y - origin.y }
}

function screenDirection({ x, y }: Cell) {
  if (x) return x > 0 ? 'right' : 'left'
  return y > 0 ? 'down' : 'up'
}

const arrows = { right: '→', left: '←', down: '↓', up: '↑' }

export function movementArrow(from: Cell, to: Cell, perspective: Owner) {
  return arrows[screenDirection(screenDelta(from, to, perspective))]
}

const cardinal = {
  North: { x: -1, y: 0 },
  South: { x: 1, y: 0 },
  West: { x: 0, y: -1 },
  East: { x: 0, y: 1 },
}
const zero = { x: 0, y: 0 }

export function cardinalArrow(direction: keyof typeof cardinal, perspective: Owner) {
  return movementArrow(zero, cardinal[direction], perspective)
}

export function compassDirections(perspective: Owner) {
  const directions = Object.fromEntries(Object.entries(cardinal).map(([name, vector]) =>
    [screenDirection(screenDelta(zero, vector, perspective)), name]))
  return { up: directions.up, right: directions.right, down: directions.down, left: directions.left }
}

export function routeSegments(origin: Cell, path: readonly Cell[], crossings: readonly number[], perspective: Owner) {
  const segments: Cell[][] = [[worldToScreen(origin, perspective)]]
  path.forEach((point, index) => {
    const screen = worldToScreen(point, perspective)
    if (crossings.includes(index)) {
      const departingLeft = screen.x === WIDTH
      segments.at(-1)!.push({ x: departingLeft ? 0.5 : WIDTH + 0.5, y: screen.y })
      segments.push([{ x: departingLeft ? WIDTH + 0.5 : 0.5, y: screen.y }])
    }
    segments.at(-1)!.push(screen)
  })
  return segments
}
