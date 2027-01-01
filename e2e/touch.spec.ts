import { cap, edge, expect, heard, lead, look, menu, notes, openFlat, ready3d, scrolled, station, test, turnOn, type Place, view } from './app.ts'

test('a phone can play notes, start the song and reach every place', async ({ page }) => {
  await openFlat(page)
  await turnOn(page)
  for (const v of ['Notes', 'Source', 'Tone', 'Motion', 'Effects', 'Mix', 'Song', 'Play'] as const) {
    await station(page, v).tap()
    await expect(station(page, v)).toHaveAttribute('aria-current', 'page')
  }
  await view(page, 'Cables')
  // On an upright phone the way to the cables stands beside the sound.
  await expect(page.getByRole('button', { name: 'Cables', exact: true }).filter({ visible: true })).toHaveAttribute('aria-current', 'page')
  await cap(page, 'Play').tap()
  await heard(page)
  await cap(page, 'Stop').tap()
  await notes(page, 'Rows')
  const step = page.locator('.step:not([disabled])').first(), was = await step.getAttribute('data-on')
  await step.tap()
  await expect(step).not.toHaveAttribute('data-on', was!)
})
test('targets are big enough for a finger', async ({ page }) => {
  await openFlat(page)
  const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.case button, .case select')]
    .map((e) => [e.getBoundingClientRect(), (e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 24)] as const)
    .filter(([r]) => r.width && (r.width < 24 || r.height < 24)).map(([r, n]) => `${n} ${Math.round(r.width)}x${Math.round(r.height)}`))
  expect(small).toEqual([])
})
test('the 3D instrument loads on a phone and its keys answer a finger', async ({ page }) => {
  await page.goto('./#demo')
  await look(page)
  await ready3d(page)
  await page.evaluate(() => {
    const seen = new Set<string>()
    Object.assign(window, { seen })
    new MutationObserver(() => { for (const e of document.querySelectorAll<HTMLElement>('.keys .on')) seen.add(e.dataset.note!) }).observe(document.querySelector('.keys')!, { subtree: true, attributes: true })
  })
  const box = (await page.locator('.stage-gl canvas').boundingBox())!
  // Slower than a double tap, which would send the camera to a module.
  for (let y = 0.57; y < 0.66; y += 0.03) for (let x = 0.26; x < 0.5; x += 0.06) { await page.touchscreen.tap(box.x + box.width * x, box.y + box.height * y); await page.waitForTimeout(400) }
  expect(await page.evaluate(() => (window as unknown as { seen: Set<string> }).seen.size)).toBeGreaterThan(2)
})
test('the front edge plays the song from anywhere on the page', async ({ page }) => {
  await openFlat(page)
  await turnOn(page)
  await notes(page, 'Rows')
  await page.evaluate(() => document.querySelector('#main')!.scrollTo(0, 1e6))
  await cap(page, 'Play').tap()
  await heard(page)
  await cap(page, 'Stop').tap()
  await view(page, 'Cables')
  await expect.poll(() => scrolled(page)).toBe(0)
})
for (const w of [320, 390]) {
  test(`${w} px wide: nothing sticks out and buttons are finger-sized`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 700 })
    await openFlat(page)
    for (const v of ['Play', 'Roll', 'Rows', 'Automation', 'Source', 'Tone', 'Motion', 'Effects', 'Mix', 'Song', 'Cables'] as const) {
      if (v === 'Roll' || v === 'Rows' || v === 'Automation') await notes(page, v)
      else await view(page, v satisfies Place)
      const r = await page.evaluate(() => ({
        wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        low: [...document.querySelectorAll<HTMLElement>('button, select')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && !e.closest('.learn, .keys, .pads, .diagram') && !e.matches('.learn, .step, .steps-name, .dial-value') && b.height < 43.5 }).map((e) => `${(e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 24)} ${Math.round(e.getBoundingClientRect().height)}`),
      }))
      expect.soft(r, v).toEqual({ wide: 0, low: [] })
    }
  })
}
test('Cables on a phone explain themselves before the diagram', async ({ page }) => {
  await openFlat(page)
  await view(page, 'Cables')
  const at = await page.evaluate(() => ['.patch-head', '.diagram-wrap', '.side'].map((q) => document.querySelector(q)!.getBoundingClientRect().top))
  expect(at).toEqual([...at].sort((a, b) => a - b))
})
test('a phone held sideways shows the display, the four knobs and the keys together', async ({ page }) => {
  await page.setViewportSize({ width: 750, height: 342 })
  await openFlat(page)
  await page.getByRole('button', { name: 'Turn on sound' }).tap()
  await page.getByRole('button', { name: 'Done' }).tap()
  const at = await page.evaluate(() => ['.who', '.heard', '.quick', '.keys'].map((q) => { const r = document.querySelector(q)!.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), Math.round(r.height)] }))
  for (const [top, bottom] of at) { expect(top).toBeGreaterThanOrEqual(0); expect(bottom).toBeLessThanOrEqual(342) }
  expect(at[3][2]).toBeGreaterThan(90)
})
test('Play fits a phone without scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await openFlat(page)
  await page.getByRole('button', { name: 'Turn on sound' }).tap()
  await page.getByRole('button', { name: 'Done' }).tap()
  expect(await page.evaluate(() => { const m = document.querySelector('#main')!; return m.scrollHeight - m.clientHeight })).toBeLessThanOrEqual(1)
  const over = await page.evaluate(() => {
    const all = ['.who', '.heard', '.quick', '.machine', '.lip', '.edge .keys'].map((q) => [q, document.querySelector(q)!.getBoundingClientRect()] as const).sort((a, b) => a[1].top - b[1].top)
    return all.flatMap(([q, r], i) => (i && r.top < all[i - 1][1].bottom - 1 ? [`${q} covers ${all[i - 1][0]}`] : []))
  })
  expect(over).toEqual([])
})
test('the first visit shows whole keys below the button that turns on the sound', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await openFlat(page)
  await expect(page.getByRole('button', { name: 'Turn on sound' })).toBeVisible()
  // Whatever stands below the keys, or else the edge of the screen, is where they have to end.
  const [top, bottom, end] = await page.evaluate(() => { const k = document.querySelector('.edge .keys')!.getBoundingClientRect(), under = [...document.querySelectorAll('.stations, .machine, .lip, .voices, .who')].map((e) => e.getBoundingClientRect().top).filter((y) => y > k.top); return [k.top, k.bottom, Math.min(innerHeight, ...under)] })
  expect(bottom - top).toBeGreaterThan(120)
  expect(bottom).toBeLessThanOrEqual(end + 1)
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
  await notes(page, 'Roll')
  const roll = page.getByRole('application'), there = roll.locator('.nt'), n = await there.count()
  await roll.scrollIntoViewIfNeeded()
  // The grid is taller than the window it scrolls in, so look for a free place in what that window shows.
  const box = (await page.locator('.roll-grid').boundingBox())!, shown = (await page.locator('.roll').boundingBox())!
  const free = await page.evaluate(([x, y]) => { for (let dy = 0; dy < 160; dy += 6) for (let dx = 0; dx < 160; dx += 9) { const e = document.elementFromPoint(x + dx, y + dy); if (e?.classList.contains('rr')) return [x + dx, y + dy] } return null }, [Math.max(box.x, 0) + 60, Math.max(box.y, shown.y, 120) + 20])
  expect(free).not.toBeNull()
  await page.touchscreen.tap(free![0], free![1])
  await expect(there).toHaveCount(n + 1)
  test.skip(browserName !== 'chromium', 'only Chromium lets a test send touches the browser scrolls with')
  const cdp = await page.context().newCDPSession(page), at = await scrolled(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: free![0], y: 400 }] })
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: free![0], y: 400 - i * 25 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(400)
  const inner = await page.locator('.roll').evaluate((e) => e.scrollTop)
  expect(Math.abs(await scrolled(page) - at) + inner).toBeGreaterThan(0)
  await expect(there).toHaveCount(n + 1)
})
test('automation: a finger draws in the lane, and the pages lead to the last step', async ({ page }) => {
  await openFlat(page)
  await notes(page, 'Automation')
  const lane = page.locator('.lane'), steps = lane.getByRole('slider'), pages = page.getByRole('group', { name: 'Steps shown' }).getByRole('button')
  /** Taps the upper end of a step on the open page, and sees it take the value. */
  const draw = async (i: number) => {
    await lane.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    const box = (await lane.boundingBox())!, step = steps.nth(i), was = await step.getAttribute('aria-valuenow')
    await page.touchscreen.tap(box.x + (box.width / await steps.count()) * (i + 0.5), box.y + 12)
    await expect(step).not.toHaveAttribute('aria-valuenow', was!)
  }
  await draw(2)
  expect((await pages.first().boundingBox())!.height).toBeGreaterThanOrEqual(43.5)
  await pages.last().tap()
  await expect(steps.last()).toHaveAttribute('aria-label', /step 64$/)
  await draw(15)
})
test('scrolling over knobs, sliders and the automation lane changes no sound', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test send touches the browser scrolls with')
  // Short enough that a module is taller than its window.
  await page.setViewportSize({ width: 412, height: 520 })
  await openFlat(page)
  const cdp = await page.context().newCDPSession(page)
  const swipe = async (x: number, y: number, dx: number, dy: number) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 8, y: y + (dy * i) / 8 }] }); await page.waitForTimeout(16) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(150)
  }
  await lead(page, 'Filter')
  const name = 'Resonance', knob = page.getByRole('slider', { name, exact: true }), face = page.locator('.dial-face', { has: knob }), undo = page.getByRole('button', { name: 'Undo', exact: true })
  // A knob turns with a finger moving sideways (touch-hands.spec.ts); its name and value are for scrolling too.
  await face.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  const was = await knob.inputValue(), top = await scrolled(page), b = (await page.locator('.dial', { has: knob }).locator('.dial-label').boundingBox())!
  await swipe(b.x + b.width / 2, b.y + b.height / 2, 0, top > 0 ? 140 : -140)
  expect(await scrolled(page)).not.toBe(top)
  await expect(knob).toHaveValue(was)
  await expect(undo).toBeDisabled()
  // The curve is dragged like a knob, from where its point stood: a finger moving straight up leaves the cutoff alone.
  const pad = page.locator('.pad'), cut = page.getByRole('slider', { name: 'Cutoff', exact: true })
  await pad.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  const cutoff = Number(await cut.inputValue()), o = (await pad.boundingBox())!
  await swipe(o.x + 60, o.y + o.height - 12, 0, -40)
  expect(Number(await cut.inputValue())).toBeCloseTo(cutoff, 2)
  expect(Number(await knob.inputValue())).toBeGreaterThan(Number(was) + 0.1)
  await undo.click()
  await expect(knob).toHaveValue(was)
  await expect(undo).toBeDisabled()
  // Sideways it turns.
  await face.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  const c = (await face.boundingBox())!
  await swipe(c.x + c.width / 2, c.y + c.height / 2, 90, 0)
  expect(Number(await knob.inputValue())).toBeGreaterThan(Number(was) + 0.2)
  await notes(page, 'Automation')
  const lane = page.locator('.lane')
  await lane.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  const l = (await lane.boundingBox())!, values = () => lane.getByRole('slider').evaluateAll((all) => all.map((e) => e.getAttribute('aria-valuenow')).join())
  const drawn = await values(), y = await scrolled(page)
  // The lane stands at the end of the page already where the page is short, so the finger goes the way that is left.
  await swipe(200, l.y + 60, 0, y > 0 ? 90 : -50)
  expect(await scrolled(page)).not.toBe(y)
  expect(await values()).toBe(drawn)
  await page.getByRole('button', { name: 'Menu', exact: true }).tap()
  const volume = page.getByRole('slider', { name: 'Volume', exact: true }), loud = await volume.inputValue()
  await volume.evaluate((e) => e.scrollIntoView({ block: 'center' }))
  const s = (await volume.boundingBox())!
  await swipe(s.x + 12, s.y + s.height / 2, 0, -60)
  await expect(volume).toHaveValue(loud)
  await page.getByRole('button', { name: 'Close menu' }).tap()
  // On the display's own page nothing scrolls, and a knob turns upwards too.
  await view(page, 'Play')
  const quick = page.locator('.quick .dial-face').first(), q = (await quick.boundingBox())!, first = page.locator('.quick').getByRole('slider').first()
  const before = Number(await first.inputValue())
  await swipe(q.x + q.width / 2, q.y + q.height / 2, 0, 60)
  expect(Number(await first.inputValue())).toBeLessThan(before)
})
test('the 3D view on a phone takes over the page and gives it back', async ({ page }) => {
  await openFlat(page)
  const open = page.getByRole('button', { name: '3D', exact: true })
  await open.tap()
  const over = page.getByRole('dialog', { name: '3D instrument' })
  await expect(over).toBeVisible()
  expect(await over.evaluate((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, Math.round(r.width - innerWidth), Math.round(r.height - innerHeight)] })).toEqual([0, 0, 0, 0])
  await over.getByRole('button', { name: 'Close 3D' }).tap()
  await expect(over).toHaveCount(0)
  await expect(open).toBeFocused()
})
test('the keys on the screen follow the octave', async ({ page }) => {
  await openFlat(page)
  const first = page.getByRole('group', { name: 'Keyboard' }).getByRole('button').first()
  await expect(first).toHaveAccessibleName('C3')
  await page.getByRole('button', { name: 'Octave up' }).tap()
  await expect(first).toHaveAccessibleName('C4')
})
test('chord, key and scale open above the keys, which stay where they are', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await openFlat(page)
  const keys = page.locator('.edge .keys'), before = await keys.boundingBox()
  await edge(page).getByRole('button', { name: 'Chord', exact: true }).tap()
  const more = page.getByRole('group', { name: 'Chord, key and scale' })
  await expect(more.getByLabel('Scale')).toBeVisible()
  expect(await keys.boundingBox()).toEqual(before)
  await more.getByRole('button', { name: 'Close' }).tap()
  await expect(page.getByLabel('Scale').filter({ visible: true })).toHaveCount(0)
})
test('sideways, the 3D instrument is in the menu', async ({ page }) => {
  await page.setViewportSize({ width: 750, height: 342 })
  await openFlat(page)
  await page.getByRole('button', { name: 'Menu', exact: true }).tap()
  await expect(page.locator('.menu').getByRole('button', { name: 'Look at the instrument in 3D' })).toBeVisible()
})
test('a lesson about a cable shows where it starts, then where it goes', async ({ page }) => {
  await openFlat(page)
  await menu(page, 'Lessons')
  await page.getByRole('dialog').getByRole('button', { name: /^Something that moves/ }).tap()
  await page.getByRole('region', { name: /^Lesson/ }).getByRole('button', { name: 'Next' }).tap()
  const mark = page.locator('.pointed')
  await expect(mark).toHaveAttribute('data-port', 'out:lfo1.out')
  await expect(mark).toBeInViewport()
  await mark.tap()
  await expect(mark).toHaveAttribute('data-port', 'in:filter.cv')
  await expect(mark).toBeInViewport()
  await mark.tap()
  await expect(page.getByRole('region', { name: /^Lesson/ })).toContainText('Done')
})
