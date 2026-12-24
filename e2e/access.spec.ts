import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, openFlat, test, view } from './app.ts'

const check = async (page: Page) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()
  expect(r.violations.map((v) => `${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
}
for (const v of ['Instrument', 'Patch Lab', 'Studio', 'Inside']) {
  test(`${v} has no automatic accessibility violations`, async ({ page }) => {
    await openFlat(page)
    await view(page, v)
    await check(page)
  })
}
for (const b of [/^Project:/, /^Export$/, /^Settings and MIDI$/, /^Help$/, /^Choose a sound/]) {
  test(`dialog ${b.source.replace(/\W+/g, ' ').trim()} is accessible and closes with Escape`, async ({ page }) => {
    await openFlat(page)
    await page.getByRole('button', { name: b }).click()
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
    for (const v of ['Instrument', 'Patch Lab', 'Studio', 'Inside']) {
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
