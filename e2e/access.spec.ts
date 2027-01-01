import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, lookInside, menu, notes, openFlat, ready3d, settled, tab, test, view } from './app.ts'

const check = async (page: Page) => {
  // Something that is still fading in has not its real colours yet.
  await settled(page)
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()
  expect(r.violations.map((v) => `${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
}
/** Every place, and the three forms of the notes: what Perform, Shape, Patch, Sequence and Studio showed before. */
const VIEWS = ['Play', 'Roll', 'Rows', 'Automation', 'Source', 'Tone', 'Motion', 'Effects', 'Mix', 'Song', 'Cables', 'Studio'] as const
const open = (page: Page, v: (typeof VIEWS)[number]) => (v === 'Roll' || v === 'Rows' || v === 'Automation' ? notes(page, v) : view(page, v))
for (const v of VIEWS) {
  test(`${v} has no automatic accessibility violations`, async ({ page }) => {
    test.slow()
    await openFlat(page)
    await open(page, v)
    await check(page)
  })
}
// One scan of a whole page in each test: on a busy machine one takes most of a minute, and they can run side by side.
for (const skin of ['ivory', 'graphite', 'olive', 'cobalt']) for (const place of [...VIEWS, 'Settings', 'MIDI'] as const) {
  test(`${place} in ${skin} has no automatic accessibility violations`, async ({ page }) => {
    test.slow()
    await page.addInitScript((id) => localStorage.setItem('skin', id), skin)
    await openFlat(page)
    await expect(page.locator('html')).toHaveAttribute('data-skin', skin)
    if (place === 'Settings' || place === 'MIDI') await menu(page, place)
    else await open(page, place)
    await check(page)
  })
}
test('panels with bars, a menu, a floating panel and the list of panels have no automatic accessibility violations', async ({ page }) => {
  // Several whole analyses, one after the other.
  test.slow()
  await openFlat(page)
  await view(page, 'Studio')
  await page.getByRole('button', { name: 'Panels', exact: true }).click()
  await page.getByLabel('Show a bar on every panel').check()
  await check(page)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Sounds, panel', exact: true }).click()
  await check(page)
  await page.getByRole('button', { name: 'Float over the page' }).click()
  await check(page)
})
test('the opened instrument has no automatic accessibility violations', async ({ page }) => {
  await page.goto('./#demo')
  await ready3d(page)
  await lookInside(page)
  await expect(page.getByRole('heading', { name: 'Inside the instrument' })).toBeVisible()
  await check(page)
})
for (const b of ['Sound library', 'Samples', 'Phrases and rhythms', 'Motion', 'Songs', 'Lessons', 'Projects', 'Export and record', 'Settings', 'MIDI', 'I hear nothing', 'How to play', 'Save sound']) {
  test(`dialog ${b} is accessible and closes with Escape`, async ({ page }) => {
    await openFlat(page)
    if (b === 'Save sound') await page.getByRole('button', { name: b }).click()
    else await menu(page, b)
    await expect(page.getByRole('dialog')).toBeVisible()
    await check(page)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
}
test('Tab goes round in the menu and in a small panel, and never to what they cover', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 450 })
  await openFlat(page)
  const inside = (what: string) => page.evaluate((what) => !!document.activeElement?.closest(what), what), opener = page.getByRole('button', { name: 'Menu', exact: true })
  await opener.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Close menu' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(page.locator('.menu').locator('button:not(:disabled), a').last()).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Close menu' })).toBeFocused()
  for (let i = 0; i < 34; i++) { await page.keyboard.press('Tab'); expect(await inside('.menu')).toBe(true) }
  await page.keyboard.press('Escape')
  await expect(opener).toBeFocused()
  await page.setViewportSize({ width: 1440, height: 900 })
  await view(page, 'Studio')
  await page.getByRole('button', { name: 'Panels', exact: true }).focus()
  await page.keyboard.press('Enter')
  for (let i = 0; i < 34; i++) { await page.keyboard.press('Tab'); expect(await inside('.pop')).toBe(true) }
})
for (const [w, h] of [[320, 640], [390, 844], [768, 1024], [1024, 768], [1440, 900], [1920, 1080], [844, 390]]) {
  test(`fits ${w} by ${h}`, async ({ page }, info) => {
    await page.setViewportSize({ width: w, height: h })
    await openFlat(page)
    for (const v of VIEWS.filter((x) => x !== 'Studio')) {
      await open(page, v)
      const bad = await page.evaluate(() => {
        const out: string[] = [], W = document.documentElement.clientWidth
        if (document.documentElement.scrollWidth > W) out.push(`page is ${document.documentElement.scrollWidth} wide`)
        for (const e of document.querySelectorAll<HTMLElement>('button, select, input, h1, h2, h3')) {
          const r = e.getBoundingClientRect()
          if (!r.width || e.closest('.sr, .scroll-x, .flat-scroll, .keys, [hidden]') || getComputedStyle(e).visibility === 'hidden') continue
          let p = e.parentElement
          while (p && !/auto|scroll/.test(getComputedStyle(p).overflowX)) p = p.parentElement
          if (p && p !== document.body && p.scrollWidth > p.clientWidth) continue
          if (r.left < -1 || r.right > W + 1) out.push(`${e.tagName} "${(e.getAttribute('aria-label') ?? e.textContent ?? '').slice(0, 30)}" ${Math.round(r.left)}..${Math.round(r.right)}`)
        }
        return out
      })
      expect.soft(bad, v).toEqual([])
      if (info.project.name === 'chromium') await page.screenshot({ path: `test-results/fit/${w}x${h}-${v.replace(' ', '')}.png` })
    }
  })
}
test('with the colours of the system, the wheels, the lines between panels and the keys of the roll can still be seen', async ({ browser }) => {
  const page = await (await browser.newContext({ forcedColors: 'active', colorScheme: 'dark', viewport: { width: 1440, height: 900 } })).newPage()
  await openFlat(page)
  await view(page, 'Studio')
  const colour = (s: string, of = 'background-color') => page.locator(s).first().evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), of)
  expect(await colour('.wheel-face i')).not.toBe(await colour('.wheel-face'))
  expect(await colour('.divider')).not.toBe(await colour('body'))
  await tab(page, 'Roll')
  expect(await colour('.roll-keys .b')).not.toBe(await colour('.roll-keys'))
  await page.context().close()
})
