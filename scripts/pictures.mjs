/**
 * Pictures of the built app in every view and at five screen sizes, to look at after a change to the interface:
 * `node scripts/pictures.mjs <folder> [phone small side desk lap]`. Also prints console errors and pages wider or taller than the screen.
 * The server it starts ends with it.
 */
import { mkdirSync } from 'node:fs'
import { chromium, devices } from '@playwright/test'
import { preview } from 'vite'
const out = process.argv[2], want = process.argv.slice(3)
mkdirSync(out, { recursive: true })
const sv = await preview({ root: process.env.ROOT ?? process.cwd(), logLevel: 'error', preview: { port: 4391, strictPort: true } })
const url = sv.resolvedUrls.local[0], b = await chromium.launch()
const ph = { ...devices['iPhone 13'], defaultBrowserType: undefined }
const all = { phone: ph, small: { ...ph, viewport: { width: 360, height: 560 } }, side: { ...ph, viewport: { width: 750, height: 342 } }, desk: { viewport: { width: 1440, height: 900 } }, lap: { viewport: { width: 1280, height: 680 } } }
for (const [n, o] of Object.entries(all)) {
  if (want.length && !want.includes(n)) continue
  const c = await b.newContext(o), p = await c.newPage()
  p.on('console', (m) => m.type() === 'error' && console.log(n, m.text())); p.on('pageerror', (e) => console.log(n, String(e)))
  await p.goto(`${url}#demo`)
  await p.waitForTimeout(600)
  await p.screenshot({ path: `${out}/${n}-first.png` })
  await p.getByRole('button', { name: 'Turn on sound' }).click()
  await p.getByRole('button', { name: 'Done', exact: true }).click()
  await p.waitForTimeout(n === 'desk' || n === 'lap' ? 5000 : 800)
  await p.screenshot({ path: `${out}/${n}-perform.png` })
  for (const m of ['Shape', 'Patch', 'Sequence']) {
    await p.getByRole('navigation', { name: 'Views' }).getByRole('button', { name: m }).click()
    await p.waitForTimeout(500)
    await p.screenshot({ path: `${out}/${n}-${m.toLowerCase()}.png` })
  }
  if (n === 'phone') {
    await p.getByRole('navigation', { name: 'Views' }).getByRole('button', { name: 'Sequence' }).click()
    await p.getByRole('button', { name: 'Roll', exact: true }).click()
    await p.locator('.roll').evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await p.screenshot({ path: `${out}/${n}-roll.png` })
    await p.getByRole('navigation', { name: 'Views' }).getByRole('button', { name: 'Perform' }).click()
    await p.getByRole('button', { name: '3D', exact: true }).click()
    await p.waitForTimeout(5000)
    await p.screenshot({ path: `${out}/${n}-3d.png` })
  }
  console.log(n, 'overflow', await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]))
  await c.close()
}
await b.close(); await sv.close(); process.exit(0)
