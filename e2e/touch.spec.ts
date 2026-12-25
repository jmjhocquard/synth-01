import { expect, heard, look, openFlat, scrolled, test, view } from './app.ts'

test('a phone can play notes, start the song and reach every view', async ({ page }) => {
  await openFlat(page)
  for (const v of ['Shape', 'Patch', 'Sequence', 'Perform']) {
    await page.getByRole('navigation', { name: 'Views' }).getByRole('button', { name: v, exact: true }).tap()
    await expect(page.getByRole('navigation', { name: 'Views' }).getByRole('button', { name: v, exact: true })).toHaveAttribute('aria-current', 'page')
  }
  await page.getByRole('button', { name: 'Play', exact: true }).tap()
  await heard(page)
  await page.getByRole('button', { name: 'Stop', exact: true }).tap()
  await view(page, 'Sequence')
  const step = page.locator('.step:not([disabled])').first(), was = await step.getAttribute('data-on')
  await step.tap()
  await expect(step).not.toHaveAttribute('data-on', was!)
})
test('targets are big enough for a finger', async ({ page }) => {
  await openFlat(page)
  const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.top button, .dock button, .main button, .main select')]
    .map((e) => [e.getBoundingClientRect(), (e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 24)] as const)
    .filter(([r]) => r.width && (r.width < 24 || r.height < 24)).map(([r, n]) => `${n} ${Math.round(r.width)}x${Math.round(r.height)}`))
  expect(small).toEqual([])
})
test('the 3D instrument loads on a phone and its keys answer a finger', async ({ page }) => {
  await page.goto('./')
  await look(page)
  await expect(page.locator('.cam')).toBeVisible({ timeout: 60000 })
  await page.evaluate(() => {
    const seen = new Set<string>()
    Object.assign(window, { seen })
    new MutationObserver(() => { for (const e of document.querySelectorAll<HTMLElement>('.keys .on')) seen.add(e.dataset.note!) }).observe(document.querySelector('.keys')!, { subtree: true, attributes: true })
  })
  const box = (await page.locator('.stage-gl canvas').boundingBox())!
  for (let x = 0.2; x < 0.6; x += 0.05) for (const y of [0.68, 0.74]) { await page.touchscreen.tap(box.x + box.width * x, box.y + box.height * y); await page.waitForTimeout(60) }
  expect(await page.evaluate(() => (window as unknown as { seen: Set<string> }).seen.size)).toBeGreaterThan(2)
})
test('the bottom bar plays the song from anywhere on the page', async ({ page }) => {
  await openFlat(page)
  await view(page, 'Sequence')
  await page.evaluate(() => document.querySelector('#main')!.scrollTo(0, 1e6))
  await page.getByRole('button', { name: 'Play', exact: true }).tap()
  await heard(page)
  await page.getByRole('button', { name: 'Stop', exact: true }).tap()
  await view(page, 'Patch')
  await expect.poll(() => scrolled(page)).toBe(0)
})
for (const w of [320, 390]) {
  test(`${w} px wide: nothing sticks out and buttons are finger-sized`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 700 })
    await openFlat(page)
    for (const v of ['Perform', 'Shape', 'Patch', 'Sequence']) {
      await view(page, v)
      const r = await page.evaluate(() => ({
        wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        low: [...document.querySelectorAll<HTMLElement>('button, select')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && !e.closest('.learn, .keys, .pads, .diagram') && !e.matches('.learn, .step, .steps-name, .dial-value') && b.height < 43.5 }).map((e) => `${(e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 24)} ${Math.round(e.getBoundingClientRect().height)}`),
      }))
      expect.soft(r, v).toEqual({ wide: 0, low: [] })
    }
  })
}
test('a phone held sideways shows the display, the four knobs and the keys together', async ({ page }) => {
  await page.setViewportSize({ width: 750, height: 342 })
  await openFlat(page)
  await page.getByRole('button', { name: 'Turn on sound' }).tap()
  await page.getByRole('button', { name: 'I hear it' }).tap()
  const at = await page.evaluate(() => ['.screen', '.quick', '.keys'].map((q) => { const r = document.querySelector(q)!.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), Math.round(r.height)] }))
  for (const [top, bottom] of at) { expect(top).toBeGreaterThanOrEqual(0); expect(bottom).toBeLessThanOrEqual(342) }
  expect(at[2][2]).toBeGreaterThan(90)
})
test('Perform fits a phone without scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await openFlat(page)
  await page.getByRole('button', { name: 'Turn on sound' }).tap()
  await page.getByRole('button', { name: 'I hear it' }).tap()
  expect(await page.evaluate(() => { const m = document.querySelector('#main')!; return m.scrollHeight - m.clientHeight })).toBeLessThanOrEqual(1)
  const over = await page.evaluate(() => {
    const all = ['.screen', '.quick', '.main > .transport', '.deck-bar', '.deck .keys'].map((q) => [q, document.querySelector(q)!.getBoundingClientRect()] as const).sort((a, b) => a[1].top - b[1].top)
    return all.flatMap(([q, r], i) => (i && r.top < all[i - 1][1].bottom - 1 ? [`${q} covers ${all[i - 1][0]}`] : []))
  })
  expect(over).toEqual([])
})
test('the first tap on a key starts the sound, however short', async ({ page }) => {
  await openFlat(page)
  const keys = page.getByRole('group', { name: 'Keyboard' })
  await keys.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  const box = (await keys.boundingBox())!
  await page.touchscreen.tap(box.x + 40, box.y + box.height * 0.8)
  await heard(page)
})
test('a finger scrolls the page over the piano roll, and a tap adds a note', async ({ page, browserName }) => {
  await openFlat(page)
  await view(page, 'Sequence')
  const roll = page.getByRole('application'), notes = roll.locator('.nt'), n = await notes.count()
  await roll.scrollIntoViewIfNeeded()
  const box = (await page.locator('.roll-grid').boundingBox())!
  const free = await page.evaluate(([x, y]) => { for (let dy = 0; dy < 160; dy += 6) for (let dx = 0; dx < 160; dx += 9) { const e = document.elementFromPoint(x + dx, y + dy); if (e?.classList.contains('rr')) return [x + dx, y + dy] } return null }, [Math.max(box.x, 0) + 60, Math.max(box.y, 120) + 20])
  expect(free).not.toBeNull()
  await page.touchscreen.tap(free![0], free![1])
  await expect(notes).toHaveCount(n + 1)
  test.skip(browserName !== 'chromium', 'only Chromium lets a test send touches the browser scrolls with')
  const cdp = await page.context().newCDPSession(page), at = await scrolled(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: free![0], y: 400 }] })
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: free![0], y: 400 - i * 25 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(400)
  const inner = await page.locator('.roll').evaluate((e) => e.scrollTop)
  expect(Math.abs(await scrolled(page) - at) + inner).toBeGreaterThan(0)
  await expect(notes).toHaveCount(n + 1)
})
test('automation: a finger draws in the lane, and swiping the step numbers reaches the last step', async ({ page, browserName }) => {
  await openFlat(page)
  await view(page, 'Sequence')
  const lane = page.locator('.lane'), ruler = page.locator('.lane-wrap .ruler')
  await lane.scrollIntoViewIfNeeded()
  await lane.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  const box = (await lane.boundingBox())!, step = lane.getByRole('slider').nth(2), was = await step.getAttribute('aria-valuenow')
  await page.touchscreen.tap(box.x + (box.width / await lane.getByRole('slider').count()) * 2.5, box.y + 12)
  await expect(step).not.toHaveAttribute('aria-valuenow', was!)
  expect((await ruler.boundingBox())!.height).toBeGreaterThanOrEqual(32)
  test.skip(browserName !== 'chromium', 'only Chromium lets a test send touches the browser scrolls with')
  const cdp = await page.context().newCDPSession(page), r = (await ruler.boundingBox())!, y = r.y + r.height / 2
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 340, y }] })
  for (let i = 1; i <= 10; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 340 - i * 30, y }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect.poll(() => page.locator('.lane-wrap').evaluate((e) => e.scrollLeft)).toBeGreaterThan(100)
})
test('scrolling over knobs, sliders and the automation lane changes no sound', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test send touches the browser scrolls with')
  await openFlat(page)
  const cdp = await page.context().newCDPSession(page)
  const swipe = async (x: number, y: number, dx: number, dy: number) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 8, y: y + (dy * i) / 8 }] }); await page.waitForTimeout(16) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(150)
  }
  await view(page, 'Shape')
  const name = 'Resonance', knob = page.getByRole('slider', { name, exact: true }), face = page.locator('.dial-face', { has: knob }), undo = page.getByRole('button', { name: 'Undo' })
  await face.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  const was = await knob.inputValue(), b = (await face.boundingBox())!, top = await scrolled(page)
  await swipe(b.x + b.width / 2, b.y + b.height / 2, 0, -140)
  expect(await scrolled(page)).toBeGreaterThan(top)
  await expect(knob).toHaveValue(was)
  await expect(undo).toBeDisabled()
  // Sideways it turns.
  await face.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  const c = (await face.boundingBox())!
  await swipe(c.x + c.width / 2, c.y + c.height / 2, 90, 0)
  expect(Number(await knob.inputValue())).toBeGreaterThan(Number(was) + 0.2)
  await view(page, 'Sequence')
  const lane = page.locator('.lane')
  await lane.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  const l = (await lane.boundingBox())!, values = () => lane.getByRole('slider').evaluateAll((all) => all.map((e) => e.getAttribute('aria-valuenow')).join())
  const drawn = await values(), y = await scrolled(page)
  await swipe(200, l.y + 100, 0, -90)
  expect(await scrolled(page)).toBeGreaterThan(y)
  expect(await values()).toBe(drawn)
  // On the display's own page nothing scrolls, and a knob turns upwards too.
  await view(page, 'Perform')
  const quick = page.locator('.quick .dial-face').first(), q = (await quick.boundingBox())!, first = page.locator('.quick').getByRole('slider').first()
  const before = Number(await first.inputValue())
  await swipe(q.x + q.width / 2, q.y + q.height / 2, 0, 60)
  expect(Number(await first.inputValue())).toBeLessThan(before)
})
test('the keys on the screen follow the octave', async ({ page }) => {
  await openFlat(page)
  const first = page.getByRole('group', { name: 'Keyboard' }).getByRole('button').first()
  await expect(first).toHaveAccessibleName('C3')
  await page.getByRole('button', { name: 'Octave up' }).tap()
  await expect(first).toHaveAccessibleName('C4')
})
