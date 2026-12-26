/**
 * Takes the loading picture and the README screenshots from the built app. Run `pnpm preview` first, then `node scripts/shoot.mjs <folder>`.
 * Writes PNGs; the README uses them as WebP. No graphics card is needed: the page is told that it has one and that every frame came on time, so the 3D view
 * keeps its full sharpness however long a frame takes. SYNTH_BROWSER=bundled uses Playwright's own Chromium. Name `wide`, `phone`, `flat` or `hero` to take only those.
 */
import { mkdirSync } from 'node:fs'
import { SITE, chrome, gpu } from './lib-browser.mjs'

const [out, only] = process.argv.slice(2)
if (!out) throw new Error('Name a folder for the pictures.')
mkdirSync(out, { recursive: true })
const browser = await chrome()
const open = async (width, height, scale, more = {}, before = () => {}) => {
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: 'reduce', ...more })).newPage()
  await page.addInitScript(before)
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype, draw = gl.drawElements
    window.drawn = 0
    gl.drawElements = function (...a) { window.drawn++; draw.apply(this, a) }
    const ask = gl.getParameter
    gl.getParameter = function (p) { return p === 0x9246 || p === gl.RENDERER ? 'picture' : ask.call(this, p) }
    const real = window.requestAnimationFrame.bind(window)
    let at = 0, shown = 0
    window.requestAnimationFrame = (f) => real((t) => { if (t !== at) { at = t; shown += 16 } f(shown) })
  })
  await page.goto(`${SITE}#demo`)
  await page.getByRole('button', { name: 'Turn on sound' }).click()
  // It also goes by itself after six seconds, which a slow machine may need for this press.
  await page.getByRole('button', { name: 'Done', exact: true }).click({ timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(900)
  return page
}
const go = async (page, name) => { await page.getByRole('navigation', { name: 'Views' }).getByRole('button', { name, exact: true }).click(); await page.waitForTimeout(1200) }
const save = (page, name) => page.screenshot({ path: `${out}/${name}.png` })
/** Waits until the 3D view has stopped drawing, at most 40 s. */
const still = async (page) => {
  for (let i = 0, last = -1, same = 0; i < 100 && same < 3; i++) {
    const n = await page.evaluate(() => window.drawn)
    same = n === last ? same + 1 : 0
    last = n
    await page.waitForTimeout(400)
  }
}
/** Plays a chord on the letter keys while the picture is taken, so meters and display show real sound. */
const sounding = async (page, name) => {
  await page.evaluate(() => document.activeElement?.blur())
  for (const k of ['a', 'd', 'g']) await page.keyboard.down(k)
  await page.waitForTimeout(700)
  await save(page, name)
  for (const k of ['a', 'd', 'g']) await page.keyboard.up(k)
}
const wide = async () => {
  const page = await open(1440, 900, 1.5)
  await page.locator('.cam').waitFor({ timeout: 60000 })
  await still(page)
  console.log(await gpu(page))
  // The loading picture: the opening view alone, on nothing.
  const bare = await page.addStyleTag({ content: '* { background: transparent !important } body * { visibility: hidden !important } .stage-gl, .stage-gl * { visibility: visible !important }' })
  await page.locator('.stage-gl canvas').screenshot({ path: `${out}/poster.png`, omitBackground: true })
  await bare.evaluate((e) => e.remove())
  await sounding(page, 'perform')
  await page.getByRole('button', { name: 'Look inside' }).click()
  await still(page)
  await save(page, 'inside')
  await page.getByRole('button', { name: 'Look inside' }).click()
  await still(page)
  await page.getByRole('combobox', { name: 'Look at' }).selectOption('filter')
  await still(page)
  // Away from the instrument, or the control under the pointer is named in the picture.
  await page.mouse.move(700, 5)
  await save(page, 'close-up')
  await go(page, 'Shape')
  await sounding(page, 'shape')
  await go(page, 'Patch')
  await sounding(page, 'patch')
  await page.getByRole('button', { name: 'Panel', exact: true }).click()
  await still(page)
  await save(page, 'patch-3d')
  await go(page, 'Sequence')
  // The song starts with this one.
  await page.getByRole('button', { name: 'Pattern 3', exact: true }).click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  // Within the first bar, so that the step being played is on the page shown.
  await page.waitForTimeout(1300)
  await save(page, 'sequence')
}
const phone = async () => {
  const page = await open(390, 844, 2, { isMobile: true, hasTouch: true })
  await save(page, 'phone')
  for (const name of ['Shape', 'Patch', 'Sequence']) { await go(page, name); await save(page, `phone-${name.toLowerCase()}`) }
  await save(await open(844, 390, 2, { isMobile: true, hasTouch: true }), 'phone-sideways')
}
/** The instrument alone, large, on its own ground: for the top of the README and for links shared elsewhere. */
const hero = async () => {
  const page = await open(1200, 630, 2)
  await page.addStyleTag({ content: 'body * { visibility: hidden } .stage-gl, .stage-gl * { visibility: visible } .stage-gl { position: fixed !important; inset: 0; z-index: 99 }' })
  await page.locator('.stage-gl canvas').waitFor({ timeout: 60000 })
  await page.waitForTimeout(4000)
  await still(page)
  await save(page, 'hero')
}
/** The drawing that takes over in a browser without WebGL. */
const flat = async () => {
  const page = await open(1440, 900, 1.5, {}, () => {
    const real = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind.startsWith('webgl') ? null : real.call(this, kind, ...rest) }
  })
  await page.locator('.flat-note').waitFor()
  await sounding(page, 'flat-panel')
}
try {
  for (const [name, take] of Object.entries({ wide, phone, flat, hero })) if (!only || only === name) await take()
} finally {
  await browser.close()
}
