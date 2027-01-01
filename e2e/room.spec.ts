import type { Page } from '@playwright/test'
import { expect, openFlat, test, view } from './app.ts'

/** The state people work in: the sound is on and its bar has gone. */
const soundOn = async (page: Page) => {
  await page.getByRole('button', { name: 'Turn on sound' }).click()
  await page.locator('.gate.on').getByRole('button', { name: 'Done' }).click()
}
/** Every screen is used as it is: nothing is cut, nothing scrolls sideways unasked, nothing covered can be reached, nothing moves by itself. */
const sideways = (page: Page) => page.evaluate(() => [...document.querySelectorAll('.shape, .side, .shelf, .strip, .sequence, .deck, .top, #main')]
  .filter((e) => e.scrollWidth - e.clientWidth > 1 && getComputedStyle(e).overflowX !== 'visible').map((e) => `${e.className} +${e.scrollWidth - e.clientWidth}`))

for (const [width, height] of [[1440, 900], [1280, 720], [820, 1180], [390, 844]] as const) test(`no stage of Shape scrolls sideways or cuts a control at ${width}x${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height })
  await openFlat(page)
  await view(page, 'Shape')
  const stages = page.locator('.groups .seg button')
  for (let i = 0; i < await stages.count(); i++) {
    await stages.nth(i).click()
    expect(await sideways(page)).toEqual([])
    const cut = await page.evaluate(() => [...document.querySelectorAll('.mod select, .mod header button, .mod header label')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1) }).map((e) => e.getAttribute('aria-label') ?? e.textContent))
    expect(cut).toEqual([])
  }
})
test('an upright tablet shows the sounds beside the knobs, and the keys below both', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 })
  await openFlat(page)
  const shelf = page.getByRole('complementary', { name: 'Sounds' }), quick = (await page.locator('.quick').boundingBox())!, box = (await shelf.boundingBox())!, keys = (await page.locator('.deck .keys').boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(quick.x + quick.width - 1)
  expect(keys.y).toBeGreaterThanOrEqual(box.y + box.height - 1)
  await shelf.getByRole('button', { name: 'Girder Bass' }).click()
  await expect(page.locator('.screen-name')).toContainText('Girder')
})
test('automation is drawn sixteen steps at a time on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openFlat(page)
  await view(page, 'Sequence')
  await page.getByRole('button', { name: 'Automation', exact: true }).or(page.getByRole('tab', { name: 'Automation' })).click()
  const steps = page.locator('.lane [role=slider]')
  await expect(steps).toHaveCount(16)
  expect((await steps.first().boundingBox())!.width).toBeGreaterThan(20)
  await page.getByRole('group', { name: 'Steps shown' }).getByRole('button', { name: '17–32' }).click()
  await expect(steps.first()).toHaveAttribute('aria-label', /step 17$/)
  const lane = (await page.locator('.lane').boundingBox())!
  await page.mouse.click(lane.x + lane.width / 32, lane.y + 4)
  await expect(steps.first()).not.toHaveAttribute('aria-valuetext', 'follows the knob')
  // The keyboard crosses from one page to the next.
  await page.getByRole('group', { name: 'Steps shown' }).getByRole('button', { name: '1–16' }).click()
  await steps.last().focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.lane [data-step="16"]')).toBeFocused()
})
test('Fit all shows the whole patch on a phone, and a module leads back to its jacks', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openFlat(page)
  await view(page, 'Patch')
  await page.getByRole('button', { name: 'Fit all' }).click()
  const wrap = (await page.locator('.diagram-wrap').boundingBox())!
  for (const n of await page.locator('.node').all()) { const r = (await n.boundingBox())!; expect(r.x + r.width).toBeLessThanOrEqual(wrap.x + wrap.width + 1) }
  await page.getByRole('button', { name: 'Go to Reverb' }).click()
  await expect(page.getByRole('button', { name: 'Fit all' })).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('[data-node="reverb"]')).toBeInViewport()
})
test('every envelope knob of Studio shows its value, and the mixer keeps its margin', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openFlat(page)
  await soundOn(page)
  await view(page, 'Studio')
  const low = await page.evaluate(() => { const box = document.querySelector('.shape')!.getBoundingClientRect(); return [...document.querySelectorAll('.mod-env1 .dial-value, .mod-filter .dial-value')].filter((e) => e.getBoundingClientRect().bottom > box.bottom + 1).length })
  expect(low).toBe(0)
  await page.locator('.panel-tabs [data-tab=mixer]').click()
  const panel = (await page.locator('.panel:has(.mixer)').boundingBox())!, first = (await page.locator('.mixer fieldset .part-pick b').first().boundingBox())!
  expect(first.x - panel.x).toBeGreaterThan(8)
})
test('the drawing names what is under the pointer at a size that can be read', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openFlat(page)
  await soundOn(page)
  await page.locator('.fp-ctl[data-tip="filter.cutoff"]').hover()
  await expect(page.locator('.fp-tip')).toContainText(/Cutoff.*Hz/)
  const flat = (await page.locator('.flat').boundingBox())!, keys = (await page.locator('.flat-wrap .keys').boundingBox())!
  expect(flat.y + flat.height).toBeLessThanOrEqual(keys.y + 1)
})
test('nothing moves when the sound bar goes, and what it covers cannot be reached', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openFlat(page)
  await page.getByRole('button', { name: 'Turn on sound' }).click()
  await expect(page.locator('.gate.on')).toBeVisible()
  const y = (await page.locator('#main').boundingBox())!.y
  await page.locator('.gate.on').getByRole('button', { name: 'Done' }).click()
  await expect(page.locator('.gate')).toHaveCount(0)
  expect((await page.locator('#main').boundingBox())!.y).toBe(y)
})
test('on a phone the controls under the sound bar are out of reach until it goes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openFlat(page)
  await expect(page.locator('.slot .transport')).toHaveAttribute('inert', '')
  await soundOn(page)
  await expect(page.locator('.slot .transport')).not.toHaveAttribute('inert')
})
test('Fit all shows every module on a phone on its side, and on a small desktop window', async ({ page }) => {
  for (const [width, height] of [[844, 390], [1024, 768]]) {
    await page.setViewportSize({ width, height })
    await openFlat(page)
    await view(page, 'Patch')
    await page.getByRole('button', { name: 'Fit all' }).click()
    await expect.poll(() => page.evaluate(() => { const w = document.querySelector('.diagram-wrap')!.getBoundingClientRect(), m = document.querySelector('#main')!.getBoundingClientRect(); return [...document.querySelectorAll('.node')].map((e) => e.getBoundingClientRect()).filter((r) => r.right > w.right + 1 || r.bottom > Math.min(w.bottom, m.bottom) + 1).length }), { message: `${width}` }).toBe(0)
    await page.getByRole('button', { name: 'Go to Filter' }).click()
    await expect(page.getByRole('button', { name: 'Fit all' })).toHaveAttribute('aria-pressed', 'false')
  }
})
test('the diagram has one Tab stop, and the arrows go from jack to jack', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openFlat(page)
  await view(page, 'Patch')
  await expect(page.locator('.diagram [tabindex="0"]')).toHaveCount(1)
  const out = page.locator('[data-port="out:lfo1.out"]')
  await out.focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.diagram :focus')).toHaveAttribute('data-port', /^in:/)
  await expect(page.locator('.diagram [tabindex="0"]')).toBeFocused()
})
test('a value that is none is told beside the knob, with what it can be', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openFlat(page)
  await view(page, 'Shape')
  await page.locator('[data-param="filter.cutoff"] .dial-value').click()
  await page.keyboard.type('banana')
  await page.keyboard.press('Enter')
  await expect(page.locator('.reading')).toContainText('It goes from 20 Hz to 18.0 kHz')
  await page.keyboard.press('Escape')
  await expect(page.locator('.reading')).toHaveCount(0)
  await expect(page.locator('[data-param="filter.cutoff"] .dial-value')).toHaveText('5.20 kHz')
})
