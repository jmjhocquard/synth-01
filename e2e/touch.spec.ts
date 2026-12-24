import { expect, heard, openFlat, test, view } from './app.ts'

test('a phone can play notes, start the song and reach every view', async ({ page }) => {
  await openFlat(page)
  for (const v of ['Patch Lab', 'Studio', 'Inside', 'Instrument']) {
    await page.getByRole('navigation', { name: 'Views' }).getByRole('button', { name: v, exact: true }).tap()
    await expect(page.getByRole('navigation', { name: 'Views' }).getByRole('button', { name: v, exact: true })).toHaveAttribute('aria-current', 'page')
  }
  await page.getByRole('button', { name: 'Play', exact: true }).tap()
  await heard(page)
  await page.getByRole('button', { name: 'Stop', exact: true }).tap()
  await view(page, 'Studio')
  const step = page.locator('.step:not([disabled])').first(), was = await step.getAttribute('data-on')
  await step.tap()
  await expect(step).not.toHaveAttribute('data-on', was!)
})
test('targets are big enough for a finger', async ({ page }) => {
  await openFlat(page)
  const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.top button, .modes button, .playbar button, .playbar select, .side button, .side select')]
    .map((e) => [e.getBoundingClientRect(), (e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 24)] as const)
    .filter(([r]) => r.width && (r.width < 24 || r.height < 24)).map(([r, n]) => `${n} ${Math.round(r.width)}x${Math.round(r.height)}`))
  expect(small).toEqual([])
})
test('the 3D instrument loads on a phone and its keys answer a finger', async ({ page }) => {
  await page.goto('./')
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
  await view(page, 'Studio')
  await page.evaluate(() => scrollTo(0, 1e6))
  await page.getByRole('button', { name: 'Play the song' }).tap()
  await heard(page)
  await page.getByRole('button', { name: 'Stop the song' }).tap()
  await view(page, 'Patch Lab')
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
})
for (const w of [320, 390]) {
  test(`${w} px wide: nothing sticks out and buttons are finger-sized`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 700 })
    await openFlat(page)
    for (const v of ['Instrument', 'Patch Lab', 'Studio', 'Inside']) {
      await view(page, v)
      const r = await page.evaluate(() => ({
        wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        low: [...document.querySelectorAll<HTMLElement>('button, select')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && !e.closest('.learn, .keys') && !e.matches('.learn, .step, .steps-name') && b.height < 43.5 }).map((e) => `${(e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 24)} ${Math.round(e.getBoundingClientRect().height)}`),
      }))
      expect.soft(r, v).toEqual({ wide: 0, low: [] })
    }
  })
}
test('on a phone held sideways a finger scrolls past the 3D view but still turns its controls', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await page.goto('./')
  await expect(page.locator('.cam')).toBeVisible({ timeout: 60000 })
  const canvas = page.locator('.stage-gl canvas')
  await expect(canvas).toHaveCSS('touch-action', 'pan-y')
  test.skip(browserName !== 'chromium', 'only Chromium lets a test send touches the browser scrolls with')
  const box = (await canvas.boundingBox())!, cdp = await page.context().newCDPSession(page)
  const swipe = async (x: number, y: number) => {
    await page.evaluate(() => scrollTo(0, 0))
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 18 }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(400)
    return page.evaluate(() => scrollY)
  }
  expect(await swipe(box.x + 6, box.y + 110)).toBeGreaterThan(60)
  expect(await swipe(box.x + box.width / 2, box.y + 126)).toBe(0)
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
  await view(page, 'Studio')
  const roll = page.getByRole('application'), notes = roll.locator('.nt'), n = await notes.count()
  await roll.scrollIntoViewIfNeeded()
  const box = (await page.locator('.roll-grid').boundingBox())!
  const free = await page.evaluate(([x, y]) => { for (let dy = 0; dy < 160; dy += 6) for (let dx = 0; dx < 160; dx += 9) { const e = document.elementFromPoint(x + dx, y + dy); if (e?.classList.contains('rr')) return [x + dx, y + dy] } return null }, [Math.max(box.x, 0) + 60, Math.max(box.y, 120) + 20])
  expect(free).not.toBeNull()
  await page.touchscreen.tap(free![0], free![1])
  await expect(notes).toHaveCount(n + 1)
  test.skip(browserName !== 'chromium', 'only Chromium lets a test send touches the browser scrolls with')
  const cdp = await page.context().newCDPSession(page), at = await page.evaluate(() => scrollY)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: free![0], y: 400 }] })
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: free![0], y: 400 - i * 25 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(400)
  const moved = await page.evaluate(() => [scrollY, ...[...document.querySelectorAll('*')].filter((e) => e.contains(document.querySelector('.roll-grid')) && e.scrollTop > 0).map((e) => e.scrollTop)])
  expect(Math.max(...moved.map((v) => Math.abs(v - at)))).toBeGreaterThan(0)
  await expect(notes).toHaveCount(n + 1)
})
test('automation: a finger draws in the lane, and swiping the step numbers reaches the last step', async ({ page, browserName }) => {
  await openFlat(page)
  await view(page, 'Studio')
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
test('scrolling the page over sliders and the automation lane changes no sound', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test send touches the browser scrolls with')
  await openFlat(page)
  const cdp = await page.context().newCDPSession(page)
  const swipe = async (x: number, y: number, dx: number, dy: number) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 8, y: y + (dy * i) / 8 }] }); await page.waitForTimeout(16) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(150)
  }
  const cutoff = page.getByRole('slider', { name: 'Cutoff', exact: true })
  await cutoff.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  const was = await cutoff.inputValue(), undo = page.getByRole('button', { name: 'Undo' }), b = (await cutoff.boundingBox())!, top = await page.evaluate(() => scrollY)
  await swipe(b.x + b.width * 0.2, b.y + b.height / 2, 0, -160)
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(top)
  await expect(cutoff).toHaveValue(was)
  await expect(undo).toBeDisabled()
  // Sideways it still turns, and so does a tap.
  await cutoff.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  const c = (await cutoff.boundingBox())!
  await swipe(c.x + c.width * 0.8, c.y + c.height / 2, -c.width * 0.5, 0)
  expect(Number(await cutoff.inputValue())).toBeLessThan(0.5)
  await page.touchscreen.tap(c.x + c.width * 0.9, c.y + c.height / 2)
  expect(Number(await cutoff.inputValue())).toBeGreaterThan(0.8)
  await view(page, 'Studio')
  const lane = page.locator('.lane')
  await lane.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  const l = (await lane.boundingBox())!, values = () => lane.getByRole('slider').evaluateAll((all) => all.map((e) => e.getAttribute('aria-valuenow')).join())
  const drawn = await values(), y = await page.evaluate(() => scrollY)
  await swipe(200, l.y + 100, 0, -90)
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(y)
  expect(await values()).toBe(drawn)
})
test('the keys on the screen follow the octave', async ({ page }) => {
  await openFlat(page)
  const first = page.getByRole('group', { name: 'Keyboard' }).getByRole('button').first()
  await expect(first).toHaveAccessibleName('C3')
  await page.getByRole('button', { name: 'Octave up' }).tap()
  await expect(first).toHaveAccessibleName('C4')
})
