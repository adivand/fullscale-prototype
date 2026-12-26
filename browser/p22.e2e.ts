import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { commit, serialize, SAVE_KEY, step, unlock } from '../src/p21/session'
import type { Session } from '../src/p21/session'
import { aircraft21, programNames, stocked21 } from '../tests/p21-fixtures'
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

async function screenshot(page: Page, name: string, project: string, animations: 'disabled' | 'allow' = 'disabled') {
  const directory = process.env.FULLSCALE_SCREENSHOTS
  if (!directory || !project.startsWith('chromium')) return
  mkdirSync(directory, { recursive: true })
  await page.screenshot({ path: join(directory, `${name}.png`), animations, scale: 'css' })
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

async function assertOrientation(page: Page, owner: 'WEST' | 'EAST') {
  const west = owner === 'WEST'
  const lanes = west ? [1, 2, 3] : [3, 2, 1]
  const opponent = west ? 'EAST' : 'WEST'
  const geometry = await page.locator('.board-wrap').evaluate(wrap => {
    const bounds = (element: Element) => {
      const { x, y, width, height } = element.getBoundingClientRect()
      return { x: x + width / 2, y: y + height / 2 }
    }
    const cells = Array.from(wrap.querySelectorAll<HTMLElement>('.cell'), cell => ({
      ...bounds(cell), xWorld: Number(cell.dataset.x), yWorld: Number(cell.dataset.y),
      border: getComputedStyle(cell, '::after').content === '""',
      barrier: getComputedStyle(cell, '::before').content === '""',
    })).sort((a, b) => a.y - b.y || a.x - b.x)
    const positions = (selector: string) => Array.from(wrap.querySelectorAll<HTMLElement>(selector), element => ({
      ...bounds(element), value: element.dataset.slot ?? element.textContent,
    })).sort((a, b) => a.x - b.x)
    return { cells, lanes: positions('.lane-labels span'), top: positions('.city-row:first-child .city-slot'),
      bottom: positions('.city-row:last-child .city-slot') }
  })
  expect(geometry.cells).toHaveLength(48)
  for (const [index, cell] of geometry.cells.entries()) {
    const column = index % 6 + 1
    const row = Math.floor(index / 6) + 1
    const xWorld = west ? column : 7 - column
    const yWorld = west ? 9 - row : row
    const barrierRow = west ? yWorld - 1 : yWorld
    expect(cell).toMatchObject({
      xWorld, yWorld, border: column === 2 || column === 4,
      barrier: row < 8 && xWorld % 2 === barrierRow % 2,
    })
  }
  for (const [index, lane] of lanes.entries()) {
    const left = geometry.cells[index * 2].x
    const right = geometry.cells[index * 2 + 1].x
    for (const bank of [geometry.lanes, geometry.top, geometry.bottom]) {
      expect(bank[index].x).toBeGreaterThan(left)
      expect(bank[index].x).toBeLessThan(right)
    }
    expect(geometry.lanes[index].value).toBe(`L${lane}`)
    expect(geometry.top[index].value).toBe(`${opponent}:${lane}`)
    expect(geometry.top[index].y).toBeLessThan(geometry.cells[0].y)
    expect(geometry.bottom[index].value).toBe(`${owner}:${lane}`)
    expect(geometry.bottom[index].y).toBeGreaterThan(geometry.cells[47].y)
  }
  await expect(page.locator('.top-wall')).toHaveText(`${opponent} WALL`)
  await expect(page.locator('.bottom-wall')).toHaveText(`${owner} WALL`)
  const compass = page.getByRole('img', { name: /^World compass/ })
  const letters = await compass.evaluate(element => {
    const positions = [...element.children].map(child => {
      const { x, y } = child.getBoundingClientRect()
      return { x, y, letter: child.textContent }
    })
    const [left, , , , right] = positions.slice().sort((a, b) => a.x - b.x)
    const [up, , , , down] = positions.slice().sort((a, b) => a.y - b.y)
    return [up.letter, right.letter, down.letter, left.letter]
  })
  expect(letters).toEqual(west ? ['E', 'S', 'W', 'N'] : ['W', 'N', 'E', 'S'])
  await expect(compass).toHaveAccessibleName(west ?
    'World compass. Up East, right South, down West, left North' :
    'World compass. Up West, right North, down East, left South')
  return geometry
}

test('orientation projects the entire battlefield, compass, lane signals and Command previews', async ({ page }, info) => {
  const desktop = info.project.name === 'chromium-desktop'
  await page.setViewportSize(desktop ? { width: 1366, height: 768 } : { width: 390, height: 844 })
  let session = aircraft21()
  while (session.game.phase === 'RESOLUTION') session = step(session)
  const orders = programNames(session, 'WEST', ['L1', 'Command SOUTH', 'L2', 'Infantry Deploy', 'L3', 'Command NORTH', 'END'])
  session = { ...session, draft: { owner: 'WEST', cards: orders } }
  await open(page, session)
  await page.locator('[data-action="unlock"]').click()
  await expect(page.locator('.identity')).toContainText('P2.3')
  const initial = await assertOrientation(page, 'WEST')
  await expect(page.locator('[data-slot="WEST:1"]')).toContainText('Oil Rig × 10')
  await expect(page.locator('[data-slot="EAST:3"]')).toContainText('Oil Rig × 10')
  for (const [view, south, north, entry] of [['WEST', '→', '←', '→'], ['EAST', '←', '→', '←']] as const) {
    for (const lane of [1, 2, 3]) {
      await page.getByTestId(`signal-lane-${lane}`).click()
      await expect(page.locator('.lane-labels .preview')).toHaveText(`L${lane}`)
      await expect(page.locator(`.cell.preview[data-lane="${lane}"]`)).toHaveCount(16)
      await expect(page.locator('.cell.preview')).toHaveCount(16)
    }
    for (const [name, cell, arrow] of [
      ['Command SOUTH', 'cell-x4-y3', south], ['Command NORTH', 'cell-x4-y3', north],
      ['Infantry Deploy', 'cell-x4-y1', entry],
    ]) {
      const card = page.locator('.order-card').filter({ hasText: name }).first()
      await card.click()
      if (name.startsWith('Command')) await expect(card.locator('.card-mark')).toHaveText(arrow)
      await expect(page.getByTestId(cell)).toHaveClass(/forecast-destination/)
      await expect(page.getByTestId(cell).locator('.path-step')).toHaveText(`${arrow}1`)
    }
    if (view === 'WEST') {
      await screenshot(page, `p221-${desktop ? '1366-west' : 'mobile-split'}`, info.project.name)
      await page.getByTestId('rotate-board').click()
      await assertOrientation(page, 'EAST')
    } else {
      if (desktop) await page.setViewportSize({ width: 1440, height: 900 })
      await screenshot(page, `p221-${desktop ? '1440-east' : 'mobile-east'}`, info.project.name)
    }
  }
  if (desktop) await page.setViewportSize({ width: 1366, height: 768 })
  await page.getByTestId('rotate-board').click()
  expect(await assertOrientation(page, 'WEST')).toEqual(initial)
  const air = page.getByTestId('cell-x6-y3').locator('.unit')
  await air.click()
  await expect(air.locator('.unit-arrow')).toHaveText('←')
  await expect(page.getByTestId('cell-x5-y3').locator('.path-step')).toHaveText('←1')
  await expect(page.getByTestId('cell-x4-y4').locator('.path-step')).toHaveText('↑3')
  await expect(page.getByTestId('cell-x6-y5').locator('.path-step')).toHaveText('↑6')
  await expect(page.getByTestId('cell-x3-y3')).not.toHaveClass(/forecast-step/)
  if (!desktop) await page.getByTestId('view-board').click()
  await screenshot(page, `p221-${desktop ? '1366-west-aircraft' : 'mobile-board'}`, info.project.name)
  await page.getByTestId('rotate-board').click()
  await expect(air.locator('.unit-arrow')).toHaveText('→')
  await expect(page.getByTestId('cell-x5-y3').locator('.path-step')).toHaveText('→1')
  await expect(page.getByTestId('cell-x4-y4').locator('.path-step')).toHaveText('↓3')
  if (desktop) await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByTestId('cell-x4-y6').locator('.unit').click()
  await expect(page.getByTestId('cell-x3-y6').locator('.path-step')).toHaveText('→1')
  await expect(page.getByTestId('cell-x2-y5').locator('.path-step')).toHaveText('↑3')
  await expect(page.getByTestId('cell-x4-y4').locator('.path-step')).toHaveText('↑6')
  await screenshot(page, `p221-${desktop ? '1440-east-aircraft' : 'mobile-east-aircraft'}`, info.project.name)

  await page.getByTestId('commit-orders').click()
  await expect(page.locator('.order-card')).toHaveCount(0)
  await page.locator('[data-action="unlock"]').click()
  await expect(page.locator('#phase-title')).toHaveText('East Orders')
  if (!desktop) await page.getByTestId('view-split').click()
  await assertOrientation(page, 'EAST')
  await page.getByTestId('signal-lane-1').click()
  await page.getByRole('button', { name: 'Before END' }).click()
  await expect(page.locator('.lane-labels .preview')).toHaveText('L1')
  await expect(page.locator('.cell.preview[data-lane="1"]')).toHaveCount(16)
})

test('automatic movement and historical playback keep traces and ranks aligned', async ({ page }, info) => {
  const desktop = info.project.name === 'chromium-desktop'
  await page.setViewportSize(desktop ? { width: 1440, height: 900 } : { width: 390, height: 844 })
  await open(page, aircraft21())
  const next = page.getByTestId('playback-next')
  await expect(page.getByTestId('cell-x2-y1').locator('.unit-arrow')).toHaveText('←') // Boundary-shortened Aircraft.
  await expect(page.getByTestId('cell-x4-y1').locator('.unit-arrow')).toHaveText('↑') // Land follows its snake.
  await expect(page.getByTestId('cell-x6-y8').locator('.unit-arrow')).toHaveText('←') // Sea moves North.
  await next.click()
  await next.click()
  await next.click()
  const landing = page.getByTestId('cell-x6-y3')
  const offset = await landing.locator('.unit-position').evaluate(async unit => {
    const [animation] = unit.getAnimations()
    animation.pause()
    const effect = animation.effect!
    effect.updateTiming({ easing: 'linear' })
    animation.currentTime = Number(effect.getTiming().duration) / 2
    await new Promise(requestAnimationFrame)
    const waypoint = document.querySelector('[data-testid="cell-x4-y2"]')!.getBoundingClientRect()
    const moving = unit.getBoundingClientRect()
    return Math.hypot(moving.x + moving.width / 2 - waypoint.x - waypoint.width / 2,
      moving.y + moving.height / 2 - waypoint.y - waypoint.height / 2)
  })
  expect(offset).toBeLessThan(2)
  await expect(page.locator('#phase-title')).toHaveText('Automatic rank 3')
  await expect(landing.locator('.unit-position')).toHaveAttribute('data-path', '0,2 -1,2 -2,2 -2,1 -1,1 0,1 0,0')
  await expect(page.getByTestId('cell-x4-y2')).toHaveClass(/trace/)
  await expect(page.getByTestId('cell-x3-y1')).not.toHaveClass(/trace/)
  await screenshot(page, `p221-${desktop ? 'desktop' : 'mobile'}-resolution-flight`, info.project.name, 'allow')
  await landing.locator('.unit-position').evaluate(unit => unit.getAnimations().forEach(animation => animation.finish()))
  await screenshot(page, `p221-${desktop ? 'desktop' : 'mobile'}-resolution`, info.project.name)
  await page.getByTestId('playback-previous').click()
  await expect(page.getByTestId('cell-x6-y1').locator('.unit')).toBeVisible()
  await page.getByTestId('rotate-board').click()
  await next.click()
  await expect(landing.locator('.unit-position')).toHaveAttribute('data-path', '0,-2 1,-2 2,-2 2,-1 1,-1 0,-1 0,0')
  await expect(page.getByTestId('cell-x4-y2')).toHaveClass(/trace/)
  await expect(page.getByTestId('cell-x5-y6').locator('.unit-arrow')).toHaveText('→')
})

test('a terminal Aircraft preview and its Surprise and City hit stay in the same lane when rotated', async ({ page }, info) => {
  const desktop = info.project.name === 'chromium-desktop'
  await page.setViewportSize(desktop ? { width: 1440, height: 900 } : { width: 390, height: 844 })
  let session = stocked21(18, false, 'P2.1')
  const initialTurn = session.game.turn
  for (let index = 0; index <= 3; index++) {
    session = commit(session, 'WEST', programNames(session, 'WEST', index === 0 ? ['L3', 'Aircraft Deploy', 'END'] : ['END']))
    session = commit(session, 'EAST', programNames(session, 'EAST', index === 0 ? ['L1', 'Infantry Deploy', 'END'] :
      index === 3 ? ['L3', 'Infantry Deploy', 'END'] : ['END']))
    while (session.game.turn === initialTurn + index && (index < 3 || session.game.phase === 'ORDER')) {
      session = step(session)
    }
  }
  await open(page, session)
  const origin = page.getByTestId('cell-x6-y7')
  const landing = page.getByTestId('cell-x6-y8')
  const target = page.locator('[data-slot="EAST:3"]')
  await origin.locator('.unit').click()
  await expect(landing).toHaveClass(/forecast-destination/)
  await expect(target).toHaveClass(/city-target/)
  await expect(landing.locator('.path-step')).toHaveText('→5')
  await page.getByTestId('rotate-board').click()
  await expect(target).toHaveClass(/city-target/)
  await expect(landing.locator('.path-step')).toHaveText('←5')
  await screenshot(page, `p221-${desktop ? 'desktop' : 'mobile'}-terminal-preview`, info.project.name)
  await page.getByTestId('playback-next').click()
  await expect(page.locator('#phase-title')).toHaveText('Automatic rank 1')
  await expect(landing).toHaveClass(/impact/)
  await expect(landing.locator('.unit')).toHaveAccessibleName(/West Aircraft/)
  await expect(target).toHaveClass(/attacked/)
  await expect(target).toContainText('Oil Rig × 9')
  await page.getByTestId('rotate-board').click()
  await expect(landing).toHaveClass(/impact/)
  await expect(target).toHaveClass(/attacked/)
  await expect(page.locator('.city-slot.attacked')).toHaveCount(1)
  await screenshot(page, `p221-${desktop ? 'desktop' : 'mobile'}-terminal-impact`, info.project.name)
})
