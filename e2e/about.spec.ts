import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('the page about the instrument shows every picture, fits its window and leads to the studio', async ({ page }) => {
  const faults: string[] = []
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) faults.push(m.text()) })
  page.on('pageerror', (e) => faults.push(String(e)))
  await page.goto('./about.html')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('SYNTH-01 MK II')
  const broken = await page.evaluate(async () => {
    const all = [...document.images]
    for (const i of all) i.loading = 'eager'
    const seen = await Promise.all(all.map((i) => i.decode().then(() => '', () => i.src)))
    return seen.filter(Boolean)
  })
  expect(broken).toEqual([])
  for (const width of [320, 700, 1000, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width} wide`).toBeLessThanOrEqual(0)
  }
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations.map((v) => v.id)).toEqual([])
  expect(faults).toEqual([])
  await page.getByRole('link', { name: 'Take a song apart' }).click()
  await expect(page.getByRole('button', { name: 'Turn on sound' })).toBeVisible()
})
