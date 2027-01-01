/**
 * Makes every picture of the presentation in one run, straight into `site/src/pictures`:
 *
 *   pnpm build && pnpm preview --port 4395 --strictPort      (in another terminal)
 *   node site/scripts/shots.mjs http://127.0.0.1:4395/       all of them
 *   node site/scripts/shots.mjs http://127.0.0.1:4395/ studio | phone | instrument | <names…>
 *   pnpm build                                                the page with the new pictures
 *
 * The studio is photographed as it is, with its demo song: 1440 x 900 at 1.5 for a wide screen, 390 x 844 at 2 for a phone. The
 * instrument is drawn by the camera of the page itself (`about.html?pose=…`), on nothing, so its stills match the moving one. A step
 * that cannot be done stops the run. No graphics card is needed.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { SCENES } from '../src/story.ts'

const [base, ...only] = process.argv.slice(2)
if (!base) throw new Error('Say where the studio runs, for example http://127.0.0.1:4395/')
const sharp = createRequire(createRequire(import.meta.url).resolve('astro'))('sharp')
const out = fileURLToPath(new URL('../src/pictures/', import.meta.url)), leaves = fileURLToPath(new URL('../src/styles/out.css', import.meta.url))
const browser = await chromium.launch({ args: ['--mute-audio'] })
const wants = (group, name) => !only.length || only.includes(group) || only.includes(name)

/** Takes what is on the page. */
async function save(page, name) {
  // The first sound is followed by a question whether it was heard. It is answered, and its place is free again.
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Done')?.click())
  await page.getByRole('button', { name: 'Done', exact: true }).waitFor({ state: 'detached', timeout: 15_000 })
  await store(await page.screenshot({ timeout: 120_000 }), name, 86)
}
async function store(png, name, quality) {
  const file = `${out}${name}.webp`
  await sharp(png).webp({ quality, alphaQuality: 92, effort: 6, smartSubsample: true }).toFile(file)
  const { width, height } = await sharp(file).metadata()
  console.log(`${name}.webp`, `${width} x ${height}`, `${Math.round(readFileSync(file).length / 1024)} kB`)
}
/** Writes where the line of the page meets a picture, next to the picture itself. */
function note(name, value) {
  const css = readFileSync(leaves, 'utf8'), now = css.replace(new RegExp(`--${name}: [^;]*;`), `--${name}: ${value};`)
  if (!now.includes(`--${name}: ${value};`)) throw new Error(`There is no place for ${name} in ${leaves}.`)
  writeFileSync(leaves, now)
}
/** Tells the page that a graphics card draws, and that every frame came in time, so that it draws as finely as it can. */
const fine = () => {
  const gl = WebGL2RenderingContext.prototype, ask = gl.getParameter
  gl.getParameter = function (p) { return p === 0x9246 || p === gl.RENDERER ? 'picture' : ask.call(this, p) }
  const real = window.requestAnimationFrame.bind(window)
  let at = 0, shown = 0
  window.requestAnimationFrame = (f) => real((t) => { if (t !== at) { at = t; shown += 16 } f(shown) })
}
/** Two connected devices that do not exist. No real one is asked for. */
const devices = () => {
  const inputs = new Map(), outputs = new Map()
  for (const [id, name] of [['keys', 'Studio Keys 61'], ['pads', 'Pad Controller']]) {
    inputs.set(id, { id, name, manufacturer: 'Example', state: 'connected', onmidimessage: null })
    outputs.set(`${id}-out`, { id: `${id}-out`, name, manufacturer: 'Example', state: 'connected', send() {} })
  }
  navigator.requestMIDIAccess = async () => ({ inputs, outputs, onstatechange: null })
  window.send = (id, ...d) => inputs.get(id)?.onmidimessage?.({ data: Uint8Array.from(d), timeStamp: performance.now() })
}

/** The studio with its demo song, sound on. It opens on Play. */
async function open(phone, before) {
  const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: phone ? 2 : 1.5, reducedMotion: 'reduce', ...(phone ? { isMobile: true, hasTouch: true } : {}) })
  const page = await context.newPage()
  page.on('pageerror', (e) => { throw new Error(`The studio reports: ${e.message}`) })
  if (before) await page.addInitScript(before)
  await page.goto(new URL('#demo', base).href)
  await page.getByRole('button', { name: 'Turn on sound' }).first().click()
  await page.waitForTimeout(1500)
  await page.waitForTimeout(900)
  return page
}
const press = (page, name) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click()
/** Goes to a place on the line. A phone reaches Cables from the places of the sound. */
async function go(page, name, phone) {
  const places = page.getByRole('navigation', { name: 'Places' })
  if (phone && name === 'Cables') { await places.getByRole('button', { name: 'Source', exact: true }).click(); await press(page, 'Cables') } else await places.getByRole('button', { name, exact: true }).click()
  await page.waitForTimeout(900)
}
/** Takes the picture while a chord sounds, so that displays and meters show real sound. */
async function sounding(page, take) {
  await page.evaluate(() => document.activeElement?.blur())
  for (const k of ['a', 'd', 'g']) await page.keyboard.down(k)
  await page.waitForTimeout(700)
  await take()
  for (const k of ['a', 'd', 'g']) await page.keyboard.up(k)
}
const quiet = async (page) => { for (const b of await page.locator('.notices button[aria-label]').all()) if (await b.isVisible()) await b.click() }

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

const PLACES = { sequence: 'Notes', shape: 'Tone', mix: 'Mix', song: 'Song', patch: 'Cables' }
async function studio(phone) {
  const pre = phone ? 'phone-' : 'ui-', group = phone ? 'phone' : 'studio', want = (n) => wants(group, pre + n)
  if (want('perform')) {
    // The only place with the instrument in 3D, drawn as finely as it can be. Without a graphics card that holds back everything else on the page.
    const page = await open(phone, fine)
    if (!phone) { await page.locator('.stage-gl canvas').waitFor({ timeout: 60_000 }); await page.waitForTimeout(9000) }
    await sounding(page, () => save(page, `${pre}perform`))
    // The line of the page ends at the first instrument in this picture.
    note(phone ? 'tall-in' : 'wide-in', (await page.locator('.voices .line-row').first().evaluate((e) => { const b = e.getBoundingClientRect(); return (b.top + b.height / 2) / innerHeight })).toFixed(4))
    await page.context().close()
  }
  if (Object.keys(PLACES).some(want)) {
    const page = await open(phone)
    for (const [id, name] of Object.entries(PLACES)) if (want(id)) {
      await go(page, name, phone)
      if (id === 'mix') { const keys = page.getByLabel('Transport', { exact: true }); await keys.getByRole('button', { name: 'Play', exact: true }).click(); await page.waitForTimeout(12_000); await save(page, pre + id); await keys.getByRole('button', { name: 'Stop', exact: true }).click() } else if (id === 'shape') await sounding(page, () => save(page, pre + id)); else await save(page, pre + id)
    }
    await page.context().close()
  }
  if (want('sampler')) {
    const page = await open(phone)
    await press(page, 'Menu')
    await press(page, 'Samples')
    await page.locator('input[type=file][aria-label="Import audio"]').last().setInputFiles({ name: 'Drum loop.wav', mimeType: 'audio/wav', buffer: loop() })
    await page.getByRole('button', { name: /^Edit and cut/ }).first().click({ timeout: 30_000 })
    await page.getByRole('button', { name: 'Slices', exact: true }).or(page.getByRole('tab', { name: 'Slices' })).first().click()
    await page.waitForTimeout(1500)
    await quiet(page)
    await page.waitForTimeout(500)
    await save(page, `${pre}sampler`)
    await page.context().close()
  }
  if (want('midi') || want('export')) {
    const page = await open(phone, devices)
    if (want('midi')) {
      await press(page, 'Menu')
      await page.getByRole('button', { name: 'MIDI' }).filter({ visible: true }).last().click()
      await press(page, 'Connect MIDI')
      await page.waitForTimeout(600)
      await quiet(page)
      await page.evaluate(() => { window.send('pads', 0xb0, 21, 88); window.send('keys', 0x90, 64, 96) })
      await page.waitForTimeout(300)
      await save(page, `${pre}midi`)
      await page.evaluate(() => window.send('keys', 0x80, 64, 0))
      await press(page, 'Close')
    }
    if (want('export')) {
      await press(page, 'Menu')
      await press(page, 'Export and record')
      await page.waitForTimeout(600)
      await save(page, `${pre}export`)
    }
    await page.context().close()
  }
}

/** Every view of the instrument, as large as it is shown on a wide screen of double density. */
async function instrument() {
  for (const { id, ratio: [w, h] } of SCENES) if (wants('instrument', id)) {
    const context = await browser.newContext({ viewport: { width: w / 2, height: h / 2 }, deviceScaleFactor: w > 1200 ? 2.4 : 2.6 }), page = await context.newPage()
    await page.addInitScript(fine)
    await page.goto(new URL(`about.html?pose=${id}`, base).href)
    await page.waitForFunction((x) => document.documentElement.dataset.posed === x, id, { timeout: 180_000 })
    await store(Buffer.from((await page.evaluate(() => window.draw())).split(',')[1], 'base64'), id, 84)
    // Where the line of the page leaves the instrument: the end of the output on the panel.
    if (id.startsWith('hero')) {
      const [x, y] = JSON.parse(await page.evaluate(() => document.documentElement.dataset.out)), name = id === 'hero' ? 'wide' : 'tall'
      note(`${name}-x`, `${(x * 100).toFixed(2)}%`)
      note(`${name}-y`, `${(y * 100).toFixed(2)}%`)
    }
    await context.close()
  }
}

try {
  await instrument()
  await studio(false)
  await studio(true)
} finally {
  await browser.close()
}
