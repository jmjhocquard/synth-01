import { AxeBuilder } from '@axe-core/playwright'
import type { CDPSession, Locator, Page } from '@playwright/test'
import { moduleById, mustParam } from '../src/spec/instrument.ts'
import { expect, heard, openFlat, scrolled, section, settled, test, turnOn, view } from './app.ts'

/** Several real fingers, as the browser itself sees them: it scrolls, selects and cancels as it would on a phone. Only Chromium lets a test do this. */
class Fingers {
  private at = new Map<number, { x: number; y: number }>()
  private cdp: CDPSession
  private page: Page
  constructor(cdp: CDPSession, page: Page) { this.cdp = cdp; this.page = page }
  static async on(page: Page) { return new Fingers(await page.context().newCDPSession(page), page) }
  /** Each message names the one finger that changes: the others stay as they are. */
  private one = (id: number) => [{ id, ...this.at.get(id)! }]
  async down(id: number, x: number, y: number) { this.at.set(id, { x, y }); await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: this.one(id) }) }
  async move(id: number, dx: number, dy: number, steps = 8) {
    const from = this.at.get(id)!
    for (let i = 1; i <= steps; i++) { this.at.set(id, { x: from.x + (dx * i) / steps, y: from.y + (dy * i) / steps }); await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: this.one(id) }); await this.page.waitForTimeout(16) }
  }
  async up(id: number) { const last = this.one(id); this.at.delete(id); await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: this.at.size ? last : [] }) }
  async cancel() { this.at.clear(); await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }) }
}
const middle = async (page: Page, q: string, n = 0) => { const b = (await page.locator(q).nth(n).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const }
const lit = (page: Page) => page.locator('.deck .keys .on').evaluateAll((all) => all.map((e) => Number((e as HTMLElement).dataset.note)).sort((a, b) => a - b))
/** A point low on a white key, where no black key is. */
const key = async (page: Page, note: number) => { const b = (await page.locator(`.deck .keys [data-note="${note}"]`).boundingBox())!; return [b.x + b.width / 2, b.y + b.height * 0.85] as const }

test.describe('fingers', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'only Chromium lets a test send touches the browser scrolls with')

  test('a knob in Shape turns with a finger moving sideways, and the page stays where it is; up and down scrolls and turns nothing', async ({ page }) => {
    await openFlat(page)
    await view(page, 'Shape')
    const f = await Fingers.on(page), knob = page.getByRole('slider', { name: 'Resonance', exact: true }), face = page.locator('.dial-face', { has: knob })
    await face.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    const was = Number(await knob.inputValue()), top = await scrolled(page), b = (await face.boundingBox())!
    await f.down(1, b.x + b.width / 2, b.y + b.height / 2)
    await f.move(1, 90, -4)
    const up = Number(await knob.inputValue())
    expect(up).toBeGreaterThan(was + 0.2)
    await f.move(1, -60, 4)
    expect(Number(await knob.inputValue())).toBeLessThan(up - 0.1)
    await f.up(1)
    expect(await scrolled(page)).toBe(top)
    // So a panel full of knobs can be scrolled with a finger that lands on one of them.
    const held = await knob.inputValue()
    await f.down(1, b.x + b.width / 2, b.y + b.height / 2)
    await f.move(1, 3, top > 0 ? 120 : -120)
    await f.up(1)
    await expect.poll(() => scrolled(page)).not.toBe(top)
    await expect(knob).toHaveValue(held)
  })
  test('touching a knob never makes it jump, and a diagonal movement turns it', async ({ page }) => {
    await openFlat(page)
    const f = await Fingers.on(page), knob = page.locator('.quick').getByRole('slider').nth(1), [x, y] = await middle(page, '.quick .dial-face', 1), was = Number(await knob.inputValue())
    // Beside the middle, held, and with the small tremble of a real finger.
    await f.down(1, x + 20, y + 14)
    await f.move(1, 2, -2, 3)
    await f.up(1)
    await expect(knob).toHaveValue(String(was))
    await page.keyboard.press('Escape')
    // Up and to the left: the two directions must not cancel each other out.
    await f.down(1, x, y)
    await f.move(1, -60, -70)
    await f.up(1)
    expect(Number(await knob.inputValue())).toBeGreaterThan(was + 0.12)
  })
  test('a long press on the instrument selects no text and opens no menu', async ({ page }) => {
    await openFlat(page)
    const f = await Fingers.on(page)
    await page.evaluate(() => { Object.assign(window, { menus: 0 }); addEventListener('contextmenu', (e) => { if (!e.defaultPrevented) (window as unknown as { menus: number }).menus++ }) })
    for (const q of ['.quick .dial-label', '.quick .dial-face', '.quick .dial-value', '.screen-name', '.deck .keys', '.part-name']) {
      const [x, y] = await middle(page, q)
      await f.down(1, x, y)
      await page.waitForTimeout(750)
      await f.up(1)
      expect.soft(await page.evaluate(() => getSelection()!.toString()), q).toBe('')
      await page.keyboard.press('Escape')
    }
    expect(await page.evaluate(() => (window as unknown as { menus: number }).menus)).toBe(0)
  })
  test('an interrupted finger lets go of the knob', async ({ page }) => {
    await openFlat(page)
    const f = await Fingers.on(page), knob = page.locator('.quick').getByRole('slider').nth(1), [x, y] = await middle(page, '.quick .dial-face', 1)
    await f.down(1, x, y)
    await f.move(1, 0, -40)
    await f.cancel()
    const now = await knob.inputValue()
    // The next finger starts its own turn from there.
    await f.down(2, x, y)
    await f.move(2, 0, -30)
    await f.up(2)
    expect(Number(await knob.inputValue())).toBeGreaterThan(Number(now) + 0.05)
    expect(Number(await knob.inputValue())).toBeLessThan(Number(now) + 0.25)
  })
  test('two fingers on the same button take two steps at most, and nothing goes on after them', async ({ page }) => {
    await openFlat(page)
    await page.touchscreen.tap(...await middle(page, '.quick .dial-face', 1))
    const more = page.getByRole('dialog', { name: /^Adjust/ }).getByRole('button', { name: /^More/ }), b = (await more.boundingBox())!, f = await Fingers.on(page), knob = page.locator('.quick').getByRole('slider').nth(1), was = Number(await knob.inputValue())
    await f.down(1, b.x + 15, b.y + 20)
    await f.down(2, b.x + 40, b.y + 30)
    await f.up(1)
    await f.up(2)
    await page.waitForTimeout(900)
    expect(Number(await knob.inputValue())).toBeLessThan(was + 0.03)
  })
  test('a finger keeps a key down while another turns a knob', async ({ page }) => {
    await openFlat(page)
    const f = await Fingers.on(page), knob = page.locator('.quick').getByRole('slider').nth(1), was = Number(await knob.inputValue()), [x, y] = await middle(page, '.quick .dial-face', 1)
    await f.down(1, ...(await key(page, 52)))
    await expect.poll(() => lit(page)).toEqual([52])
    await f.down(2, x, y)
    await f.move(2, 0, -60)
    expect(await lit(page)).toEqual([52])
    await f.up(2)
    expect(await lit(page)).toEqual([52])
    expect(Number(await knob.inputValue())).toBeGreaterThan(was + 0.1)
    await f.up(1)
    await expect.poll(() => lit(page)).toEqual([])
  })
  test('chords, slides, and fingers that leave the keyboard never leave a key down', async ({ page }) => {
    await openFlat(page)
    const f = await Fingers.on(page)
    for (const [i, n] of [48, 52, 55].entries()) await f.down(i, ...(await key(page, n)))
    await expect.poll(() => lit(page)).toEqual([48, 52, 55])
    await f.up(1)
    await expect.poll(() => lit(page)).toEqual([48, 55])
    await f.up(0); await f.up(2)
    await expect.poll(() => lit(page)).toEqual([])
    // Along the keys, out over the top and back in: silent outside, sounding again inside.
    const [x, y] = await key(page, 48), wide = (await page.locator('.deck .keys [data-note="48"]').boundingBox())!, tall = (await page.locator('.deck .keys').boundingBox())!.height
    await f.down(5, x, y)
    await f.move(5, wide.width * 2, 0)
    await expect.poll(() => lit(page)).toEqual([52])
    await f.move(5, 0, -tall)
    await expect.poll(() => lit(page)).toEqual([])
    await f.move(5, 0, tall)
    await expect.poll(() => lit(page)).toEqual([52])
    await f.move(5, 0, -tall)
    await f.up(5)
    await expect.poll(() => lit(page)).toEqual([])
    await f.down(6, x, y)
    await expect.poll(() => lit(page)).toEqual([48])
    await f.cancel()
    await expect.poll(() => lit(page)).toEqual([])
  })
  test('turning the phone while a key is down leaves no key down and keeps the instrument as it was', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 })
    await openFlat(page)
    const f = await Fingers.on(page), name = await page.locator('.screen-name b').innerText(), knob = page.locator('.quick').getByRole('slider').first(), was = await knob.inputValue()
    await f.down(1, ...(await key(page, 52)))
    await expect.poll(() => lit(page)).toEqual([52])
    await page.setViewportSize({ width: 750, height: 342 })
    await f.up(1)
    await expect.poll(() => lit(page)).toEqual([])
    await expect(page.locator('.screen-name b')).toHaveText(name)
    await expect(knob).toHaveValue(was)
    await page.setViewportSize({ width: 390, height: 664 })
    await expect(page.getByRole('navigation', { name: 'Views' }).getByRole('button', { name: 'Perform' })).toHaveAttribute('aria-current', 'page')
  })
})

/** Where things are, to tell whether any of them moved. */
const places = (page: Page) => page.evaluate(() => ['.screen-top', '.scope', '.quick', '.deck-bar', '.deck .keys'].map((q) => { const r = document.querySelector(q)!.getBoundingClientRect(); return [q, Math.round(r.top), Math.round(r.height)].join(' ') }))
test('turning a knob, comparing and undoing move nothing on the page', async ({ page }) => {
  await openFlat(page)
  const was = await places(page), knob = page.locator('.quick').getByRole('slider').nth(1), value = await knob.inputValue()
  await knob.focus()
  await page.keyboard.press('ArrowUp')
  await expect(page.locator('.screen-name small')).toHaveText('Changed')
  expect(await places(page)).toEqual(was)
  await page.getByRole('button', { name: 'Compare' }).tap()
  await expect(page.locator('.screen-name small')).toHaveText('As it was')
  await page.getByRole('button', { name: 'Back to mine' }).tap()
  await page.getByRole('button', { name: 'Undo changes' }).tap()
  await expect(knob).toHaveValue(value)
  expect(await places(page)).toEqual(was)
})
test('a tap on a knob opens large controls for it: steps, a typed value, the way back', async ({ page }) => {
  await openFlat(page)
  const knob = page.locator('.quick').getByRole('slider').nth(1), was = Number(await knob.inputValue())
  await page.touchscreen.tap(...await middle(page, '.quick .dial-face', 1))
  const box = page.getByRole('dialog', { name: /^Adjust/ })
  await expect(box).toBeVisible()
  await expect(knob).toHaveValue(String(was))
  // It covers neither the knob nor the keys, and stays inside the window.
  const over = await page.evaluate(() => { const [a, ...rest] = ['.adjust', '.deck .keys', '.top'].map((q) => document.querySelector(q)!.getBoundingClientRect()), k = document.querySelectorAll('.quick .dial-face')[1].getBoundingClientRect(); return { on: [...rest, k].map((r) => a.top < r.bottom - 1 && a.bottom > r.top + 1), left: a.left >= 0, right: a.right <= innerWidth } })
  expect(over).toEqual({ on: [false, false, false], left: true, right: true })
  await box.getByRole('button', { name: /^More/ }).tap()
  const more = Number(await knob.inputValue())
  expect(more).toBeGreaterThan(was)
  await box.getByRole('button', { name: /^Less/ }).tap()
  expect(Number(await knob.inputValue())).toBeLessThan(more)
  const field = box.getByRole('textbox')
  await field.tap()
  await field.fill('80')
  await field.press('Enter')
  await expect(field).toHaveValue('80%')
  // Words that mean nothing are refused, and the value stays.
  await field.tap()
  await field.fill('loud')
  await field.press('Enter')
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('.quick .dial-value').nth(1)).toHaveText('80%')
  await box.getByRole('button', { name: /^Back to/ }).tap()
  await expect(page.locator('.quick .dial-value').nth(1)).not.toHaveText('80%')
  await box.getByRole('button', { name: 'Close' }).tap()
  await expect(box).toHaveCount(0)
})
test('a value being typed counts when a button or the page is pressed next', async ({ page }) => {
  await openFlat(page)
  const shown = page.locator('.quick .dial-value').nth(1), box = page.getByRole('dialog', { name: /^Adjust/ }), field = box.getByRole('textbox'), open = async () => page.touchscreen.tap(...await middle(page, '.quick .dial-face', 1))
  await open()
  await field.tap()
  await field.fill('60')
  await box.getByRole('button', { name: /^More/ }).tap()
  await expect(shown).toHaveText('61%')
  await box.getByRole('button', { name: /^More/ }).tap()
  await expect(field).toHaveValue('62%')
  await field.tap()
  // Looking at the field without typing leaves the value to the buttons.
  await box.getByRole('button', { name: /^More/ }).tap()
  await expect(field).toHaveValue('63%')
  await field.tap()
  await field.fill('40')
  await page.locator('.dock').getByRole('button', { name: 'Perform' }).tap()
  await expect(box).toHaveCount(0)
  await expect(shown).toHaveText('40%')
  // Escape leaves things as they were.
  await open()
  await field.tap()
  await field.fill('90')
  await page.keyboard.press('Escape')
  await expect(box).toHaveCount(0)
  await expect(shown).toHaveText('40%')
  // The next knob takes the panel over, and the value typed for this one counts all the same.
  await open()
  await field.tap()
  await field.fill('30')
  await page.touchscreen.tap(...await middle(page, '.quick .dial-face', 2))
  await expect(shown).toHaveText('30%')
  await expect(box).toHaveCount(1)
  await expect(box).not.toHaveAccessibleName(/envelope amount/)
})
test('the details of a sound are one press away, on the display and in the library', async ({ page }) => {
  await openFlat(page)
  await page.locator('.screen').getByRole('button', { name: /^About / }).tap()
  const about = page.getByRole('group', { name: /^About / })
  await expect(about.getByText('Character')).toBeVisible()
  await about.getByRole('button', { name: 'Close' }).tap()
  await expect(about).toBeHidden()
  await page.locator('.screen-name').tap()
  const row = page.locator('.dialog .sounds li').nth(1), info = row.getByRole('button', { name: /^About / })
  await info.tap()
  await expect(info).toHaveAttribute('aria-expanded', 'true')
  await expect(row.getByText('Made with')).toBeVisible()
  await info.tap()
  await expect(row.getByText('Made with')).toHaveCount(0)
})
test('every module of Shape is two taps away and turns, and every section opens where it was left', async ({ page }) => {
  await openFlat(page)
  await view(page, 'Shape')
  const parts = page.locator('.groups .seg button'), chips = page.locator('.chips button'), seen: string[] = []
  for (let i = 0; i < await parts.count(); i++) {
    await parts.nth(i).tap()
    for (let j = 0; j < await chips.count(); j++) {
      await chips.nth(j).tap()
      await expect(page.locator('.mod')).toHaveCount(1)
      seen.push(await page.locator('.mod h3').innerText())
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    }
  }
  expect(new Set(seen).size).toBe(seen.length)
  expect(seen.length).toBeGreaterThan(15)
  await parts.nth(0).tap()
  await chips.nth(1).tap()
  const left = await page.locator('.mod h3').innerText()
  await parts.nth(1).tap()
  await parts.nth(0).tap()
  await expect(page.locator('.mod h3')).toHaveText(left)
})
test('a cable is held, put down, plugged, set and removed next to the diagram', async ({ page }) => {
  await openFlat(page)
  await view(page, 'Patch')
  const line = page.locator('.patch-line'), out = page.locator('.port.out').first(), held = page.locator('.port.held')
  await out.tap()
  await expect(line).toContainText('Holding a cable from')
  await line.getByRole('button', { name: 'Put down' }).tap()
  await expect(held).toHaveCount(0)
  await expect(page.locator('.patch-head')).toContainText('Press an output')
  // Plugged into an input that is lit, it has its amount and its bin below the row, and the row stays as it was.
  const cables = page.locator('.cables li'), n = await cables.count(), tall = (await page.locator('.patch-head').boundingBox())!.height
  await out.tap()
  await page.locator('.port.in.fits:not(.wired)').first().tap()
  await expect(cables).toHaveCount(n + 1)
  await expect(line.getByRole('slider')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Panel', exact: true })).toBeVisible()
  expect((await page.locator('.patch-head').boundingBox())!.height).toBe(tall)
  await line.getByRole('button', { name: /^Remove this cable/ }).tap()
  await expect(cables).toHaveCount(n)
})
test('eight steps a page: all of a pattern is reached without sliding sideways', async ({ page }) => {
  await openFlat(page)
  await view(page, 'Sequence')
  const next = page.getByRole('button', { name: 'Steps after' }), at = page.locator('.pager [role=status]')
  await expect(at).toHaveText('1–8 of 64')
  for (let n = 9; n <= 57; n += 8) { await next.tap(); await expect(at).toHaveText(`${n}–${n + 7} of 64`) }
  await expect(next).toBeDisabled()
  const steps = page.locator('.steps .step'), size = (await steps.first().boundingBox())!
  expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(24)
  // The step pressed on the last page is the one that is written.
  const step = steps.last(), was = await step.getAttribute('aria-pressed')
  await step.tap()
  await expect(step).not.toHaveAttribute('aria-pressed', was ?? '')
  expect(await page.locator('.steps').evaluate((e) => { const p = e.parentElement!; return p.scrollWidth - p.clientWidth })).toBeLessThanOrEqual(1)
})
test('turning the phone keeps the part, its sound, the module and the song that plays', async ({ page }) => {
  await openFlat(page)
  await page.getByRole('button', { name: /^Play “/ }).tap()
  await heard(page)
  await page.locator('.part').nth(1).tap()
  const name = page.locator('.screen-name b'), was = await name.innerText()
  await view(page, 'Shape')
  await page.locator('.groups .seg button').nth(3).tap()
  await page.locator('.chips button').nth(2).tap()
  const module = await page.locator('.mod h3').innerText()
  for (const [width, height] of [[750, 342], [390, 664], [768, 1024], [390, 664]]) {
    await page.setViewportSize({ width, height })
    await expect(page.locator('.mod h3', { hasText: module })).toBeInViewport()
    await expect(page.locator('.go:visible')).toHaveText('Pause')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  }
  await view(page, 'Perform')
  await expect(name).toHaveText(was)
  await heard(page)
  await page.locator('.halt:visible').tap()
})
test('every octave can be reached, and the bar names the keys that show', async ({ page }) => {
  await openFlat(page)
  const up = page.getByRole('button', { name: 'Octave up' }), down = page.getByRole('button', { name: 'Octave down' }), first = () => page.locator('.deck .keys [data-note]').evaluateAll((all) => Math.min(...all.map((e) => Number((e as HTMLElement).dataset.note))))
  for (let i = 0; i < 12; i++) if (await down.isEnabled()) await down.tap()
  expect(await first()).toBe(0)
  await expect(page.locator('.oct')).toContainText('C-1')
  for (let i = 0; i < 12; i++) if (await up.isEnabled()) await up.tap()
  expect(await first()).toBe(120)
  await expect(page.locator('.deck .keys [data-note="127"]')).toHaveCount(1)
})
test('a finger turns a knob of the 3D instrument, and a tap opens its large controls', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test move a finger')
  test.slow()
  await page.goto('./#demo')
  await page.getByRole('button', { name: '3D', exact: true }).tap()
  await expect(page.locator('.cam')).toBeVisible({ timeout: 60000 })
  await page.getByRole('combobox', { name: 'Look at' }).selectOption({ label: 'Filter' })
  const box = (await page.locator('.stage-gl canvas').boundingBox())!, adjust = page.getByRole('dialog', { name: /^Adjust/ })
  // The camera travels as fast as the machine draws. Tapping meanwhile could send it elsewhere, so the picture has to rest first.
  let last = ''
  await expect(async () => {
    const now = (await page.locator('.stage-gl').screenshot()).toString('base64'), same = now === last
    last = now
    expect(same).toBe(true)
  }).toPass({ timeout: 60000, intervals: [700] })
  // The plate of the filter now fills the width and stands in the middle. From there the place of the knob is known in millimetres.
  const plate = moduleById.get('filter')!, knob = mustParam('filter.cutoff'), scale = (box.width * 0.915) / plate.w
  let at: [number, number] | null = null
  for (const [dx, dy] of [[0, 0], [0, -8], [0, 8], [-8, 0], [8, 0]]) {
    const p: [number, number] = [box.x + box.width / 2 + (knob.x - plate.x - plate.w / 2) * scale + dx, box.y + box.height * 0.473 - (knob.y - plate.y - plate.h / 2) * scale + dy]
    await page.touchscreen.tap(...p)
    if (await adjust.waitFor({ timeout: 5000 }).then(() => true, () => false)) { at = p; break }
  }
  expect(at).not.toBeNull()
  const value = adjust.getByRole('slider'), was = Number(await value.inputValue()), f = await Fingers.on(page)
  await f.down(1, ...at!)
  const way = was > 0.5 ? 60 : -60
  await f.move(1, -way, way)
  await expect(page.locator('.reading')).toBeVisible()
  await f.up(1)
  await expect(page.locator('.reading')).toHaveCount(0)
  // The panel stayed open on the same knob, or opens again with a tap.
  if (!(await adjust.isVisible())) await page.touchscreen.tap(...at!)
  expect(Math.abs(Number(await value.inputValue()) - was)).toBeGreaterThan(0.1)
})
test('no field is so small in print that iOS would zoom into it, and nothing on the instrument can be selected', async ({ page }) => {
  await openFlat(page)
  for (const v of ['Perform', 'Shape', 'Patch', 'Sequence']) {
    await view(page, v)
    const r = await page.evaluate(() => ({
      small: [...document.querySelectorAll<HTMLElement>('#root select, #root input:not([type=range], [type=checkbox], [type=radio], [type=file])')].filter((e) => Number.parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.getAttribute('aria-label') ?? e.id),
      text: [...document.querySelectorAll<HTMLElement>('.dial, .dial-label, .dial-value, .keys, .screen, .dock, .top, .mod h3, .node, .step, .ctl label')].filter((e) => { const c = getComputedStyle(e); return (c.webkitUserSelect || c.userSelect) !== 'none' }).map((e) => e.className || e.tagName),
    }))
    expect.soft(r, v).toEqual({ small: [], text: [] })
  }
  // And what the browser really does with it: two quick presses on a word select that word wherever it can be selected.
  await view(page, 'Perform')
  for (const q of ['.quick .dial-label', '.quick .dial', '.screen-foot', '.top .part']) {
    const b = (await page.locator(q).first().boundingBox())!
    await page.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 2)
    expect.soft(await page.evaluate(() => String(getSelection())), q).toBe('')
    await page.keyboard.press('Escape')
  }
})

/** Whether something can be pressed where it stands: on the screen, and with nothing over it. */
const reachable = (l: Locator) => l.evaluate((e) => { const r = e.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && (e === at || e.contains(at)) })
test('on a tablet, a finger moves a panel by its bar and widens another by the line between them', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test send touches the browser scrolls with')
  await page.setViewportSize({ width: 1180, height: 820 })
  await openFlat(page)
  await page.getByRole('button', { name: 'Panels', exact: true }).tap()
  await page.getByLabel('Show a bar on every panel').check()
  await page.keyboard.press('Escape')
  const box = async (id: string) => (await page.locator(`.panel.p-${id}`).boundingBox())!, f = await Fingers.on(page), was = await box('sounds')
  const line = (await page.getByRole('separator', { name: 'Width of Instrument' }).boundingBox())!
  await f.down(1, line.x + 9, line.y + 200)
  await f.move(1, -60, 4)
  await f.up(1)
  expect((await box('sounds')).width).toBeGreaterThan(was.width + 40)
  const bar = (await page.locator('[data-bar="sounds"]').boundingBox())!, stage = await box('stage')
  expect(bar.height).toBe(44)
  await f.down(1, bar.x + 60, bar.y + 20)
  await f.move(1, stage.x + 24 - bar.x - 60, 140, 14)
  await expect(page.locator('.drop')).toBeVisible()
  await f.up(1)
  // It glides to its place.
  await expect.poll(async () => (await box('sounds')).x - (await box('stage')).x).toBeLessThan(0)
})
test('the keys have their right width from the first frame of a view', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 700 })
  await openFlat(page)
  for (const v of ['Shape', 'Patch', 'Shape', 'Perform']) {
    const [first, later] = await page.evaluate((v) => new Promise<number[]>((done) => {
      const width = () => [...document.querySelectorAll('.keys [data-note="50"]')].find((k) => k.checkVisibility())!.getBoundingClientRect().width
      const tab = [...document.querySelectorAll<HTMLElement>('nav button')].find((b) => b.textContent!.trim() === v && b.checkVisibility())!
      tab.click()
      requestAnimationFrame(() => { const w = width(); setTimeout(() => done([w, width()]), 300) })
    }), v)
    expect(first, v).toBeCloseTo(later!, 1)
    expect(first, v).toBeGreaterThan(38)
  }
})
test('a tablet on its side has keys as wide as a finger, in Perform too', async ({ page }) => {
  for (const [width, height] of [[1024, 768], [1024, 690], [1180, 700], [1194, 834], [1366, 1024]]) {
    await page.setViewportSize({ width, height })
    await openFlat(page)
    for (const v of ['Perform', 'Shape', 'Patch']) {
      await view(page, v)
      const key = page.locator('.keys:visible [data-note="50"]')
      await expect(key).toHaveCount(1)
      expect((await key.boundingBox())!.width, v).toBeGreaterThan(38)
      expect((await key.boundingBox())!.y + (await key.boundingBox())!.height, v).toBeLessThanOrEqual(height + 1)
    }
    await view(page, 'Perform')
    expect(await reachable(page.getByRole('button', { name: 'Swap knobs' }))).toBe(true)
    // The instrument keeps some room above them.
    expect((await page.locator('.stage').boundingBox())!.height, `${width} by ${height}`).toBeGreaterThan(100)
  }
})
test('every pad and everything under More can be reached on phones upright and on their side', async ({ page }) => {
  for (const [width, height] of [[390, 664], [320, 568], [750, 342], [844, 390]]) {
    await page.setViewportSize({ width, height })
    await openFlat(page)
    await page.getByRole('button', { name: 'Turn on sound' }).tap()
    await page.getByRole('button', { name: 'Done', exact: true }).tap()
    const more = page.getByRole('button', { name: 'More', exact: true }), pads = page.getByRole('button', { name: 'Pads', exact: true })
    await more.tap()
    const box = page.locator('.deck-help'), top = (await page.locator('#main').boundingBox())!.y
    expect((await box.boundingBox())!.y, `${width}`).toBeGreaterThanOrEqual(top - 1)
    for (const c of [page.getByLabel('Chord', { exact: true }), page.getByRole('slider', { name: 'Mod wheel' })]) {
      await c.evaluate((e) => e.scrollIntoView({ block: 'nearest' }))
      expect(await reachable(c), `${width}`).toBe(true)
    }
    // Record, the metronome and the tempo are on this page at every size: above the keys, or under More on the shortest phone.
    if (width > 320) await page.getByRole('button', { name: 'Less', exact: true }).tap()
    for (const c of [page.getByRole('button', { name: 'Record notes' }), page.getByRole('button', { name: 'Metronome', exact: true }), page.getByLabel('Tempo', { exact: true })]) {
      await c.evaluate((e) => e.scrollIntoView({ block: 'nearest' }))
      expect(await reachable(c), `${width}`).toBe(true)
    }
    if (width === 320) await page.getByRole('button', { name: 'Less', exact: true }).tap()
    // The page remembers pads or keys between visits, so the next size may open with the pads already.
    if (await pads.getAttribute('aria-pressed') === 'false') await pads.tap()
    const all = page.locator('.pads button')
    await expect(all).toHaveCount(16)
    for (const i of [0, 15]) expect(await reachable(all.nth(i)), `${width}, pad ${i}`).toBe(true)
  }
})
test('the octave is changed beside the keys in Shape and in Patch', async ({ page }) => {
  await openFlat(page)
  for (const v of ['Shape', 'Patch']) {
    await view(page, v)
    const first = page.locator('.keys:visible [data-note]').first(), was = Number(await first.getAttribute('data-note'))
    await page.getByRole('button', { name: 'Octave down' }).tap()
    await expect(first).toHaveAttribute('data-note', String(was - 12))
    await page.getByRole('button', { name: 'Octave up' }).tap()
    await expect(first).toHaveAttribute('data-note', String(was))
  }
})
test('a cable in hand can be put down however far the diagram has been scrolled', async ({ page }) => {
  await openFlat(page)
  await view(page, 'Patch')
  await page.locator('.port.out').first().tap()
  await page.evaluate(() => document.getElementById('main')!.scrollTo(0, 600))
  const down = page.getByRole('button', { name: 'Put down' })
  expect(await reachable(down)).toBe(true)
  await down.tap()
  await expect(down).toHaveCount(0)
})
test('a message lies above the keys', async ({ page }) => {
  await openFlat(page)
  await page.getByRole('button', { name: 'Turn on sound' }).tap()
  await page.getByRole('button', { name: 'Save sound' }).tap()
  await page.getByRole('dialog').getByRole('button', { name: 'Save sound' }).tap()
  const note = page.locator('#root > .notices > *').first()
  await expect(note).toBeVisible()
  const n = (await note.boundingBox())!, k = (await page.locator('.keys').boundingBox())!
  expect(n.y + n.height).toBeLessThan(k.y)
})
/** A free place in what the piano roll shows. */
const free = (page: Page) => page.evaluate(() => { const g = document.querySelector('.roll-grid')!.getBoundingClientRect(), w = document.querySelector('.roll')!.getBoundingClientRect(), top = Math.max(w.top, 0) + 30; for (let y = top; y < Math.min(w.bottom - 60, innerHeight - 80); y += 6) for (let x = Math.max(g.left, w.left + 58) + 8; x < w.right - 20; x += 9) { const e = document.elementFromPoint(x, y); if (e?.classList.contains('rr')) return [x, y] as const } return null })
for (const [name, width, height] of [['phone', 390, 664], ['tablet', 768, 1024]] as const) {
  test(`${name}: the piano roll stays where it is when a note is added, and its velocity stands below it`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openFlat(page)
    await view(page, 'Sequence')
    if (name === 'phone') await section(page, 'Roll')
    const roll = page.locator('.roll')
    await roll.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    const was = (await roll.boundingBox())!.y, row = await roll.evaluate((e) => e.scrollTop), at = await free(page)
    expect(at).not.toBeNull()
    await page.touchscreen.tap(...at!)
    await expect(page.locator('.roll .nt.sel')).toHaveCount(1)
    expect(Math.abs((await roll.boundingBox())!.y - was)).toBeLessThan(2)
    // Nor does it jump to its highest notes, as WebKit did when the grid took the focus.
    expect(await roll.evaluate((e) => e.scrollTop)).toBe(row)
    const note = (await page.locator('.roll .nt.sel').boundingBox())!, bar = (await page.locator('.vel .sel').boundingBox())!
    expect(Math.abs(bar.x - note.x)).toBeLessThan(3)
    await roll.evaluate((e) => { e.scrollLeft = 1e4 })
    const grid = (await page.locator('.roll-grid').boundingBox())!, vel = (await page.locator('.vel').boundingBox())!
    expect(Math.abs(grid.width - vel.width)).toBeLessThan(2)
  })
}
test('several notes are selected with a finger', async ({ page }) => {
  await openFlat(page)
  await view(page, 'Sequence')
  await section(page, 'Roll')
  const roll = page.locator('.roll'), chosen = page.locator('.roll .nt.sel'), all = page.locator('.roll .nt'), many = page.getByRole('button', { name: 'Select several' })
  const count = await all.count()
  await many.tap()
  await roll.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  const seen = await page.evaluate(() => { const w = document.querySelector('.roll')!.getBoundingClientRect(); return [...document.querySelectorAll('.roll .nt')].map((e) => e.getBoundingClientRect()).map((r) => [r.left + Math.min(6, r.width / 3), r.top + r.height / 2] as const).filter(([x, y]) => x > w.left + 62 && x < w.right - 6 && y > w.top + 6 && y < w.bottom - 60 && document.elementFromPoint(x, y)?.classList.contains('nt')) })
  expect(seen.length).toBeGreaterThan(1)
  await page.touchscreen.tap(...seen[0])
  await page.touchscreen.tap(...seen[1])
  await expect(chosen).toHaveCount(2)
  // A press beside the notes neither writes one nor loses what is selected; a second press on one takes it out.
  await page.touchscreen.tap(...(await free(page))!)
  await expect(chosen).toHaveCount(2)
  await expect(all).toHaveCount(count)
  await page.touchscreen.tap(...seen[1])
  await expect(chosen).toHaveCount(1)
})
test('menus in Shape say what is chosen', async ({ page }) => {
  await openFlat(page)
  await view(page, 'Shape')
  await page.locator('.groups .seg button').first().tap()
  await page.locator('.chips button').nth(1).tap()
  expect((await page.getByLabel('Wavetable', { exact: true }).boundingBox())!.width).toBeGreaterThanOrEqual(90)
})
test('a phone shows every module of Shape whole, with large knobs, and names the chosen one', async ({ page }) => {
  // What Safari leaves of an iPhone 13, and the whole of its screen.
  for (const [height, face] of [[664, 64], [844, 72]]) {
    await page.setViewportSize({ width: 390, height })
    await openFlat(page)
    await turnOn(page)
    await expect(page.locator('.gate')).toHaveCount(0, { timeout: 15000 })
    await view(page, 'Shape')
    const parts = page.locator('.groups .seg button'), chips = page.locator('.chips button'), long: string[] = []
    for (let i = 0; i < await parts.count(); i++) {
      await parts.nth(i).tap()
      for (let j = 0; j < await chips.count(); j++) {
        await chips.nth(j).tap()
        const m = await page.evaluate(() => { const el = document.querySelector('#main')!; return { name: document.querySelector('.mod h3')!.textContent!, over: el.scrollHeight - el.clientHeight, faces: [...document.querySelectorAll('.mod .dial-face')].map((e) => { const r = e.getBoundingClientRect(); return Math.round(Math.max(r.width, r.height)) }) } })
        if (m.over > 12) long.push(m.name)
        expect(Math.min(...m.faces), m.name).toBeGreaterThanOrEqual(face)
        await expect(page.locator('.chips [aria-current]')).toHaveCount(1)
      }
    }
    expect(long).toEqual([])
  }
})
test('with a changed sound every control of the display can still be pressed', async ({ page }) => {
  for (const size of [{ width: 390, height: 844 }, { width: 320, height: 640 }, { width: 844, height: 390 }, { width: 768, height: 1024 }]) {
    await page.setViewportSize(size)
    await openFlat(page)
    await page.locator('.quick').getByRole('slider').first().press('ArrowUp')
    await expect(page.getByRole('button', { name: 'Undo changes' })).toBeVisible()
    const covered = await page.locator('.screen').evaluate((s) => [...s.querySelectorAll('button, select')].filter((e) => e.checkVisibility()).filter((e) => {
      const r = e.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      return !e.contains(at)
    }).map((e) => e.getAttribute('aria-label') ?? e.textContent))
    expect(covered, `${size.width} by ${size.height}`).toEqual([])
  }
})
test('on a phone the notes, the diagram and the sounds begin high on the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await openFlat(page)
  await turnOn(page)
  await expect(page.locator('.gate')).toHaveCount(0, { timeout: 15000 })
  const top = (q: string) => page.locator(q).first().evaluate((e) => e.getBoundingClientRect().top)
  await view(page, 'Sequence')
  expect(await top('.steps-row')).toBeLessThan(330)
  // What was above the notes is below them, and still works.
  const rest = page.getByRole('group', { name: 'Pattern settings' })
  await rest.getByLabel('Steps').selectOption('8')
  await expect(page.locator('.pager')).toHaveCount(0)
  await rest.getByRole('button', { name: 'Clear' }).tap()
  await expect(page.locator('.steps [data-on="1"], .steps [data-on="2"]')).toHaveCount(0)
  await view(page, 'Patch')
  expect(await top('.diagram-wrap')).toBeLessThan(160)
  // Neither a cable in hand nor a chosen one moves the diagram under the finger.
  const at = await top('.diagram-wrap')
  await page.locator('.port.out').first().tap()
  await expect(page.locator('.patch-line')).toContainText('Holding a cable')
  expect(await top('.diagram-wrap')).toBe(at)
  await page.locator('.patch-line').getByRole('button', { name: 'Put down' }).tap()
  await expect(page.getByRole('button', { name: 'Panel', exact: true })).toBeVisible()
  await view(page, 'Perform')
  await page.locator('.screen-name').tap()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect.poll(() => top('.dialog .sounds li')).toBeLessThan(480)
})
test('on a tablet, a finger moves a fader of Shape up and down, and turns a knob in a circle where that is chosen', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test move a finger')
  await page.setViewportSize({ width: 1180, height: 820 })
  await page.goto('./#demo')
  await view(page, 'Shape')
  const f = await Fingers.on(page), middle = async (l: import('@playwright/test').Locator) => { await l.scrollIntoViewIfNeeded(); const b = (await l.boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2, b.width] as const }
  const fader = page.locator('.shape .dial[data-param="env1.attack"]'), level = fader.getByRole('slider'), was = Number(await level.inputValue()), [x, y] = await middle(fader.locator('.dial-face'))
  await f.down(1, x, y)
  await f.move(1, 0, was > 0.5 ? 50 : -50)
  await f.up(1)
  expect(Math.abs(Number(await level.inputValue()) - was)).toBeGreaterThan(0.15)
  await page.evaluate(() => scrollTo(0, 0))
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('combobox', { name: 'Knobs turn with a hand moving' }).selectOption('round')
  await page.keyboard.press('Escape')
  const knob = page.locator('.shape .dial[data-param="filter.cutoff"]'), cut = knob.getByRole('slider'), before = Number(await cut.inputValue()), [cx, cy, w] = await middle(knob.locator('.dial-face'))
  // From its right edge straight down, or up: the page would scroll if it still had that way.
  await f.down(1, cx + w * 0.4, cy)
  await f.move(1, 0, before > 0.5 ? -w * 0.5 : w * 0.5)
  await f.up(1)
  expect(Math.abs(Number(await cut.inputValue()) - before)).toBeGreaterThan(0.05)
})
test('the large controls of a knob can be read in every finish', async ({ page }) => {
  await page.goto('./#demo')
  await page.locator('.quick .dial-face').first().tap()
  await expect(page.getByRole('dialog', { name: /^Adjust/ })).toBeVisible()
  await page.waitForTimeout(400)
  for (const skin of ['signal', 'ivory', 'graphite', 'olive', 'cobalt']) {
    await page.evaluate((id) => { document.documentElement.dataset.skin = id }, skin)
    // Colours slide to their new value; they are read when they have arrived.
    await settled(page)
    const found = await new AxeBuilder({ page }).include('.adjust').withRules(['color-contrast']).analyze()
    expect(found.violations.flatMap((v) => v.nodes.map((n) => `${skin} ${n.target.join(' ')}: ${n.any[0]?.message}`))).toEqual([])
  }
})
