import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, menu, openFlat, test } from './app.ts'

/** Run by the phone projects, which look for "touch" in the name of a file. */
const box = (page: Page) => page.getByRole('dialog')
// Upright, the open place is a cap: its places come down from it, so a press opens them first.
const to = async (page: Page, name: string) => {
  const cap = box(page).getByRole('button', { name: /^Place: / })
  if ((await cap.count()) && (await cap.getAttribute('aria-expanded')) !== 'true') await cap.tap()
  await box(page).getByRole('navigation', { name: 'Library' }).getByRole('button', { name, exact: true }).tap()
}

test('every place of the library fits a phone, with targets a finger can hit', async ({ page }) => {
  test.setTimeout(120000)
  await openFlat(page)
  await menu(page, 'Phrases and rhythms')
  for (const name of ['Sounds', 'Phrases', 'Rhythms', 'Motion', 'Songs', 'Projects', 'New', 'Lessons']) {
    await to(page, name)
    if (name === 'Phrases' || name === 'Rhythms' || name === 'Motion') await box(page).locator('.pick').nth(1).tap()
    await page.waitForTimeout(400)
    const bad = await box(page).evaluate((d) => {
      const out: string[] = [], W = document.documentElement.clientWidth
      if (d.scrollWidth > d.clientWidth + 1) out.push(`dialog is ${d.scrollWidth} wide in ${d.clientWidth}`)
      for (const e of d.querySelectorAll<HTMLElement>('button, select, input:not([type=file], [type=checkbox])')) {
        const r = e.getBoundingClientRect()
        if (!r.width || e.closest('.families, .sr, details:not([open])')) continue
        if (r.right > W + 1) out.push(`${e.textContent?.slice(0, 30)} ends at ${Math.round(r.right)}`)
        if (r.height < 43.5 || r.width < 37.5) out.push(`${e.getAttribute('aria-label') ?? e.textContent?.slice(0, 30)} is ${Math.round(r.width)} by ${Math.round(r.height)}`)
      }
      for (const e of d.querySelectorAll<HTMLElement>('*')) if (e.childElementCount === 0 && e.textContent?.trim() && !e.closest('svg') && Number.parseFloat(getComputedStyle(e).fontSize) < 13) out.push(`small text: ${e.textContent.slice(0, 30)}`)
      return [...new Set(out)]
    })
    expect(bad, name).toEqual([])
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()
    expect(r.violations.map((v) => `${name}: ${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
  }
})
test('a finger adds a phrase to another part and a movement to it, and takes both back', async ({ page }) => {
  await openFlat(page)
  await menu(page, 'Phrases and rhythms')
  await box(page).getByRole('button', { name: /^B / }).tap()
  await box(page).getByRole('button', { name: /^Bass behind the kick/ }).tap()
  await expect(box(page).getByRole('button', { name: 'Add to pattern 1' })).toBeInViewport()
  await box(page).getByRole('button', { name: 'Add to pattern 1' }).tap()
  await expect(box(page)).toHaveCount(0)
  await menu(page, 'Motion')
  await box(page).getByRole('button', { name: /^Rhythmic gate/ }).tap()
  await box(page).getByRole('button', { name: /to pattern 1$/ }).tap()
  await expect(box(page)).toHaveCount(0)
  await expect(page.locator('.lane')).toBeVisible()
  const undo = page.getByRole('button', { name: 'Undo', exact: true })
  await undo.tap()
  await undo.tap()
  await expect(undo).toBeDisabled()
})
