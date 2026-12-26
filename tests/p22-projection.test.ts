import { expect, it } from 'vitest'
import { HEIGHT, OWNERS, WIDTH } from '../src/engine/geometry'
import { screenToWorld, worldToScreen } from '../src/playtest-ui/projection'

it('maps the four screen corners in both perspectives', () => {
  const corners = [{ x: 1, y: 1 }, { x: WIDTH, y: 1 }, { x: 1, y: HEIGHT }, { x: WIDTH, y: HEIGHT }]
  expect(corners.map(cell => screenToWorld(cell, 'WEST'))).toEqual([
    { x: 1, y: 8 }, { x: 6, y: 8 }, { x: 1, y: 1 }, { x: 6, y: 1 },
  ])
  expect(corners.map(cell => screenToWorld(cell, 'EAST'))).toEqual([
    { x: 6, y: 1 }, { x: 1, y: 1 }, { x: 6, y: 8 }, { x: 1, y: 8 },
  ])
})

it('projects each cell uniquely, with exact inverses and 180° rotation', () => {
  const cells = Array.from({ length: WIDTH * HEIGHT }, (_, i) => ({
    x: i % WIDTH + 1, y: Math.floor(i / WIDTH) + 1,
  }))
  for (const side of OWNERS) {
    const projected = cells.map(cell => worldToScreen(cell, side))
    expect(new Set(projected.map(cell => JSON.stringify(cell))).size).toBe(48)
    expect(projected.map(position => screenToWorld(position, side))).toEqual(cells)
  }
  for (const cell of cells) {
    const west = worldToScreen(cell, 'WEST')
    expect(worldToScreen(cell, 'EAST')).toEqual({ x: WIDTH + 1 - west.x, y: HEIGHT + 1 - west.y })
  }
})
