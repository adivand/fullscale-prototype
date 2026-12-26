import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { HEIGHT, WIDTH, route } from '../src/engine/geometry'
import { ACTIONS, OPENING, SUPPLY } from '../src/p21/cards'
import { RULES_VERSION } from '../src/p21'
import { HISTORICAL_RULES_VERSION } from '../src/p21/state'
import { GAME_VERSION, HISTORICAL_GAME_VERSION } from '../src/p21/session'

it.each([['p2-1', HISTORICAL_RULES_VERSION, HISTORICAL_GAME_VERSION], ['p2-3', RULES_VERSION, GAME_VERSION]])(
  'keeps rules %s synchronized with the engine', (file, rulesVersion, gameVersion) => {
  const rules = JSON.parse(readFileSync(new URL(`../public/rules-${file}.json`, import.meta.url), 'utf8'))
  expect(rules.rulesVersion).toBe(rulesVersion)
  expect(rules.gameVersion).toBe(gameVersion)
  expect(rules.cards).toEqual(ACTIONS)
  expect(rules.startingHand).toEqual(OPENING)
  expect(rules.drawSupply).toEqual(SUPPLY)
  expect(rules.board).toMatchObject({ width: WIDTH, height: HEIGHT, terminalRows: { WEST: HEIGHT, EAST: 1 } })
  expect(rules.board.westRouteLane1).toEqual(route('WEST', 1).map(({ x, y }) => [x, y]))
})
