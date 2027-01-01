/**
 * Takes the loading pictures and the README screenshots from the built app. Run `pnpm preview` first, then `node scripts/shoot.mjs <folder>`.
 * Writes PNGs, the loading pictures as WebP; the README uses them as WebP. No graphics card is needed: the page is told that it has one and that every frame came on time, so the 3D view
 * keeps its full sharpness however long a frame takes. SYNTH_BROWSER=bundled uses Playwright's own Chromium. Name `loading`, `wide`, `work`, `phone`, `windows`, `flat` or `hero` to take only those.
 * The presentation page takes its own with `site/scripts/shots.mjs`.
 */
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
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
const go = async (page, name) => { await page.getByRole('navigation', { name: 'Places' }).getByRole('button', { name, exact: true }).click(); await page.waitForTimeout(1200) }
/** The keys of the camera stand behind VIEW in PLAY, so they are pressed where they are. */
const press = (page, name) => page.evaluate((name) => [...document.querySelectorAll('.cam button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent).startsWith(name)).click(), name)
const look = (page, spot) => page.evaluate((spot) => { const s = document.querySelector('.cam select[aria-label="Look at"]'); s.value = spot; s.dispatchEvent(new Event('change', { bubbles: true })) }, spot)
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
/**
 * What is shown while the 3D loads: the instrument alone, on nothing, by each of the three cameras that open it. styles/inside.css lays them where the live one will stand.
 * Cut evenly from both sides, so that the middle stays the middle. They go into public/models as they are.
 */
const loading = async () => {
  const sharp = createRequire(createRequire(import.meta.url).resolve('astro'))('sharp')
  for (const [name, width, height, wide, across, up, quality] of [['poster', 1440, 1250, 1360, 1, 1, 42], ['poster-tall', 768, 1024, 1152, 1, 0.56, 62], ['poster-low', 844, 390, 1000, 0.84, 1, 62]]) {
    const small = width < 1000, page = await open(width, height, 2, small ? { isMobile: true, hasTouch: true } : {})
    if (small) await page.getByRole('button', { name: /3D/ }).first().click()
    await page.locator('.stage-gl canvas').waitFor({ timeout: 60000 })
    await page.locator('.poster').waitFor({ state: 'detached', timeout: 60000 })
    await still(page)
    await page.addStyleTag({ content: '* { background: transparent !important } .stage-gl { mask: none !important } body * { visibility: hidden !important } .stage-gl, .stage-gl * { visibility: visible !important }' })
    const full = sharp(await page.locator('.stage-gl canvas').screenshot({ omitBackground: true })), m = await full.metadata(), w = Math.round((m.width * across) / 2) * 2, h = Math.round((m.height * up) / 2) * 2
    const made = await full.extract({ left: (m.width - w) >> 1, top: (m.height - h) >> 1, width: w, height: h }).resize({ width: wide }).webp({ quality, alphaQuality: 92, effort: 6, smartSubsample: true }).toFile(`${out}/${name}.webp`)
    console.log(name, made.width, made.height, made.size)
    await page.context().close()
  }
}
const wide = async () => {
  const page = await open(1440, 900, 1.5)
  await page.locator('.cam').waitFor({ state: 'attached', timeout: 60000 })
  await still(page)
  console.log(await gpu(page))
  await sounding(page, 'play')
  await press(page, 'Look inside')
  await still(page)
  await save(page, 'inside')
  await press(page, 'Look inside')
  await still(page)
  await look(page, 'filter')
  await still(page)
  // Away from the instrument, or the control under the pointer is named in the picture.
  await page.mouse.move(700, 5)
  await save(page, 'close-up')
  for (const name of ['Source', 'Tone', 'Motion', 'Effects', 'Cables']) { await go(page, name); await sounding(page, name.toLowerCase()) }
  await go(page, 'Notes')
  // The song starts with this one.
  await page.getByRole('button', { name: 'Pattern 3', exact: true }).click()
  await page.locator('button.go').click()
  // Within the first bar, so that the step being played is on the page shown.
  await page.waitForTimeout(1300)
  await save(page, 'notes')
  for (const name of ['Mix', 'Song']) { await go(page, name); await save(page, name.toLowerCase()) }
}
const phone = async () => {
  const page = await open(390, 844, 2, { isMobile: true, hasTouch: true })
  await save(page, 'phone')
  for (const name of ['Notes', 'Source', 'Tone', 'Motion', 'Effects', 'Mix', 'Song']) { await go(page, name); await save(page, `phone-${name.toLowerCase()}`) }
  await save(await open(844, 390, 2, { isMobile: true, hasTouch: true }), 'phone-sideways')
  await work(true)
  await windows(true)
}
/** Every panel side by side, and the editor for recordings with a drum loop about to be cut. */
const work = async (slim) => {
  const page = slim ? await open(390, 844, 2, { isMobile: true, hasTouch: true }) : await open(1440, 900, 1.5)
  if (!slim) {
    await go(page, 'Studio')
    await still(page)
    await sounding(page, 'studio')
  }
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  await page.goto(`${SITE}#demo`)
  await button('Menu').click()
  await button('Samples').click()
  await page.locator('input[type=file][aria-label="Import audio"]').last().setInputFiles({ name: 'Drum loop.wav', mimeType: 'audio/wav', buffer: loop() })
  await page.getByRole('button', { name: /^Edit and cut/ }).first().click({ timeout: 30000 })
  await button('Slices').or(page.getByRole('tab', { name: 'Slices' })).first().click()
  await page.waitForTimeout(1500)
  for (const b of await page.locator('.notices button[aria-label]').all()) await b.click()
  await page.locator('.notices > *').first().waitFor({ state: 'detached', timeout: 15000 }).catch(() => {})
  await save(page, slim ? 'phone-sampler' : 'editor')
}
/** The MIDI window with a keyboard that is split between two instruments, and the export window. The devices are made up: no real one is asked for. */
const windows = async (slim) => {
  const page = await open(...(slim ? [390, 844, 2, { isMobile: true, hasTouch: true }] : [1440, 900, 1.5, {}]), () => {
    const inputs = new Map(), outputs = new Map()
    for (const [id, name, manufacturer] of [['keys', 'Studio Keys 61', 'Example'], ['pads', 'Pad Controller', 'Example']]) {
      inputs.set(id, { id, name, manufacturer, state: 'connected', onmidimessage: null })
      outputs.set(`${id}-out`, { id: `${id}-out`, name, manufacturer, state: 'connected', send() {} })
    }
    navigator.requestMIDIAccess = async () => ({ inputs, outputs, onstatechange: null })
    window.send = (id, ...d) => inputs.get(id)?.onmidimessage?.({ data: Uint8Array.from(d), timeStamp: performance.now() })
  })
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  if (!slim) {
    await page.locator('.cam').waitFor({ state: 'attached', timeout: 60000 })
    await still(page)
  }
  await button('Menu').click()
  await button('MIDI').click()
  await button('Connect MIDI').click()
  await button('Split and layer').click()
  await button('Split at C4').click()
  for (const b of await page.locator('.notices button[aria-label]').all()) await b.click({ timeout: 2000 }).catch(() => {})
  await page.evaluate(() => { window.send('pads', 0xb0, 21, 88); window.send('keys', 0x90, 64, 96) })
  await page.waitForTimeout(300)
  await save(page, slim ? 'phone-midi' : 'midi')
  await page.evaluate(() => window.send('keys', 0x80, 64, 0))
  await button('Close').click()
  await button('Menu').click()
  await button('Export and record').click()
  await page.waitForTimeout(500)
  await save(page, slim ? 'phone-export' : 'export')
}
/** Two bars at 120 BPM: kick, snare and hats made of a falling sine and noise, as a 16-bit WAV file. */
function loop() {
  const rate = 44100, n = rate * 4, x = new Float32Array(n), sixteenth = rate / 8
  let r = 7
  const noise = () => { r = (r * 16807) % 2147483647; return r / 1073741823.5 - 1 }
  const hit = (step, loud, sound) => { for (let i = 0, at = Math.round(step * sixteenth); i < rate / 2 && at + i < n; i++) x[at + i] += loud * sound(i / rate) }
  const kick = (t) => Math.sin(2 * Math.PI * (45 * t + 9 * (1 - Math.exp(-t * 28)))) * Math.exp(-t * 9)
  const snare = (t) => (0.6 * noise() + 0.5 * Math.sin(2 * Math.PI * 185 * t)) * Math.exp(-t * 17), hat = (t) => noise() * Math.exp(-t * 55)
  for (const s of [0, 6, 10, 16, 22, 26, 29]) hit(s, 0.85, kick)
  for (const s of [4, 12, 20, 28, 31]) hit(s, s === 31 ? 0.35 : 0.7, snare)
  for (const s of [2, 8, 14, 18, 24, 30]) hit(s, 0.3, hat)
  const b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  x.forEach((v, i) => { b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32000), 44 + i * 2) })
  return b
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
  for (const [name, take] of Object.entries({ loading, wide, work: () => work(), phone, windows: () => windows(), flat, hero })) if (!only || only === name) await take()
} finally {
  await browser.close()
}
