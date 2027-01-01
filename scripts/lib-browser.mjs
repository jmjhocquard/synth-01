/** Opens a browser for the scripts here. Works under Windows' Node too, which gives headless Chrome the real GPU when the project lives in WSL. */
import { readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

// Windows cannot follow pnpm's links inside WSL, so open the package where it is stored.
const store = fileURLToPath(new URL('../node_modules/.pnpm/', import.meta.url))
const core = readdirSync(store).find((d) => d.startsWith('playwright-core@'))
const { chromium } = createRequire(import.meta.url)(`${store}${core}/node_modules/playwright-core`)

export const SITE = process.env.SYNTH_URL ?? 'http://localhost:4340/'
/** Installed Chrome; SYNTH_BROWSER=bundled takes Playwright's own Chromium, which has no graphics card under WSL. */
export const chrome = (args = []) => chromium.launch({ ...(process.env.SYNTH_BROWSER === 'bundled' ? {} : { channel: 'chrome' }), args: ['--mute-audio', ...args] })
/** Opens the app in a 1440 x 900 window, waits for the 3D instrument, and reports anything the page complains about. */
export async function open(browser, faults = []) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().includes('GPU stall due to ReadPixels') && faults.push(m.text().slice(0, 300)))
  page.on('pageerror', (e) => faults.push(String(e.stack).slice(0, 600)))
  await page.goto(`${SITE}#demo`)
  await page.locator('.cam').waitFor({ state: 'attached', timeout: 60000 })
  await page.waitForTimeout(900)
  return page
}
export const gpu = (page) => page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER) })
