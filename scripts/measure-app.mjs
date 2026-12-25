/**
 * Measures the built app in Chrome: loading, frame times, long stalls, audio dropouts and memory while the demo song plays, a knob turns, the camera moves
 * and notes are played. Run `pnpm preview` first (or set SYNTH_URL), then `node scripts/measure-app.mjs [seconds of load]`. See check-3d.mjs for WSL.
 */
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
  const start = Date.now()
  await page.goto(SITE)
  await page.getByRole('button', { name: 'Play', exact: true }).waitFor()
  const ui = Date.now() - start
  await page.locator('.cam').waitFor({ timeout: 60000 })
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
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.waitForTimeout(3000)
  await frames('first three seconds after play')
  const stats = () => page.evaluate(() => { const c = window.ctx, s = c.playbackStats ?? c.playoutStats; return s ? JSON.parse(JSON.stringify(s.toJSON?.() ?? s)) : null })
  const heap0 = await heap(), s0 = await stats()
  await watch()
  const until = Date.now() + seconds * 1000
  const box = await page.locator('.stage-gl canvas').boundingBox()
  let turn = 0
  while (Date.now() < until) {
    // Cutoff, then the camera from an empty corner, then a chord on the letter keys.
    await page.mouse.move(340, 291)
    await page.mouse.down()
    for (let i = 0; i < 24; i++) await page.mouse.move(340, 291 + 40 * Math.sin((i + turn) / 4))
    await page.mouse.up()
    await page.mouse.move(box.x + 20, box.y + box.height - 30)
    await page.mouse.down()
    for (let i = 0; i < 24; i++) await page.mouse.move(box.x + 20 + 80 * Math.sin((i / 24) * Math.PI * 2), box.y + box.height - 30)
    await page.mouse.up()
    for (const k of ['a', 'd', 'g']) await page.keyboard.down(k)
    await page.waitForTimeout(180)
    for (const k of ['a', 'd', 'g']) await page.keyboard.up(k)
    turn++
  }
  await frames(`${seconds} s of song, knob, camera and keys together`)
  const latency = await page.evaluate(async () => {
    // From an input event to the next drawn frame.
    const c = document.querySelector('.stage-gl canvas'), t = []
    for (let i = 0; i < 30; i++) { const a = performance.now(); c.dispatchEvent(new PointerEvent('pointermove', { clientX: 300 + i * 9, clientY: 400, pointerType: 'mouse', pointerId: 1, bubbles: true })); await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok))); t.push(performance.now() - a) }
    return t
  })
  console.log('pointer to drawn frame', { medianMs: +quantile(latency, 0.5).toFixed(1), p95Ms: +quantile(latency, 0.95).toFixed(1) })
  const audio = await page.evaluate(() => ({ rate: window.ctx.sampleRate, baseMs: +(window.ctx.baseLatency * 1000).toFixed(1), outputMs: +(window.ctx.outputLatency * 1000).toFixed(1) }))
  console.log('audio', audio, 'before', s0, 'after', await stats())
  await page.getByRole('button', { name: 'Look inside' }).click()
  await page.waitForTimeout(1500)
  console.log('engine', (await page.locator('.stats').innerText()).replace(/\n+/g, ' '))
  console.log('memory', { startMB: heap0, endMB: await heap() })
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Export and record' }).click()
  const began = Date.now(), file = page.waitForEvent('download', { timeout: 60000 })
  await page.getByRole('button', { name: 'Export WAV' }).click()
  await file
  console.log('WAV export of the demo song', { seconds: +((Date.now() - began) / 1000).toFixed(1) })
  console.log('page errors', faults.length ? faults : 'none')
} finally {
  await browser.close()
}
