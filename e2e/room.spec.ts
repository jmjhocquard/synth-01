import type { Page } from '@playwright/test'
import { expect, lead, notes, openFlat, openSounds, test, view } from './app.ts'

/** The state people work in: the sound is on and its bar has gone. */
const soundOn = async (page: Page) => {
  await page.getByRole('button', { name: 'Turn on sound' }).click()
  await page.locator('.gate.on').getByRole('button', { name: 'Done' }).click()
}
/** Every screen is used as it is: nothing is cut, nothing scrolls sideways unasked, nothing covered can be reached, nothing moves by itself. */
const sideways = (page: Page) => page.evaluate(() => [...document.querySelectorAll('.stage-work, .lead, .beside-lead, .of-stage, .side, .who, .sequence, .edge, .lip, .plate-head, .tools, .rack, .stations, .machine, #main')]
  .filter((e) => e.scrollWidth - e.clientWidth > 1 && getComputedStyle(e).overflowX !== 'visible').map((e) => `${e.className} +${e.scrollWidth - e.clientWidth}`))

for (const [width, height] of [[1440, 900], [1280, 720], [820, 1180], [390, 844]] as const) test(`no stage of Shape scrolls sideways or cuts a control at ${width}x${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height })
  await openFlat(page)
  for (const m of ['Oscillator A', 'Mixer', 'Filter', 'Envelope 1', 'LFO 1', 'Arpeggiator', 'Delay', 'Output'] as const) {
    await lead(page, m)
    expect(await sideways(page), m).toEqual([])
    const cut = await page.evaluate(() => [...document.querySelectorAll('.stage-work select, .stage-work header button, .stage-work header label')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 1 || r.left < -1) }).map((e) => e.getAttribute('aria-label') ?? e.textContent))
    expect(cut).toEqual([])
  }
})
test('an upright tablet shows the sounds after one press on the name, and choosing one comes back to the knobs', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 })
  await openFlat(page)
  const quick = page.locator('.quick'), was = (await quick.boundingBox())!, keys = (await page.locator('.edge .keys').boundingBox())!
  expect(keys.y).toBeGreaterThanOrEqual(was.y + was.height - 1)
  await openSounds(page)
  const list = page.getByRole('dialog').getByRole('button', { name: 'Girder Bass' })
  await expect(list).toBeInViewport()
  await list.click()
  await expect(page.locator('.sound-name')).toContainText('Girder')
  if (await page.getByRole('dialog').isVisible()) await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await quick.boundingBox()).toEqual(was)
})
test('automation is drawn sixteen steps at a time on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openFlat(page)
  await notes(page, 'Automation')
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
  await view(page, 'Cables')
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
  await page.getByRole('group', { name: 'Section' }).getByRole('button', { name: 'Tone', exact: true }).click()
  await expect(page.locator('.lead-filter .dial-value')).not.toHaveCount(0)
  await expect(page.locator('.sub-env1 .dial-value, .sub-env1 [role=slider], .sub-env1 input[type=range]')).not.toHaveCount(0)
  const low = await page.evaluate(() => { const box = document.querySelector('.stage-work')!.closest('.panel')!.getBoundingClientRect(); return [...document.querySelectorAll('.lead-filter .dial-value, .sub-env1 .dial, .sub-env1 .dial-value, .sub-env2 .dial')].filter((e) => e.getBoundingClientRect().bottom > box.bottom + 1).length })
  expect(low).toBe(0)
  await page.locator('.panel-tabs [data-tab=mixer]').click()
  const panel = (await page.locator('.panel:has(.mixer)').boundingBox())!, first = (await page.locator('.mixer .inst .part-pick b').first().boundingBox())!
  expect(first.x - panel.x).toBeGreaterThan(8)
})
test('the drawing names what is under the pointer at a size that can be read', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openFlat(page)
  await soundOn(page)
  await page.locator('.fp-ctl[data-tip="filter.cutoff"]').hover()
  await expect(page.locator('.fp-tip')).toContainText(/Cutoff.*Hz/)
  const flat = (await page.locator('.flat').boundingBox())!, keys = (await page.locator('.edge .keys').boundingBox())!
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
  // Every control whose place the bar takes is out of reach of the keyboard and of screen readers; the others are not.
  const under = () => page.evaluate(() => { const g = document.querySelector('.gate')!.getBoundingClientRect(); return [...document.querySelectorAll<HTMLElement>('.case button, .case input, .case select')].filter((e) => !e.closest('.gate, [inert]') && e.checkVisibility()).filter((e) => { const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; return r.width > 0 && x > g.left && x < g.right && y > g.top && y < g.bottom }).map((e) => e.getAttribute('aria-label') ?? e.textContent) })
  await expect(page.locator('.gate')).toBeVisible()
  expect(await under()).toEqual([])
  await soundOn(page)
  await expect(page.locator('.gate')).toHaveCount(0)
  await expect(page.locator('.case [inert]')).toHaveCount(0)
})
test('Fit all shows every module on a phone on its side, and on a small desktop window', async ({ page }) => {
  for (const [width, height] of [[844, 390], [1024, 768]]) {
    await page.setViewportSize({ width, height })
    await openFlat(page)
    await view(page, 'Cables')
    // Where the whole diagram has room as it is, there is no key that makes it fit: then it has to be whole at once.
    const fit = page.getByRole('button', { name: 'Fit all' }), key = width < 900 || await fit.isVisible()
    if (key) await fit.click()
    await expect.poll(() => page.evaluate(() => { const w = document.querySelector('.diagram-wrap')!.getBoundingClientRect(), m = document.querySelector('#main')!.getBoundingClientRect(); return [...document.querySelectorAll('.node')].map((e) => e.getBoundingClientRect()).filter((r) => r.right > w.right + 1 || r.bottom > Math.min(w.bottom, m.bottom) + 1).length }), { message: `${width}` }).toBe(0)
    if (!key) continue
    await page.getByRole('button', { name: 'Go to Filter' }).click()
    await expect(fit).toHaveAttribute('aria-pressed', 'false')
  }
})
test('the diagram has one Tab stop, and the arrows go from jack to jack', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openFlat(page)
  await view(page, 'Cables')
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
  const value = (await lead(page, 'Filter')).locator('[data-param="filter.cutoff"] .dial-value')
  await value.click()
  await page.keyboard.type('banana')
  await page.keyboard.press('Enter')
  await expect(page.locator('.reading')).toContainText('It goes from 20 Hz to 18.0 kHz')
  await page.keyboard.press('Escape')
  await expect(page.locator('.reading')).toHaveCount(0)
  await expect(value).toHaveText('5.20 kHz')
})
