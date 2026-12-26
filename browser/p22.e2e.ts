import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { serialize, SAVE_KEY, unlock } from '../src/p21/session'
import type { Session } from '../src/p21/session'
import { stocked21 } from '../tests/p21-fixtures'
import { analyzeProgram } from '../src/p21'

const viewports = [
  [320, 568], [375, 667], [390, 664], [390, 844], [430, 932], [844, 390],
  [768, 1024], [1024, 768], [1366, 768], [1440, 900], [1920, 1080],
] as const

async function open(page: Page, session?: Session) {
  if (session) await page.addInitScript(({ key, saved }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, saved)
  }, { key: SAVE_KEY, saved: serialize(session) })
  await page.goto('./')
}

async function fits(page: Page, selectors: string[]) {
  const dimensions = await page.evaluate(selectors => ({
    window: [innerWidth, innerHeight],
    document: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
    scroll: [scrollX, scrollY],
    fits: selectors.map(selector => {
      const element = document.querySelector(selector)!
      const rect = element.getBoundingClientRect()
      const clip = element.closest('.board-panel, .operations')?.getBoundingClientRect()
      const visible = rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.right <= innerWidth &&
        rect.top >= 0 && rect.bottom <= innerHeight && (!clip ||
          (rect.top >= clip.top && rect.bottom <= clip.bottom + 1))
      return visible ? null : { selector, bounds: rect.toJSON(), clip: clip?.toJSON() }
    }),
  }), selectors)
  expect(dimensions.document).toEqual(dimensions.window)
  expect(dimensions.scroll).toEqual([0, 0])
  expect(dimensions.fits.filter(Boolean), `Clipped at ${dimensions.window.join(" × ")}`).toEqual([])
}

async function screenshot(page: Page, name: string, project: string) {
  const directory = process.env.FULLSCALE_SCREENSHOTS
  if (!directory || !project.startsWith('chromium')) return
  mkdirSync(directory, { recursive: true })
  await page.screenshot({ path: join(directory, `${name}.png`), animations: 'disabled', scale: 'css' })
}

test('the opening battlefield and primary controls fit the viewport matrix', async ({ page }, info) => {
  test.setTimeout(90_000)
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height })
    await open(page)
    await page.locator('[data-action="unlock"]').click()
    await fits(page, ['.board-wrap', '[data-action="rotate"]', '[data-action="commit"]', '[data-action="menu"]'])
    await expect(page.locator('.board .cell')).toHaveCount(48)
    const mode = width >= 800 ? 'desktop' : width >= 352 && height >= 736 ? 'split' : 'board'
    await expect(page.locator('#app')).toHaveAttribute('data-view', mode)
    if (width === 390 && height === 844) {
      if (info.project.name === 'chromium-iphone14') await screenshot(page, 'after-iphone14-split', info.project.name)
      await page.getByTestId('view-board').click()
      await fits(page, ['.board-wrap', '[data-action="commit"]'])
      if (info.project.name === 'chromium-iphone14') await screenshot(page, 'after-iphone14-board', info.project.name)
      await page.getByTestId('view-orders').click()
      await fits(page, ['.stack', '[data-action="commit"]'])
      if (info.project.name === 'chromium-iphone14') await screenshot(page, 'after-iphone14-orders', info.project.name)
      await page.getByTestId('view-split').click()
    }
    if (width === 1440 && info.project.name === 'chromium-desktop') await screenshot(page, 'after-desktop', info.project.name)
  }
})

for (const size of [10, 15, 18] as const) {
  test(`${size}-card draft retains order, preview and scroll through view changes and reload`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 })
    let session = unlock(stocked21(size), 'WEST')
    const end = session.draft!.cards[0]
    session = { ...session, draft: { owner: 'WEST', cards: [...session.draft!.cards.slice(1), end] } }
    await open(page, session)
    await page.locator('[data-action="unlock"]').click()
    const list = page.getByRole('list', { name: 'Order stack' })
    await expect(list.getByRole('listitem')).toHaveCount(size)
    const draft = await list.locator('[data-card-id]').evaluateAll(cards => cards.map(card => (card as HTMLElement).dataset.cardId))
    await page.getByTestId('view-orders').click()
    const selected = list.getByTestId('card-construct-oil-rig')
    await selected.click()
    await page.locator('[data-action="card-details"]').click()
    await expect(page.getByRole('dialog')).toContainText('TW 0')
    await page.getByRole('button', { name: 'Show on board' }).click()
    await expect(page.getByTestId('view-board')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.city-target')).toHaveAttribute('data-slot', 'WEST:3')
    await page.getByTestId('view-orders').click()
    await expect(selected).toHaveAttribute('aria-pressed', 'true')
    const scroll = await list.evaluate(list => { list.scrollTop = list.scrollHeight; return list.scrollTop })
    if (size >= 15) expect(scroll).toBeGreaterThan(0)
    await page.getByTestId('view-board').click()
    await page.getByTestId('view-orders').click()
    expect(await list.evaluate(list => list.scrollTop)).toBe(scroll)
    await page.reload()
    await expect(list).toHaveCount(0)
    await page.locator('[data-action="unlock"]').click()
    await expect(selected).toHaveAttribute('aria-pressed', 'true')
    expect(await list.evaluate(list => list.scrollTop)).toBe(scroll)
    expect(await list.locator('[data-card-id]').evaluateAll(cards => cards.map(card => (card as HTMLElement).dataset.cardId))).toEqual(draft)
    const estimate = analyzeProgram(session.draft!.cards.map(id => session.game.cardRegistry[id]), session.game.players.WEST.resources)
    await expect(page.getByTestId('resource-estimate')).toContainText(`${estimate.estimate} / ${session.game.players.WEST.resources} R`)
    if (estimate.over) await expect(page.getByTestId('resource-estimate')).toContainText(`Over budget by ${estimate.over} R`)
    await expect(list.getByTestId('card-draw-instruction')).toContainText('Global')
    if (size === 18 && info.project.name === 'chromium-iphone14') {
      await list.evaluate(list => { list.scrollTop = 0 })
      await screenshot(page, 'after-iphone14-long-hand', info.project.name)
    }
    await page.getByTestId('commit-orders').click()
    await expect(page.locator('[data-card-id]')).toHaveCount(0)
    await expect(page.getByTestId('edit-orders')).toBeVisible()
  })
}

test('sheet handle, viewport-height changes and enlarged text preserve controls', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  await page.locator('[data-action="unlock"]').click()
  const handle = page.getByTestId('orders-drag-handle')
  const bounds = (await handle.boundingBox())!
  const x = bounds.x + bounds.width / 2
  const y = bounds.y + bounds.height / 2
  if (info.project.name === 'chromium-iphone14') {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 55 }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await cdp.detach()
  } else {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y - 55, { steps: 5 })
    await page.mouse.up()
  }
  await expect(page.getByTestId('view-orders')).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('view-split').click()
  await page.setViewportSize({ width: 390, height: 664 })
  await expect(page.getByTestId('view-split')).toBeHidden()
  await fits(page, ['.board-wrap', '[data-action="commit"]'])
  await page.setViewportSize({ width: 844, height: 390 })
  await fits(page, ['.board-wrap', '.stack', '[data-action="commit"]'])
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByTestId('view-split')).toHaveAttribute('aria-pressed', 'true')
  if (info.project.name === 'chromium-iphone14') {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 44, bottom: 34, left: 12, right: 12 } })
    const menu = (await page.getByTestId('open-game-menu').boundingBox())!
    const commit = (await page.getByTestId('commit-orders').boundingBox())!
    expect(menu.y).toBeGreaterThanOrEqual(44)
    expect(menu.x + menu.width).toBeLessThanOrEqual(390 - 12)
    expect(commit.y + commit.height).toBeLessThanOrEqual(844 - 34)
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: {} })
    await cdp.detach()
  }
  await page.addStyleTag({ content: 'html {font-size: 22px}' })
  await page.getByTestId('view-orders').click()
  await expect(page.getByTestId('commit-orders')).toBeInViewport({ ratio: 1 })
  await page.getByTestId('open-game-menu').click()
  await expect(page.getByRole('dialog')).toContainText('AI Playtest Mode')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('open-game-menu')).toBeFocused()
})

test('dense resolution keeps both City stacks and playback visible during activations', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, stocked21(18, true))
  expect(await page.locator('.unit').count()).toBeGreaterThanOrEqual(6)
  await expect(page.locator('[data-slot="WEST:1"]')).toContainText('Oil Rig × 10')
  const coords = () => page.locator('.board-wrap').boundingBox()
  const before = await coords()
  for (let rank = 1; rank <= 3; rank++) {
    await page.getByTestId('playback-next').click()
    await expect(page.locator('#phase-title')).toHaveText(`Automatic rank ${rank}`)
    expect(await coords()).toEqual(before)
    await fits(page, ['.board-wrap', '.playback', '[data-testid="open-event-history"]'])
  }
  if (info.project.name === 'chromium-iphone14') await screenshot(page, 'after-iphone14-resolution', info.project.name)
  await page.getByTestId('open-event-history').click()
  expect(await page.locator('#event-log li').count()).toBeGreaterThan(100)
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByTestId('playback-previous').click()
  await expect(page.locator('#phase-title')).toHaveText('Automatic rank 2')
  await page.getByRole('button', { name: 'Return to Latest Beat' }).click()
  await expect(page.locator('#phase-title')).toHaveText('Automatic rank 3')
  await page.setViewportSize({ width: 320, height: 568 })
  await fits(page, ['.board-wrap', '.playback', '[data-testid="open-event-history"]'])
})
