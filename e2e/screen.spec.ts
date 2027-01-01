import { cap, edge, expect, menu, notes, openFlat, openSounds, question, scene, scrolled, test, turnOn, view } from './app.ts'

/** Pixels of one colour family on the flat panel's display. */
const lit = (page: import('@playwright/test').Page) => page.evaluate(() => {
  const c = document.querySelector<HTMLCanvasElement>('.fp-screen canvas')!, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
  let yellow = 0, sum = 0
  for (let i = 0; i < d.length; i += 4) { if (d[i] > 200 && d[i + 1] > 140 && d[i + 1] < 200 && d[i + 2] < 110) yellow++; sum = (sum * 31 + d[i] + d[i + 1]) % 1000003 }
  return { yellow, sum }
})
test('the flat panel carries the live display and names what moves', async ({ page }) => {
  await openFlat(page)
  await expect.poll(async () => (await lit(page)).yellow).toBeGreaterThan(1000)
  const rest = await lit(page)
  await page.getByRole('slider', { name: 'Cutoff', exact: true }).focus()
  await page.keyboard.press('ArrowLeft')
  await expect.poll(async () => (await lit(page)).sum).not.toBe(rest.sum)
  const place = await page.evaluate(() => {
    const s = document.querySelector('.flat svg')!.getBoundingClientRect(), d = document.querySelector('.fp-screen')!.getBoundingClientRect()
    return [d.left >= s.left, d.right <= s.right, d.top >= s.top, d.bottom <= s.bottom]
  })
  expect(place).toEqual([true, true, true, true])
})
test('Space works a focused switch instead of the transport', async ({ page }) => {
  await openFlat(page)
  await turnOn(page)
  await menu(page, 'Settings')
  const sw = page.getByRole('switch', { name: /^Use the flat drawing/ }), was = await sw.isChecked()
  await sw.focus()
  await page.keyboard.press('Space')
  expect(await sw.isChecked()).toBe(!was)
  await page.keyboard.press('Space')
  await page.keyboard.press('Escape')
  await expect(cap(page, 'Play')).toBeVisible()
})
test('messages show inside an open dialog', async ({ page }) => {
  await openFlat(page)
  await page.setViewportSize({ width: 800, height: 700 })
  await page.getByRole('button', { name: /^Choose a sound/ }).click()
  await page.locator('dialog input[aria-label="Import sounds"]').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{"nope":1}') })
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
})
test('the rows of the step grid stay while a beat is written', async ({ page }) => {
  await openFlat(page)
  await notes(page, 'Rows')
  const names = () => page.locator('.steps .steps-name').allTextContents(), before = await names()
  const row = page.locator('.step[data-cell^="2:"]')
  for (const i of [1, 5, 9]) await row.nth(i).click()
  expect(await names()).toEqual(before)
  // On, accented, off.
  const cell = row.nth(13), was = Number(await cell.getAttribute('data-on'))
  for (let k = 1; k <= 3; k++) { await cell.click(); await expect(cell).toHaveAttribute('data-on', String((was + k) % 3)) }
})
test('moving a scene keeps the focus on its button', async ({ page }) => {
  await openFlat(page)
  await view(page, 'Song')
  await scene(page, 1)
  await page.getByRole('button', { name: 'Move scene 1 later' }).click()
  await expect(page.locator(':focus')).toHaveAccessibleName(/^Move scene 2 (later|earlier)$/)
})
test('a saved sound asks before it is deleted', async ({ page }) => {
  await openFlat(page)
  await openSounds(page)
  await page.getByRole('button', { name: 'Save sound' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Save sound' }).click()
  await page.getByRole('button', { name: 'Yours', exact: true }).click()
  await page.locator('.sounds').getByRole('button', { name: /^About / }).first().click()
  const mine = page.getByRole('button', { name: /^Delete / })
  await expect(mine).toHaveCount(1)
  // Escape is a no, and the keyboard goes on from the same button.
  await mine.click()
  await expect(question(page).getByRole('button', { name: 'Cancel' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(question(page)).toHaveCount(0)
  await expect(mine).toBeFocused()
  await mine.click()
  await question(page).getByRole('button', { name: 'Delete' }).click()
  await expect(mine).toHaveCount(0)
})
test('forced colours keep sliders, switches and steps readable', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium can emulate forced colours')
  await page.emulateMedia({ forcedColors: 'active' })
  await openFlat(page)
  await notes(page, 'Rows')
  const [on, off] = await page.evaluate(() => ['1', '0'].map((v) => getComputedStyle(document.querySelector(`.step[data-on="${v}"]`)!).backgroundColor))
  expect(on).not.toBe(off)
  await view(page, 'Play')
  const s = page.getByRole('slider', { name: 'Cutoff', exact: true })
  await s.focus()
  // The dial is drawn, not left as an invisible slider: its picture holds clearly different tones.
  const tones = await page.evaluate(async (png) => {
    const i = new Image()
    i.src = `data:image/png;base64,${png}`
    await i.decode()
    const c = document.createElement('canvas')
    c.width = i.width
    c.height = i.height
    const g = c.getContext('2d')!
    g.drawImage(i, 0, 0)
    const d = g.getImageData(0, 0, c.width, c.height).data, n = new Map<number, number>()
    for (let k = 0; k < d.length; k += 4) { const v = Math.round((d[k] + d[k + 1] + d[k + 2]) / 96); n.set(v, (n.get(v) ?? 0) + 1) }
    const real = [...n].filter(([, x]) => x > 30).map(([v]) => v)
    return Math.max(...real) - Math.min(...real)
  }, (await page.locator('.dial-face', { has: s }).screenshot()).toString('base64'))
  expect(tones).toBeGreaterThan(3)
  await page.screenshot({ path: 'test-results/fit/forced-colours.png' })
})
test('reduced motion stops moving parts of the page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openFlat(page)
  const moving = await page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => { const s = getComputedStyle(e); return parseFloat(s.transitionDuration) > 0 || (s.animationName !== 'none' && parseFloat(s.animationDuration) > 0) }).length)
  expect(moving).toBe(0)
})
test('leaving the window releases the letter keys', async ({ page }) => {
  await openFlat(page)
  await page.keyboard.down('a')
  await expect(page.locator('.keys .on')).not.toHaveCount(0)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect(page.locator('.keys .on')).toHaveCount(0)
  await page.keyboard.up('a')
})
test('between a phone and a wide window every button of the top bar is whole and in reach', async ({ page }) => {
  await openFlat(page)
  for (const width of [1440, 1301, 1300, 1280, 1181, 1180, 1121, 1120, 1024, 905]) {
    await page.setViewportSize({ width, height: 768 })
    const cut = await page.evaluate(() => {
      const all = [...document.querySelectorAll('.plate-head button, .tools button, .tools input, .stations button, .voices button, .who button, .quick-bar button')].filter((e) => e.checkVisibility() && !e.closest('.menu, .pop')), out = [...document.querySelectorAll('.quick')].map((q) => q.getBoundingClientRect().right)[0]
      return all.flatMap((e) => { const r = e.getBoundingClientRect(); return r.right > (e.closest('.quick') ? out : innerWidth) + 1 || r.left < 0 ? [e.textContent || e.getAttribute('aria-label')] : [] })
    })
    expect(cut, `at ${width}`).toEqual([])
    await expect(page.locator('.tools .vol button')).toBeVisible()
    expect((await page.locator('.proj > span:not(.sr)').boundingBox())!.width, `name at ${width}`).toBeGreaterThan(60)
  }
})
test('choosing a chord moves nothing, and its voicing is one press away', async ({ page }) => {
  await openFlat(page)
  const bar = page.locator('.edge .lip'), before = await bar.boundingBox()
  await edge(page).getByRole('button', { name: 'Chord', exact: true }).click()
  await expect(page.getByLabel('Voicing')).toBeDisabled()
  await page.getByLabel('Chord', { exact: true }).selectOption('triad')
  expect(await bar.boundingBox()).toEqual(before)
  await expect(page.getByLabel('Voicing')).toBeEnabled()
})
test('the keyboard keeps its place when a button has done its last work', async ({ page }) => {
  await openFlat(page)
  await page.getByRole('slider', { name: 'Cutoff', exact: true }).first().press('ArrowDown')
  await page.getByRole('button', { name: 'Undo', exact: true }).press('Enter')
  await expect(page.getByRole('button', { name: 'Redo', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeFocused()
})
test('another song opens the notes at their top', async ({ page }) => {
  // So low that the steps do not fit, and the place scrolls.
  await page.setViewportSize({ width: 1280, height: 500 })
  await openFlat(page)
  await notes(page, 'Rows')
  await page.locator('#main').evaluate((e) => e.scrollTo(0, 600))
  expect(await scrolled(page)).toBeGreaterThan(0)
  await menu(page, 'Songs')
  await page.getByRole('dialog').getByRole('button', { name: /^Third Shift/ }).click()
  await expect(page.locator('.proj')).toContainText('Third Shift')
  await expect.poll(() => scrolled(page)).toBe(0)
})
