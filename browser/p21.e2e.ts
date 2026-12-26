import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Locator, Page, TestInfo } from '@playwright/test'
import { newSession, restore, SAVE_KEY, serialize } from '../src/p21/session'
import { siege21, stocked21 } from '../tests/p21-fixtures'

const title = (page: Page) => page.locator('#phase-title')
const stack = (page: Page) => page.getByRole('list', { name: 'Order stack' })
const control = (page: Page, action: string) => page.locator(`#app [data-action="${action}"]`).first()
const board = (page: Page) => page.locator('.board-wrap')
const drawer = (page: Page, action: string) => page.locator(`dialog [data-action="${action}"]`)
async function menu(page: Page, action: string) {
  await page.getByTestId('open-game-menu').click()
  await drawer(page, action).click()
}

// Playwright WebKit exposes native taps but no multi-step mobile touch driver.
function webkitTouch(target: Locator, type: string, x: number, y: number) {
  return target.evaluate((element, gesture) => {
    const point = { identifier: 1, target: element, clientX: gesture.x, clientY: gesture.y }
    const active = gesture.type === 'touchstart' || gesture.type === 'touchmove'
    const event = new Event(gesture.type, { bubbles: true, cancelable: true })
    Object.defineProperties(event, {
      touches: { value: active ? [point] : [] },
      targetTouches: { value: active ? [point] : [] },
      changedTouches: { value: [point] },
    })
    return element.dispatchEvent(event)
  }, { type, x, y })
}

async function shot(page: Page, info: TestInfo, name: string, region?: string) {
  const directory = process.env.FULLSCALE_SCREENSHOTS
  if (directory && info.project.name === 'chromium-iphone14') {
    mkdirSync(directory, { recursive: true })
    const path = join(directory, `${name}.png`)
    if (region) await page.locator(region).screenshot({ path, animations: 'disabled' })
    else await page.screenshot({ path, fullPage: true, animations: 'disabled' })
  }
}

async function assertFits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(await page.evaluate(() => innerWidth))
}

async function unlock(page: Page, owner: 'West' | 'East') {
  await expect(title(page)).toHaveText(`Pass to ${owner}`)
  await expect(stack(page)).toHaveCount(0)
  await control(page, 'unlock').click()
  await expect(board(page)).toHaveAttribute('data-perspective', owner.toUpperCase())
  await expect(board(page).locator('.city-row').last()).toHaveAttribute('aria-label', `${owner} City slots`)
}

async function program(page: Page, owner: 'West' | 'East', selectors: string[] = []) {
  await unlock(page, owner)
  for (const selector of selectors) {
    await stack(page).getByTestId(selector).click()
    await control(page, 'queue').click()
  }
  await page.getByTestId('commit-orders').click()
}

async function stackIds(page: Page) {
  return stack(page).locator('[data-card-id]').evaluateAll(elements => elements.map(element => (element as HTMLElement).dataset.cardId!))
}

test.beforeEach(async ({ page }, info) => {
  if (info.project.name.includes('iphone')) await page.setViewportSize({ width: 390, height: 844 })
})

test('private drafts, orientation, overplaying, drag, undo locks and historical reveal', async ({ page }, info) => {
  test.setTimeout(75_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  await page.goto('./')
  await expect(page).toHaveTitle(/P2\.2\.1/)
  await expect(board(page).locator('.cell')).toHaveCount(48)
  await expect(page.getByTestId('cell-x6-y8')).toBeVisible()
  await unlock(page, 'West')
  await assertFits(page)
  await expect(page.getByRole('img', { name: /Up East, right South/ })).toBeVisible()
  const original = await stackIds(page)
  expect(original[0]).toBe('WEST-A4')

  const from = stack(page).locator('[data-drag="WEST-A1"]')
  await from.scrollIntoViewIfNeeded()
  const first = await stack(page).locator('[data-card-row="WEST-A4"]').boundingBox()
  const source = await from.boundingBox()
  if (!first || !source) throw new Error('Drag targets are not visible')
  const sx = source.x + source.width / 2
  const sy = source.y + source.height / 2
  if (info.project.name === 'chromium-iphone14') {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sx, y: sy }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sx, y: first.y + 4 }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  } else if (info.project.name === 'webkit-iphone14') {
    expect(await webkitTouch(from, 'touchstart', sx, sy)).toBe(false)
    expect(await webkitTouch(from, 'touchmove', sx, first.y + 4)).toBe(false)
    await expect(stack(page).locator('.insert-before')).toHaveCount(1)
    await webkitTouch(from, 'touchend', sx, first.y + 4)
  } else {
    await page.mouse.move(sx, sy)
    await page.mouse.down()
    await page.mouse.move(sx, first.y + 4, { steps: 5 })
    await page.mouse.up()
  }
  await expect(stack(page).locator('[data-card-row]').first()).toHaveAttribute('data-card-row', 'WEST-A1')
  for (const selector of ['card-construct-oil-rig', 'card-WEST-A7', 'card-draw-instruction']) {
    await stack(page).getByTestId(selector).click()
    await control(page, 'queue').click()
  }
  await expect(page.getByTestId('resource-estimate')).toContainText('4 / 3 R')
  await expect(page.getByTestId('resource-estimate')).toContainText('Over budget by 1 R')
  await shot(page, info, '01-order-programming')

  let saved = await stackIds(page)
  await page.getByTestId('commit-orders').click()
  await expect(stack(page)).toHaveCount(0)
  await page.getByTestId('edit-orders').click()
  expect(await stackIds(page)).toEqual(saved)

  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(title(page)).toHaveText('Pass to West')
  await expect(stack(page)).toHaveCount(0)
  await page.reload()
  await unlock(page, 'West')
  expect(await stackIds(page)).toEqual(saved)
  await page.getByTestId('commit-orders').click()
  await unlock(page, 'East')
  await expect(page.getByTestId('edit-orders')).toHaveCount(0)
  await expect(page.getByRole('img', { name: /Up West, right North/ })).toBeVisible()
  await expect(board(page).locator('.cell').first()).toHaveAttribute('data-testid', 'cell-x6-y1')
  await shot(page, info, '02-rotated-east-perspective')
  await menu(page, 'copy')
  const state = JSON.parse(await page.getByRole('textbox', { name: 'Observable game state' }).inputValue())
  expect(state.currentPlayer).toBe('EAST')
  expect(state.availableCards).toHaveLength(8)
  expect(JSON.stringify(state)).not.toMatch(/WEST-A[5-9]|drawPile|"seed"/)
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await menu(page, 'ai')
  await page.locator('#order-ids').fill('WEST-A1')
  await drawer(page, 'apply-ids').click()
  await expect(page.locator('#ai-error')).toContainText('exactly once')
  saved = await stackIds(page)
  await page.locator('#order-ids').fill(JSON.stringify(saved))
  await drawer(page, 'apply-ids').click()
  await expect(page.locator('#ai-error')).toContainText('Draft updated')
  await page.keyboard.press('Escape')
  await page.getByTestId('commit-orders').click()
  await expect(page.locator('#order-ids')).toHaveCount(0)
  await page.getByTestId('edit-orders').click()
  expect(await stackIds(page)).toEqual(saved)
  await page.getByTestId('commit-orders').click()

  expect(await stack(page).count()).toBe(0)
  await page.getByTestId('reveal-next-beat').click()
  await expect(title(page)).toHaveText('Reveal beat 1')
  await expect(page.getByTestId('edit-orders')).toHaveCount(0)
  await expect(page.locator('[data-slot="WEST:1"]')).toContainText('Oil Rig × 1')
  await page.getByTestId('reveal-next-beat').click()
  const unit = page.getByTestId('troop-WEST-A7-T1')
  await expect(unit).toHaveAccessibleName(/Power 2, column 2, row 1/)
  if (info.project.name.includes('iphone')) await unit.tap()
  else await unit.hover()
  await expect(page.getByText('Movement preview', { exact: true })).toBeVisible()
  await expect(page.getByTestId('cell-x1-y2')).toHaveClass(/forecast-destination/)
  await shot(page, info, '03-movement-preview')
  await control(page, 'dismiss-preview').click()
  await page.getByTestId('reveal-next-beat').click()
  await expect(page.locator('.effects')).toContainText('insufficient Resources')
  await page.getByTestId('reveal-previous-beat').click()
  await expect(page.locator('.effects')).not.toContainText('insufficient Resources')
  await expect(page.locator('[data-slot="WEST:1"]')).toContainText('Oil Rig × 1')
  await control(page, 'latest').click()
  await expect(page.locator('.effects')).toContainText('insufficient Resources')
  await page.getByTestId('reveal-next-beat').click()
  await control(page, 'activation').click()
  await expect(page.getByRole('region', { name: 'Automatic activation order' })).toContainText('Infantry')
  await expect(page.getByRole('region', { name: 'Automatic activation order' })).toContainText('Pending')
  await shot(page, info, '04-activation-order')
  await page.keyboard.press('Escape')
  await page.getByTestId('resolve-next-activation').click()
  await expect(unit).toHaveAccessibleName(/Power 2, column 1, row 2/)
  await page.reload()
  await expect(unit).toHaveAccessibleName(/Power 2, column 1, row 2/)
  await control(page, 'activation').click()
  await expect(page.getByRole('region', { name: 'Automatic activation order' })).toContainText('Active')
  await page.keyboard.press('Escape')
  await assertFits(page)
  expect(errors).toEqual([])
})

test('live autoplay keeps the board in view between beats', async ({ page }) => {
  await page.goto('./')
  await program(page, 'West', ['signal-lane-1', 'card-WEST-A7', 'card-draw-instruction'])
  await program(page, 'East')
  await expect(title(page)).toHaveText('Orders sealed')

  await page.clock.install()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  const viewport = () => board(page).evaluate(element => {
    const { top, bottom } = element.getBoundingClientRect()
    return { top, bottom, scroll: window.scrollY, height: window.innerHeight }
  })
  const before = await viewport()
  expect(before.scroll).toBe(0)
  expect(before.top).toBeLessThan(before.height)
  expect(before.bottom).toBeGreaterThan(0)

  for (const phase of ['Reveal beat 1', 'Reveal beat 2', 'Automatic Resolution', 'Automatic rank 1', 'Pass to West']) {
    await page.clock.runFor(850)
    await expect(title(page)).toHaveText(phase)
    const after = await viewport()
    expect(after.top).toBeLessThan(after.height)
    expect(after.bottom).toBeGreaterThan(0)
    expect(after.scroll).toBe(0)
    expect(Math.abs(after.top - before.top), phase).toBeLessThanOrEqual(1)
    expect(Math.abs(after.bottom - before.bottom), phase).toBeLessThanOrEqual(1)
  }
})

test('a complete match reaches victory, exports all formats and imports read-only replay', async ({ page }, info) => {
  test.setTimeout(100_000)
  await page.addInitScript(({ key, saved }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, saved)
  }, { key: SAVE_KEY, saved: serialize(newSession(42)) })
  await page.goto('./')
  for (let turn = 1; turn <= 9; turn++) {
    await program(page, 'West', turn <= 3 ? [`signal-lane-${turn}`, 'card-WEST-A7'] : [])
    await program(page, 'East')
    await page.getByTestId('reveal-next-beat').click()
    if (turn <= 3) await page.getByTestId('reveal-next-beat').click()
    for (let rank = 1; rank <= Math.min(turn, 3); rank++) {
      await page.getByTestId('resolve-next-activation').click()
    }
    if (turn !== 9) await page.getByTestId('resolve-next-activation').click()
  }
  await expect(title(page)).toHaveText('West wins')
  await expect(page.locator('.siege-score .east')).toContainText('0/3 Cities')
  await page.getByTestId('export-match').click()
  await expect(page.getByRole('heading', { name: 'Match statistics' })).toBeVisible()
  await expect(page.getByRole('row', { name: /Enemy Cities destroyed/ })).toContainText('3')
  await shot(page, info, '06-match-history')
  await shot(page, info, '07-match-statistics', '.history-grid > section')
  let jsonPath = ''
  for (const label of ['Export JSON', 'Export CSV', 'Export Markdown']) {
    const waitForDownload = page.waitForEvent('download')
    await page.getByRole('button', { name: label, exact: true }).click()
    const file = await waitForDownload
    expect(await file.failure()).toBeNull()
    if (label === 'Export JSON') jsonPath = (await file.path())!
  }
  const oldMatch = await page.evaluate(key => localStorage.getItem(key), SAVE_KEY)
  expect(restore(oldMatch!).game).toEqual(siege21('victory').game)
  await page.getByTestId('import-match').setInputFiles({ name: 'match.json', mimeType: 'application/json',
    buffer: await (await import('node:fs/promises')).readFile(jsonPath) })
  await expect(page.getByRole('status')).toHaveText('Imported match ready for read-only replay.')
  await page.getByTestId('open-replay').click()
  await expect(title(page)).toHaveText(/Turn 1/)
  await control(page, 'timeline').click()
  await page.getByLabel('Jump to turn').selectOption('7')
  await control(page, 'timeline').click()
  await page.getByRole('button', { name: 'Next turn', exact: true }).click()
  await expect(title(page)).toHaveText(/Turn 8/)
  await control(page, 'timeline').click()
  await page.getByRole('button', { name: 'Previous turn', exact: true }).click()
  await expect(title(page)).toHaveText(/Turn 7/)
  await page.getByTestId('reveal-next-beat').click()
  await control(page, 'timeline').click()
  await page.getByLabel('Speed').selectOption('2')
  await page.keyboard.press('Escape')
  await page.clock.install()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.clock.runFor(500)
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  const paused = await title(page).textContent()
  await page.clock.runFor(900)
  await expect(title(page)).toHaveText(paused!)
  await page.getByTestId('rotate-board').click()
  await shot(page, info, '08-replay')
  expect(await page.evaluate(key => localStorage.getItem(key), SAVE_KEY)).toBe(oldMatch)
  await assertFits(page)
})

test('seeded final defense cancels both hits and continues with both Cities', async ({ page }, info) => {
  const session = siege21('before-mutual')
  await page.addInitScript(({ key, value }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value)
  }, { key: SAVE_KEY, value: serialize(session) })
  await page.goto('./')
  await page.getByTestId('resolve-next-activation').click()
  await expect(page.getByText('Mutual final defense. Both Cities survive.', { exact: true })).toBeVisible()
  await expect(page.locator('.city-slot.defended')).toHaveCount(2)
  await page.getByTestId('open-event-history').click()
  await expect(page.locator('#event-log')).toContainText('both attackers go Out of Commission')
  await shot(page, info, '05-combat-and-mutual-defense')
  await page.keyboard.press('Escape')
  await page.getByTestId('reveal-previous-beat').click()
  await expect(page.locator('.city-slot.defended')).toHaveCount(0)
  await page.getByTestId('reveal-next-beat').click()
  await expect(page.locator('.city-slot.defended')).toHaveCount(2)
  await page.getByTestId('resolve-next-activation').click()
  await expect(title(page)).toHaveText('Pass to West')
})

test('can archive, resume, reject invalid imports, and preserve sibling version saves', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('fullscale.p2.session', '{"version":2,"seed":99,"commands":[]}')
    localStorage.setItem('fullscale.p1.session', '{"version":1,"seed":99,"commands":[]}')
  })
  await page.goto('./')
  await unlock(page, 'West')
  const tabs = await page.context().newPage()
  await tabs.goto('./p2.html')
  await expect(tabs).toHaveTitle(/P2\.0/)
  await page.bringToFront()
  await tabs.close()
  await menu(page, 'new')
  await page.getByRole('dialog').getByRole('button', { name: 'New P2.2.1 Game' }).click()
  await expect(title(page)).toHaveText('Pass to West')
  await menu(page, 'history')
  await expect(page.locator('.history-list')).toContainText('Abandoned')
  await page.locator('.history-list article').filter({ hasText: 'Abandoned' }).getByRole('button').click()
  await page.getByTestId('import-match').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await expect(page.getByRole('status')).toContainText('invalid')
  await page.getByRole('button', { name: 'Resume match' }).click()
  await expect(title(page)).toHaveText('Pass to West')
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('fullscale.p2.session')!).seed)).toBe(99)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('fullscale.p1.session')!).seed)).toBe(99)
})

test('card body scrolling and cancelled drag leave the draft intact', async ({ page }, info) => {
  await page.addInitScript(({ key, saved }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, saved)
  }, { key: SAVE_KEY, saved: serialize(stocked21(18)) })
  await page.goto('./')
  await unlock(page, 'West')
  const before = await stackIds(page)
  await stack(page).scrollIntoViewIfNeeded()
  const bounds = await stack(page).boundingBox()
  if (!bounds) throw new Error('The order list is not visible')
  if (info.project.name === 'chromium-iphone14') {
    const cdp = await page.context().newCDPSession(page)
    const x = bounds.x + bounds.width / 2
    const y = bounds.y + bounds.height - 16
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let delta = 25; delta <= 125; delta += 25) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - delta }] })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  } else if (info.project.name === 'webkit-iphone14') {
    const card = stack(page).getByTestId('signal-lane-1')
    const x = bounds.x + bounds.width / 2
    const y = bounds.y + 80
    expect(await webkitTouch(card, 'touchstart', x, y)).toBe(true)
    expect(await webkitTouch(card, 'touchmove', x, y - 40)).toBe(true)
    await stack(page).evaluate(element => { element.scrollTop = 120 })
    await webkitTouch(card, 'touchend', x, y - 40)
  } else {
    await stack(page).hover()
    await page.mouse.wheel(0, 120)
  }
  await expect.poll(() => stack(page).evaluate(element => element.scrollTop)).toBeGreaterThan(0)
  expect(await stackIds(page)).toEqual(before)
  await stack(page).evaluate(element => { element.scrollTop = 0 })
  const handle = stack(page).locator('[data-drag="WEST-A1"]')
  await handle.scrollIntoViewIfNeeded()
  const source = await handle.boundingBox()
  if (!source) throw new Error('The drag handle is not visible')
  const x = source.x + source.width / 2
  if (info.project.name === 'webkit-iphone14') {
    await webkitTouch(handle, 'touchstart', x, source.y + source.height / 2)
    await webkitTouch(handle, 'touchmove', x, source.y - 12)
    await expect(stack(page).locator('.insert-before, .insert-after')).toHaveCount(1)
    await webkitTouch(handle, 'touchcancel', x, source.y - 12)
  } else {
    await page.mouse.move(x, source.y + source.height / 2)
    await page.mouse.down()
    await page.mouse.move(x, source.y - 12, { steps: 4 })
    await expect(stack(page).locator('.insert-before, .insert-after')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await page.mouse.up()
  }
  await expect(stack(page).locator('.insert-before, .insert-after')).toHaveCount(0)
  expect(await stackIds(page)).toEqual(before)
})
