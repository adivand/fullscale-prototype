import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { siegeFixture } from '../tests/p2-fixtures'
import { SAVE_KEY, serialize } from '../src/p2/session'

const title = (page: Page) => page.locator('#phase-title')
const stack = (page: Page) => page.getByRole('list', { name: 'Order stack' })
const button = (page: Page, name: string | RegExp) => page.locator('.operations').getByRole('button', { name })

async function program(page: Page, owner: 'West' | 'East', plays: RegExp[] = []) {
  await expect(title(page)).toHaveText(`Pass to ${owner}`)
  await expect(stack(page)).toHaveCount(0)
  await button(page, `I’m ${owner}`).tap()
  for (const play of plays) {
    await stack(page).getByRole('button', { name: play }).first().tap()
    await button(page, 'Before END').tap()
  }
  await button(page, 'Commit orders').tap()
}

test('P2-TEST-34 · private touch programming through City destruction and next turn', async ({ page }) => {
  test.setTimeout(75_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./p2.html')
  await expect(page).toHaveTitle(/P2\.0 City Siege/)
  await expect(page.locator('.board .cell')).toHaveCount(48)
  await expect(page.locator('.city-slot')).toHaveCount(6)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await program(page, 'West', [/L1.*Signal/, /Infantry Deploy/])
  await expect(page.locator('body')).not.toContainText('Infantry Deploy')
  await program(page, 'East', [/L2.*Signal/, /Oil Rig Construct/])
  await expect(page.locator('body')).not.toContainText('Oil Rig Construct')
  await button(page, 'Reveal orders').tap()
  await expect(title(page)).toHaveText('Reveal beat 1')
  await expect(page.locator('.pair .west')).toContainText(/Infantry Deploy\s*Target L1/)
  await expect(page.locator('.pair .east')).toContainText(/Oil Rig Construct\s*Target L2/)
  await expect(page.locator('.effects')).toContainText('West noted L1')
  await expect(page.locator('.effects')).toContainText('East noted L2')
  await expect(page.locator('[data-slot="EAST:2"]')).toContainText('Oil Rig × 1')
  await expect(page.locator('[data-slot="EAST:2"]')).toContainText('City intact')
  await page.locator('#zones summary').tap()
  await expect(page.locator('#zones')).toContainText('Oil Rig Construct · TW 1 · returns turn 3')
  await button(page, 'Continue orders').tap()
  await expect(title(page)).toHaveText('Automatic Resolution')
  await button(page, 'Resolve rank 1').tap()
  await expect(page.getByRole('img', { name: /West Infantry at column 1, row 2/ })).toBeVisible()
  await button(page, 'Finish turn').tap()

  for (let turn = 2; turn <= 9; turn++) {
    const west = turn === 2 ? [/L2.*Signal/, /Infantry Deploy/] :
      turn === 3 ? [/L3.*Signal/, /Infantry Deploy/] : []
    await program(page, 'West', west)
    await program(page, 'East')
    await button(page, 'Reveal orders').tap()
    if (west.length) await button(page, 'Continue orders').tap()
    for (let rank = 1; rank <= Math.min(turn, 3); rank++) {
      await button(page, `Resolve rank ${rank}`).tap()
      if (turn === 7 && rank === 1) {
        await expect(page.locator('[data-slot="EAST:1"]')).toContainText('City destroyed')
        await expect(page.locator('[data-slot="EAST:2"]')).toContainText('Oil Rig × 1')
        await expect(page.locator('.effects')).toContainText('City destroyed · EAST L1')
      }
    }
    if (turn === 9) break
    await button(page, 'Finish turn').tap()
    if (turn === 7) {
      await expect(title(page)).toHaveText('Pass to West')
      await expect(page.locator('.turn-block')).toContainText('TURN 08')
      await expect(page.locator('.siege-score .east')).toContainText('2/3 Cities')
      await expect(page.locator('.siege-score .east')).toContainText('3 R available')
    }
  }
  await expect(title(page)).toHaveText('West wins')
  await expect(page.locator('.siege-score .east')).toContainText('0/3 Cities')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  expect(errors).toEqual([])
})

test('P2-TEST-30 · seeded browser replay shows both last Cities surviving', async ({ page }) => {
  const fixture = siegeFixture('before-mutual')
  await page.addInitScript(({ key, value }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, value)
  }, { key: SAVE_KEY, value: serialize(fixture) })
  await page.goto('./p2.html')
  await expect(page.locator('.city-slot').filter({ hasText: 'Last City threatened' })).toHaveCount(0)
  await expect(stack(page)).toHaveCount(0)
  await button(page, `Resolve rank ${fixture.game.rank + 1}`).tap()
  await expect(page.getByRole('status')).toHaveText('Mutual final defense. Both Cities survive.')
  await expect(page.locator('.city-slot.defended')).toHaveCount(2)
  await expect(page.locator('.city-slot.defended').filter({ hasText: 'City saved' })).toHaveCount(2)
  await expect(page.locator('.siege-score .west')).toContainText('1/3 Cities')
  await expect(page.locator('.siege-score .east')).toContainText('1/3 Cities')
  await button(page, 'Finish turn').tap()
  await expect(title(page)).toHaveText('Pass to West')
})

test('a legal seeded match concludes at the third lost City and can start again', async ({ page }) => {
  const fixture = siegeFixture('victory')
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), { key: SAVE_KEY, value: serialize(fixture) })
  await page.goto('./p2.html')
  await expect(title(page)).toHaveText('West wins')
  await expect(page.locator('.siege-score .east')).toContainText('0/3 Cities')
  await button(page, /New P2 Game/).tap()
  await page.getByRole('dialog').getByRole('button', { name: 'New P2 Game' }).tap()
  await expect(title(page)).toHaveText('Pass to West')
  await expect(page.locator('.siege-score .east')).toContainText('3/3 Cities')
})

test('P2-TEST-33 · P1 save is isolated and a reload conceals private orders', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('fullscale.p1.session', '{"version":1,"seed":23,"commands":[]}'))
  await page.goto('./p2.html')
  await expect(title(page)).toHaveText('Pass to West')
  await program(page, 'West', [/Draw Card/])
  await page.reload()
  await expect(title(page)).toHaveText('Pass to East')
  await expect(stack(page)).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText('Draw Card')
  expect(await page.evaluate(() => localStorage.getItem('fullscale.p1.session'))).toContain('"version":1')
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!).version, SAVE_KEY)).toBe(2)
})
