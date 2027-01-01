/**
 * Measures the built app in Chrome: loading, frame times, long stalls, audio dropouts and memory while the demo song plays, a knob turns, the camera moves
 * and notes are played. Run `pnpm preview` first (or set SYNTH_URL), then `node scripts/measure-app.mjs [seconds of load]`. See check-3d.mjs for WSL.
 */
import { readFileSync } from 'node:fs'
import { SITE, chrome, gpu } from './lib-browser.mjs'

const seconds = Number(process.argv[2] ?? 20)
const browser = await chrome(['--enable-blink-features=AudioContextPlayoutStats,AudioContextPlaybackStats', '--enable-precise-memory-info', '--js-flags=--expose-gc'])
const faults = []
const quantile = (list, q) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))] ?? 0
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && faults.push(m.text().slice(0, 300)))
  page.on('pageerror', (e) => faults.push(String(e.stack).slice(0, 600)))
  await page.addInitScript(() => {
    const Real = window.AudioContext
    window.AudioContext = class extends Real { constructor(...a) { super(...a); window.ctx = this } }
  })
  // The keys of the camera stand behind VIEW, so they are pressed where they are.
  const press = (name) => page.evaluate((name) => [...document.querySelectorAll('.cam button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent).startsWith(name)).click(), name)
  const start = Date.now()
  await page.goto(`${SITE}#demo`)
  await page.locator('button.go').waitFor()
  const ui = Date.now() - start
  await page.locator('.cam').waitFor({ state: 'attached', timeout: 60000 })
  const full = Date.now() - start
  const load = await page.evaluate(() => {
    const r = [...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
    const model = r.find((x) => x.name.endsWith('.glb')), paint = performance.getEntriesByName('first-contentful-paint')[0]
    return { files: r.length, kB: Math.round(r.reduce((n, x) => n + (x.encodedBodySize || 0), 0) / 1000), model: model && `${Math.round(model.encodedBodySize / 1000)} kB in ${Math.round(model.duration)} ms`, firstPaint: Math.round(paint?.startTime ?? 0) }
  })
  console.log(SITE, await gpu(page))
  console.log('loading', { interfaceMs: ui, instrumentMs: full, ...load })
  const cdp = await page.context().newCDPSession(page)
  const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); return +(await page.evaluate(() => performance.memory.usedJSHeapSize / 1e6)).toFixed(1) }
  await page.waitForTimeout(1000)
  const watch = () => page.evaluate(() => {
    // Each watch writes to its own list and ends when another begins, or every frame would be counted twice.
    const mine = window.gaps = []
    let last = performance.now()
    const f = (t) => { if (window.gaps !== mine) return; mine.push(t - last); last = t; requestAnimationFrame(f) }
    requestAnimationFrame((t) => { last = t; requestAnimationFrame(f) })
  })
  const frames = async (what) => {
    const g = await page.evaluate(() => { const g = window.gaps; window.gaps = null; return g })
    console.log(what, { frames: g.length, medianMs: +quantile(g, 0.5).toFixed(1), p95Ms: +quantile(g, 0.95).toFixed(1), p99Ms: +quantile(g, 0.99).toFixed(1), worstMs: Math.round(Math.max(...g)), over50ms: g.filter((x) => x > 50).length })
  }
  await watch()
  // When the audio output first moves, and when gaps happen in it.
  await page.evaluate(() => {
    const t0 = performance.now(), seen = window.gapsInSound = []
    let last = ''
    const id = setInterval(() => {
      const c = window.ctx, s = c?.playbackStats ?? c?.playoutStats, now = c ? `${c.state} ${s?.underrunEvents} ${Math.round((s?.underrunDuration ?? 0) * 1000)} ms` : 'no audio yet'
      if (now !== last) seen.push(`${Math.round(performance.now() - t0)}: ${last = now}, bar ${document.querySelector('.pos')?.textContent}`)
      if (performance.now() - t0 > 3000) clearInterval(id)
    }, 25)
  })
  await page.locator('button.go').click()
  await page.waitForTimeout(3100)
  console.log('start of the sound', await page.evaluate(() => window.gapsInSound))
  await frames('first three seconds after play')
  const stats = () => page.evaluate(() => { const c = window.ctx, s = c.playbackStats ?? c.playoutStats; return s ? JSON.parse(JSON.stringify(s.toJSON?.() ?? s)) : null })
  // Where the cutoff knob is: the middle of the points where the picture names it.
  const knob = await page.evaluate(async () => {
    const c = document.querySelector('.stage-gl canvas'), r = c.getBoundingClientRect(), at = [0, 0, 0]
    for (let y = r.top + 4; y < r.bottom; y += 7) {
      for (let x = r.left + 4; x < r.right; x += 7) {
        c.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, pointerType: 'mouse', pointerId: 1, bubbles: true }))
        await null
        await null
        if (document.querySelector('.readout')?.textContent.startsWith('Filter, Cutoff:')) { at[0] += x; at[1] += y; at[2]++ }
      }
      await new Promise((go) => setTimeout(go))
    }
    return { x: at[0] / at[2], y: at[1] / at[2], points: at[2], picture: `${c.width} x ${c.height} pixels for ${Math.round(r.width)} x ${Math.round(r.height)}` }
  })
  // Looked for only now, because the hint above the picture goes with the first Play and the picture grows.
  if (!knob.points) throw new Error('the cutoff knob was not found in the picture')
  console.log('cutoff knob', knob)
  const heap0 = await heap(), s0 = await stats()
  await watch()
  const until = Date.now() + seconds * 1000
  const box = await page.locator('.stage-gl canvas').boundingBox()
  let turn = 0
  const values = new Set(), missed = []
  while (Date.now() < until) {
    // Cutoff, then the camera from an empty corner, then a chord on the letter keys.
    await page.mouse.move(knob.x, knob.y)
    await page.mouse.down()
    for (let i = 0; i < 24; i++) await page.mouse.move(knob.x, knob.y + 40 * Math.sin((i + turn) / 4))
    const said = await page.evaluate(() => document.querySelector('.readout')?.textContent ?? '')
    await page.mouse.up()
    // Turning the camera there and back hundreds of times moves it a little in the end. Set right, the knob must be found again.
    if (said.startsWith('Filter, Cutoff:')) values.add(said)
    else { missed.push(`round ${turn}: ${said || 'nothing'}`); await press('Reset the camera'); await page.waitForTimeout(900) }
    await page.mouse.move(box.x + 20, box.y + box.height - 30)
    await page.mouse.down()
    for (let i = 0; i < 24; i++) await page.mouse.move(box.x + 20 + 80 * Math.sin(((i + 1) / 24) * Math.PI * 2), box.y + box.height - 30)
    await page.mouse.up()
    // The camera comes to rest within half a second. Before that the knob is not under the pointer.
    for (const k of ['a', 'd', 'g']) await page.keyboard.down(k)
    await page.waitForTimeout(600)
    for (const k of ['a', 'd', 'g']) await page.keyboard.up(k)
    turn++
  }
  await frames(`${seconds} s of song, knob, camera and keys together`)
  console.log('rounds', turn, 'cutoff read', [...values].slice(0, 4), 'missed', missed.slice(0, 6))
  if (values.size < 3 || missed.length > 1 + turn / 50) throw new Error('the cutoff knob did not turn all the time')
  const latency = await page.evaluate(async () => {
    // From an input event to the next drawn frame.
    const c = document.querySelector('.stage-gl canvas'), t = []
    for (let i = 0; i < 30; i++) { const a = performance.now(); c.dispatchEvent(new PointerEvent('pointermove', { clientX: 300 + i * 9, clientY: 400, pointerType: 'mouse', pointerId: 1, bubbles: true })); await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok))); t.push(performance.now() - a) }
    return t
  })
  console.log('pointer to drawn frame', { medianMs: +quantile(latency, 0.5).toFixed(1), p95Ms: +quantile(latency, 0.95).toFixed(1) })
  const audio = await page.evaluate(() => ({ rate: window.ctx.sampleRate, baseMs: +(window.ctx.baseLatency * 1000).toFixed(1), outputMs: +(window.ctx.outputLatency * 1000).toFixed(1) }))
  console.log('audio', audio, 'before', s0, 'after', await stats())
  await press('Look inside')
  await page.waitForTimeout(1500)
  console.log('engine', (await page.locator('.stats dt, .stats dd').allTextContents()).join(' '))
  console.log('memory', { startMB: heap0, endMB: await heap() })
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Export and record' }).click()
  const began = Date.now(), file = page.waitForEvent('download', { timeout: 60000 })
  await page.getByRole('button', { name: 'Export WAV' }).click()
  const got = await file, took = Date.now() - began, wav = readFileSync(await got.path())
  console.log('WAV export', { name: got.suggestedFilename(), seconds: +(took / 1000).toFixed(1), songSeconds: +((wav.length - 44) / wav.readUInt32LE(28)).toFixed(1) })
  console.log('page errors', faults.length ? faults : 'none')
} finally {
  await browser.close()
}
