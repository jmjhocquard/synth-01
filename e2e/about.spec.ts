import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { FACTS as F } from '../site/src/facts.ts'

test('the page about the instrument shows every picture, fits its window and leads to the studio', async ({ page }) => {
  const faults: string[] = []
  // Firefox reports it when the page hands a drawing context back on purpose: the trial of what draws here.
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !m.text().includes('WebGL context was lost')) faults.push(m.text()) })
  page.on('pageerror', (e) => faults.push(String(e)))
  await page.goto('./about.html')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('SYNTH-01 MK II')
  await expect(page.locator('.sheet')).toContainText(`${F.modules} modules, ${F.controls} controls, ${F.jacks} jacks`)
  const broken = await page.evaluate(async () => {
    const all = [...document.images]
    for (const i of all) i.loading = 'eager'
    const seen = await Promise.all(all.map((i) => i.decode().then(() => '', () => i.src)))
    return seen.filter(Boolean)
  })
  expect(broken).toEqual([])
  for (const width of [320, 360, 375, 390, 414, 430, 700, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width} wide`).toBeLessThanOrEqual(0)
  }
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => v.id)).toEqual([])
  expect(faults).toEqual([])
  await page.getByRole('link', { name: 'Take a song apart' }).click()
  await expect(page.getByRole('button', { name: 'Turn on sound' })).toBeVisible()
})

test('the pages of the studio are behind a row of keys that the keyboard can walk', async ({ page }) => {
  await page.goto('./about.html')
  const tabs = page.getByRole('tab')
  await tabs.first().focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'MIDI' })).toBeFocused()
  await expect(page.getByRole('tabpanel')).toHaveCount(1)
  await expect(page.getByRole('tabpanel', { name: 'MIDI' })).toBeVisible()
  await page.keyboard.press('End')
  await expect(page.getByRole('tabpanel', { name: 'Export' })).toBeVisible()
})

test('without scripts everything on the page is there to read', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false }), page = await context.newPage()
  await page.goto(`${baseURL}about.html`)
  for (const name of ['Sampler', 'MIDI', 'Export']) await expect(page.locator(`[data-page="${name}"]`)).toBeVisible()
  await expect(page.getByText('Turn it yourself')).toBeHidden()
  await context.close()
})

test('the instrument stands behind the story, follows the page and can be taken into the hand', async ({ page }) => {
  test.setTimeout(90_000)
  const faults: string[] = []
  page.on('pageerror', (e) => faults.push(String(e)))
  // `draw` shows it even where the processor has to draw, as it does here.
  await page.goto('./about.html?draw')
  await page.locator('#cables .room').scrollIntoViewIfNeeded()
  await expect(page.locator('html')).toHaveClass(/live/, { timeout: 40_000 })
  const canvas = page.locator('.room canvas')
  await expect(canvas).toBeVisible()
  // The picture gives way to the instrument, and its words stay for those who listen to the page.
  await expect(page.locator('#cables .room picture')).toHaveCSS('opacity', '0')
  await expect(page.locator('#cables .room').getByRole('img')).toHaveCount(1)
  await page.locator('#effects .room').scrollIntoViewIfNeeded()
  await page.waitForTimeout(1200)
  const one = await canvas.screenshot()
  await page.locator('#ports .room').scrollIntoViewIfNeeded()
  await page.waitForTimeout(1200)
  expect((await canvas.screenshot()).equals(one), 'the camera has moved').toBe(false)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)

  await page.getByRole('button', { name: 'Turn it yourself' }).click()
  const viewer = page.getByRole('dialog', { name: 'The instrument, to turn' }), held = viewer.getByRole('application')
  await expect(held).toBeFocused()
  await page.waitForTimeout(600)
  const before = await held.screenshot(), at = await page.evaluate(() => scrollY)
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(600)
  expect((await held.screenshot()).equals(before), 'the arrow keys turn it').toBe(false)
  expect(await page.evaluate(() => scrollY), 'the page stays where it is').toBe(at)
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => v.id)).toEqual([])
  await page.keyboard.press('Escape')
  await expect(viewer).toBeHidden()
  await expect(canvas).toBeVisible()
  await expect(page.getByRole('button', { name: 'Turn it yourself' })).toBeFocused()
  expect(faults).toEqual([])
})

test('who wants less motion gets pictures, and the pictures come back when the graphics give up', async ({ browser, baseURL }) => {
  const calm = await browser.newContext({ reducedMotion: 'reduce' }), still = await calm.newPage()
  await still.goto(`${baseURL}about.html?draw`)
  await still.locator('#tone .room').scrollIntoViewIfNeeded()
  await expect(still.locator('#tone .room img')).toBeVisible()
  await still.waitForTimeout(1500)
  expect(await still.locator('canvas').count()).toBe(0)
  await calm.close()

  const page = await browser.newPage()
  await page.goto(`${baseURL}about.html?draw`)
  await page.locator('#cables .room').scrollIntoViewIfNeeded()
  await expect(page.locator('html')).toHaveClass(/live/, { timeout: 40_000 })
  await page.evaluate(() => { const c = document.querySelector('.room canvas') as HTMLCanvasElement; c.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext() })
  await expect(page.locator('html')).not.toHaveClass(/live/)
  await expect(page.locator('#cables .room picture')).toBeVisible()
  await page.close()
})

test('what can be touched on the page is heard from the engine of the studio', async ({ page }) => {
  const faults: string[] = []
  page.on('pageerror', (e) => faults.push(String(e)))
  await page.goto('./about.html')
  await page.getByRole('button', { name: 'E 4' }).scrollIntoViewIfNeeded()
  await page.getByRole('button', { name: 'E 4' }).focus()
  await page.keyboard.down('Enter')
  await expect(page.locator('#keys .on')).toHaveCount(1)
  await page.keyboard.up('Enter')
  await expect(page.locator('#keys .on')).toHaveCount(0)
  const cutoff = page.getByRole('slider', { name: 'Cutoff' }), curve = page.locator('#curve path'), before = await curve.getAttribute('d')
  await cutoff.focus()
  await page.keyboard.press('End')
  await expect(cutoff).toHaveAttribute('aria-valuetext', /18/)
  expect(await curve.getAttribute('d')).not.toBe(before)
  const steps = page.getByRole('button', { name: 'Play the steps' })
  await steps.click()
  await expect(steps).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#steps .now')).toHaveCount(1)
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(steps).toHaveAttribute('aria-pressed', 'false')
  expect(faults).toEqual([])
})
