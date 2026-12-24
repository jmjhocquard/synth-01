import { type Page, test as base, expect } from '@playwright/test'

/** Fails any test in which the page logs an error, unless the test expects it. */
export const test = base.extend<{ problems: string[] }>({
  problems: [async ({ page }, use) => {
    const list: string[] = []
    page.on('console', (m) => { if (m.type() === 'error') list.push(m.text()) })
    page.on('pageerror', (e) => list.push(String(e)))
    await use(list)
    expect(list).toEqual([])
  }, { auto: true }],
})
export { expect }

/** Opens the app without WebGL work: the browser is told it has no WebGL, so the flat panel takes over. */
export async function openFlat(page: Page) {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith('webgl') ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...rest)
    } as typeof real
  })
  await page.goto('./')
  await expect(page.locator('.flat-note')).toBeVisible({ timeout: 30000 })
}
/** Lit part of the output meter, 0 to 1. */
export const level = (page: Page) => page.evaluate(() => {
  const c = document.querySelector<HTMLCanvasElement>('.meter canvas')!, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
  let lit = 0
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128 && d[i + 1] > 140 && d[i] < 200) lit++
  return lit / (d.length / 4)
})
export const heard = (page: Page) => expect.poll(() => level(page), { intervals: [50] }).toBeGreaterThan(0.02)
export const view = (page: Page, name: string) => page.getByRole('navigation', { name: 'Views' }).getByRole('button', { name, exact: true }).click()
