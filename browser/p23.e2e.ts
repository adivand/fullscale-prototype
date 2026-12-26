import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page, TestInfo } from '@playwright/test'
import { LEGACY_SAVE_KEY, SAVE_KEY, commit, serialize, step } from '../src/p21/session'
import type { Session } from '../src/p21/session'
import { aircraft21, programNames, stocked21 } from '../tests/p21-fixtures'

const next = (page: Page) => page.getByTestId('playback-next')
const cell = (page: Page, x: number, y: number) => page.getByTestId(`cell-x${x}-y${y}`)
const end = ['END']

function seal(session: Session, west = end, east = end) {
  session = commit(session, 'WEST', programNames(session, 'WEST', west))
  return commit(session, 'EAST', programNames(session, 'EAST', east))
}

function finishTurn(session: Session) {
  const turn = session.game.turn
  while (session.game.turn === turn) session = step(session)
  return session
}

async function open(page: Page, session: Session, legacy = false) {
  await page.addInitScript(({ key, value }) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, value)
  }, { key: legacy ? LEGACY_SAVE_KEY : SAVE_KEY, value: serialize(session) })
  await page.goto('./')
  await expect(page.locator('.identity')).toContainText('P2.3')
}

async function capture(page: Page, info: TestInfo, name: string) {
  const dir = process.env.FULLSCALE_WRAP_SCREENSHOTS
  if (!dir) return
  mkdirSync(dir, { recursive: true })
  await page.screenshot({ path: join(dir, `${info.project.name}-${name}.png`), animations: 'disabled', scale: 'css' })
}

async function crossings(page: Page, style: 'preview' | 'resolved', departure: 'left' | 'right', count = 1) {
  const route = page.locator(`.${style}-route`).first()
  await expect(route.locator('[data-crossing=departure]')).toHaveCount(count)
  await expect(route.locator('[data-crossing=departure]').first()).toHaveAttribute('data-edge', departure)
  await expect(route.locator('[data-crossing=arrival]').first()).toHaveAttribute('data-edge', departure === 'left' ? 'right' : 'left')
  const segments = await route.locator('polyline').evaluateAll(lines =>
    lines.map(line => line.getAttribute('points')!.split(' ').map(point => Number(point.split(',')[0]))))
  for (const segment of segments) for (let step = 1; step < segment.length; step++) {
    expect(Math.abs(segment[step] - segment[step - 1])).toBeLessThanOrEqual(1)
  }
}

test('Aircraft crosses both edges using numbered waypoints and replays in both orientations', async ({ page }, info) => {
  if (info.project.name === 'chromium-desktop') await page.setViewportSize({ width: 1366, height: 768 })
  await page.addInitScript(() => {
    const animate = Element.prototype.animate
    Element.prototype.animate = function (...args: Parameters<Element['animate']>) {
      const animation = animate.apply(this, args)
      if (this.hasAttribute('data-segments')) animation.pause()
      return animation
    }
  })
  let session = aircraft21('P2.3')
  while (session.game.activationOrder.WEST[session.game.rank] !== session.game.board['2,1']) session = step(session)
  await open(page, session)
  await expect(page.locator('.board')).toHaveAccessibleName(/North and South edges connect/)
  await cell(page, 2, 1).locator('.unit').click()
  await crossings(page, 'preview', 'left', 2)
  await expect(cell(page, 6, 1).locator('.path-step')).toHaveText('←2')
  await expect(cell(page, 6, 2).locator('.path-step')).toHaveText('↑3')
  await expect(cell(page, 2, 3)).toHaveClass(/forecast-destination/)
  await expect(page.locator('.lane-labels > span')).toHaveText(['L1', 'L2', 'L3'])
  await capture(page, info, 'west-aircraft-preview')

  await next(page).click()
  await crossings(page, 'resolved', 'left', 2)
  const landing = cell(page, 2, 3).locator('.unit-position')
  await expect(landing).toHaveAttribute('data-segments', /\|.*\|/)
  const jumps = await landing.evaluate(unit => {
    const effect = unit.getAnimations()[0]?.effect as KeyframeEffect | undefined
    const frames = effect?.getKeyframes() ?? []
    unit.getAnimations().forEach(animation => animation.finish())
    return frames.filter((frame, index) => index > 0 && frame.offset === frames[index - 1].offset).length
  })
  expect(jumps).toBe(2)
  await page.getByTestId('playback-previous').click()
  await page.getByTestId('rotate-board').click()
  if (info.project.name === 'chromium-desktop') await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.locator('.compass')).toHaveAccessibleName(/Up West, right North/)
  await expect(page.locator('.lane-labels > span')).toHaveText(['L3', 'L2', 'L1'])
  await next(page).click()
  await crossings(page, 'resolved', 'right', 2)
  await expect(landing.locator('.unit')).toHaveAccessibleName(/West Aircraft/)
  await capture(page, info, 'east-aircraft-replay')
})

test('automatic Sea wraps North to the terminal L3 City', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  let session = finishTurn(seal(stocked21(18), ['L2', 'Patrol Boat Deploy', 'END']))
  for (let i = 0; i < 2; i++) session = finishTurn(seal(session))
  session = step(seal(session))
  await open(page, session)
  await cell(page, 1, 7).locator('.unit').click()
  await crossings(page, 'preview', 'left')
  await expect(page.locator('[data-slot="EAST:3"]')).toHaveClass(/city-target/)
  await expect(page.locator('.lane-labels .wrap-landing')).toHaveText('L3')
  await expect(cell(page, 6, 7).locator('.path-step')).toHaveText('←1')
  await next(page).click()
  await expect(cell(page, 6, 8).locator('.unit')).toHaveAccessibleName(/West Patrol Boat/)
  expect(await cell(page, 6, 8).locator('.unit-position').evaluate(unit => unit.getAnimations().length)).toBe(0)
  await expect(page.locator('[data-slot="EAST:3"]')).toHaveClass(/attacked/)
  await expect(page.locator('[data-slot="EAST:1"]')).not.toHaveClass(/attacked/)
  await expect(page.locator('.command-column')).toContainText('wrapped North from L1 to L3')
  await capture(page, info, 'sea-city')
})

test('Sea wraps South into a friendly Push', async ({ page }) => {
  const session = seal(stocked21(18), [
    'L1', 'Infantry Deploy', 'Command NORTH', 'L3', 'Patrol Boat Deploy', 'Command SOUTH', 'END',
  ])
  await open(page, session)
  for (let i = 0; i < 4; i++) await next(page).click()
  await crossings(page, 'resolved', 'right')
  await expect(cell(page, 1, 1).locator('.unit')).toHaveAccessibleName(/West Patrol Boat/)
  await expect(cell(page, 2, 1).locator('.unit')).toHaveAccessibleName(/West Infantry/)
  await expect(page.locator('.command-column')).toContainText('Push')
})

for (const scenario of ['North', 'South Surprise', 'South Clash'] as const) {
  test(`Aircraft Command wraps ${scenario}`, async ({ page }) => {
    const north = scenario === 'North'
    const clash = scenario === 'South Clash'
    let session = stocked21(18)
    if (!north) {
      session = finishTurn(seal(session, end, [clash ? 'L2' : 'L1', 'Aircraft Deploy', 'END']))
      for (let i = 0; i < 3; i++) session = finishTurn(seal(session))
    }
    session = seal(session, [north ? 'L1' : 'L3', 'Aircraft Deploy', `Command ${north ? 'NORTH' : 'SOUTH'}`, 'END'],
      clash ? ['Draw Card', 'L2', 'Command NORTH', 'END'] : end)
    // No Draw Card has been played this turn by either owner.
    await open(page, session)
    await next(page).click()
    await next(page).click()
    // Two different Aircraft can reach x=2 on a paired beat.
    await crossings(page, 'resolved', north ? 'left' : 'right')
    if (north) await expect(cell(page, 6, 1).locator('.unit')).toHaveAccessibleName(/West Aircraft/)
    else if (clash) {
      await expect(cell(page, 2, 1).locator('.unit')).toHaveCount(0)
      await expect(page.locator('.command-column')).toContainText('Clash')
    } else {
      await expect(cell(page, 2, 1).locator('.unit')).toHaveAccessibleName(/West Aircraft/)
      await expect(page.locator('.command-column')).toContainText('Surprise')
    }
  })
}

test('loads a bounded save from its original key and keeps its historical edge route', async ({ page }) => {
  let session = aircraft21()
  while (session.game.activationOrder.WEST[session.game.rank] !== session.game.board['2,1']) session = step(session)
  await open(page, session, true)
  await next(page).click()
  await expect(page.locator('.wrap-route')).toHaveCount(0)
  await expect(cell(page, 1, 2)).toHaveClass(/trace/)
  await expect(cell(page, 6, 2)).not.toHaveClass(/trace/)
  await page.getByTestId('playback-previous').click()
  await next(page).click()
  await expect(cell(page, 2, 3).locator('.unit')).toHaveAccessibleName(/West Aircraft/)
  expect(await page.evaluate(key => !!localStorage.getItem(key), LEGACY_SAVE_KEY)).toBe(true)
})
