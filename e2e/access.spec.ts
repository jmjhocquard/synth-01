import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, menu, openFlat, test, view } from './app.ts'

const check = async (page: Page) => {
  // Something that is still fading in has not its real colours yet.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime))).map((a) => a.finished.catch(() => {}))))
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()
  expect(r.violations.map((v) => `${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
}
for (const v of ['Perform', 'Shape', 'Patch', 'Sequence']) {
  test(`${v} has no automatic accessibility violations`, async ({ page }) => {
    await openFlat(page)
    await view(page, v)
    await check(page)
  })
}
for (const skin of ['ivory', 'graphite', 'olive', 'cobalt']) {
  test(`every view in ${skin} has no automatic accessibility violations`, async ({ page }) => {
    // Five scans of a whole page.
    test.setTimeout(240000)
    await page.addInitScript((id) => localStorage.setItem('skin', id), skin)
    await openFlat(page)
    await expect(page.locator('html')).toHaveAttribute('data-skin', skin)
    for (const v of ['Perform', 'Shape', 'Patch', 'Sequence']) {
      await view(page, v)
      await check(page)
    }
    await menu(page, 'Settings and MIDI')
    await check(page)
  })
}
test('the opened instrument has no automatic accessibility violations', async ({ page }) => {
  await page.goto('./')
  await expect(page.locator('.cam')).toBeVisible({ timeout: 60000 })
  await page.getByRole('button', { name: 'Look inside' }).click()
  await expect(page.getByRole('heading', { name: 'Inside the instrument' })).toBeVisible()
  await check(page)
})
for (const b of ['Projects', 'Songs, phrases and lessons', 'Export and record', 'Settings and MIDI', 'I hear nothing', 'How to play', 'Save sound']) {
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
for (const [w, h] of [[320, 640], [390, 844], [768, 1024], [1024, 768], [1440, 900], [1920, 1080], [844, 390]]) {
  test(`fits ${w} by ${h}`, async ({ page }, info) => {
    await page.setViewportSize({ width: w, height: h })
    await openFlat(page)
    for (const v of ['Perform', 'Shape', 'Patch', 'Sequence']) {
      await view(page, v)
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
