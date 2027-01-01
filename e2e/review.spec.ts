/** What an independent review of the look and use found before 2.4. */
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { cap, expect, lead, menu, notes, openFlat, test, turnOn, view } from './app.ts'

const boxes = (page: Page, selector: string) => page.locator(selector).evaluateAll((all) => all.map((e) => { const r = e.getBoundingClientRect(); return { top: r.top, left: r.left, right: r.right, bottom: r.bottom } }))

test('the menu of a pattern can be read', async ({ page }) => {
  await openFlat(page)
  await notes(page, 'Roll')
  await page.getByRole('button', { name: /^Pattern 1, actions/ }).first().click()
  await expect(page.locator('.pop:popover-open').getByRole('button', { name: 'Clear', exact: true })).toBeVisible()
  await page.waitForTimeout(400)
  const found = await new AxeBuilder({ page }).include('.pop:popover-open').withRules(['color-contrast']).analyze()
  expect(found.violations.flatMap((v) => v.nodes.map((n) => n.html))).toEqual([])
  // Icons are not text, so this one is measured by hand.
  const [ink, ground] = await page.locator('.pop:popover-open .pop-top button').evaluate((e) => { const bare = (c: string) => /(, |\/ )0\)$/.test(c); let on: Element | null = e; while (on && bare(getComputedStyle(on).backgroundColor)) on = on.parentElement; return [getComputedStyle(e).color, getComputedStyle(on!).backgroundColor] })
  expect(ink).not.toBe(ground)
  const light = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).reduce((s, x) => s + Number(x), 0)
  expect(Math.abs(light(ink) - light(ground)) / (c1(ink) ? 3 : 765)).toBeGreaterThan(0.4)
})
/** Browsers write mixed colours from 0 to 1 and plain ones from 0 to 255. */
const c1 = (c: string) => c.startsWith('color(') || c.startsWith('oklab')
test('a cable of your own lies over the modules, and a jack under it can still be pressed', async ({ page }) => {
  await openFlat(page)
  await view(page, 'Cables')
  await page.locator('[data-port="out:lfo1.out"]').click()
  await page.locator('[data-port="in:vca.am"]').click()
  await expect(page.locator('.wires.over .wire')).not.toHaveCount(0)
  expect(await page.evaluate(() => { const over = document.querySelector('.wires.over')!; return [...document.querySelectorAll('.diagram .node')].every((n) => !!(n.compareDocumentPosition(over) & Node.DOCUMENT_POSITION_FOLLOWING)) && getComputedStyle(over).pointerEvents })).toBe('none')
  await page.locator('[data-port="out:lfo1.out"]').click()
  await expect(page.locator('.diagram.choosing')).toBeVisible()
})
test('the place in the song goes back to the start with Stop', async ({ page }) => {
  await openFlat(page)
  const place = page.locator('.meter .pos').first()
  await turnOn(page)
  await cap(page, 'Play').click()
  await expect(place).toHaveText(/^1\.[34]$|^[2-9]/, { timeout: 20000 })
  await cap(page, 'Stop').click()
  await expect(place).toHaveText('1.1')
})
test('a save asked for is answered with a word', async ({ page }) => {
  await openFlat(page)
  const word = page.locator('.proj small')
  // Nothing of this song was kept yet, so nothing is said of it.
  await expect(word).toHaveText('')
  await page.keyboard.press('Control+s')
  await expect(word).toHaveText('Saved')
  expect((await word.boundingBox())!.width).toBeGreaterThan(20)
})
test('the start button keeps its words on a phone lying on its side, and the open place of the library is in view', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await openFlat(page)
  const start = page.locator('.gate button').nth(1)
  expect(await start.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1)
  await page.setViewportSize({ width: 390, height: 844 })
  await menu(page, 'Projects')
  await expect(async () => { const [b] = await boxes(page, '.places [aria-current]'); expect(b.left).toBeGreaterThanOrEqual(0); expect(b.right).toBeLessThanOrEqual(390) }).toPass()
})
test('the times of an envelope stay in one row, and the chosen empty pattern shows the focus', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  await openFlat(page)
  await lead(page, 'Envelope 1')
  expect(new Set((await boxes(page, '.lead-env1 .dial')).map((b) => Math.round(b.top))).size).toBe(1)
  await page.goto('./')
  await notes(page, 'Roll')
  const pat = page.locator('.pat.empty[aria-pressed="true"]').first()
  await page.keyboard.press('Tab')
  await pat.focus()
  expect(await pat.evaluate((e) => [getComputedStyle(e).outlineStyle, getComputedStyle(e).outlineWidth])).toEqual(['solid', '3px'])
})
