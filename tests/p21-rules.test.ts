import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { HEIGHT, WIDTH, route } from '../src/engine/geometry'
import { ACTIONS, OPENING, SUPPLY } from '../src/p21/cards'
import { RULES_VERSION } from '../src/p21'
import { GAME_VERSION } from '../src/p21/session'

it('keeps the public P2.1 registry, opening cards and movement geometry synchronized with the engine', () => {
  const rules = JSON.parse(readFileSync(new URL('../public/rules-p2-1.json', import.meta.url), 'utf8'))
  expect(rules.rulesVersion).toBe(RULES_VERSION)
  expect(rules.gameVersion).toBe(GAME_VERSION)
  expect(rules.cards).toEqual(ACTIONS)
  expect(rules.startingHand).toEqual(OPENING)
  expect(rules.drawSupply).toEqual(SUPPLY)
  expect(rules.board).toMatchObject({ width: WIDTH, height: HEIGHT, terminalRows: { WEST: HEIGHT, EAST: 1 } })
  expect(rules.board.westRouteLane1).toEqual(route('WEST', 1).map(({ x, y }) => [x, y]))
})
