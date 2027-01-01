/**
 * Plays the 3D instrument with a real mouse: every control and jack must be reachable, and knobs, faders, cables, keys, steps, wheels and buttons must
 * work and be seen to move. Exits with an error if one does not. Build and run `pnpm preview` first, then `node scripts/check-3d.mjs [picture folder]`.
 * In WSL, headless Chrome only gets the real GPU when Windows' own Node starts it, from /mnt/c:
 *   "/mnt/c/Program Files/nodejs/node.exe" '\\wsl.localhost\<distro>\<path to this file>'
 */
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { SITE, chrome, gpu } from './lib-browser.mjs'

const out = process.argv[2] ?? `${tmpdir()}/synth01-shots`
mkdirSync(out, { recursive: true })
/** Deck parts have no name under the pointer. These are their places when the whole instrument is in sight, from the middle of the picture, in heights of the picture. */
const DECK = { key: [-0.566, 0.372], step: [-0.529, 0.151], bend: [-0.841, 0.264], mod: [-0.692, 0.264], play: [-0.866, 0.362] }
let failed = 0
const check = (what, ok, detail = '') => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', what, detail) }
const faults = [], browser = await chrome()
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().includes('GPU stall due to ReadPixels') && faults.push(m.text().slice(0, 300)))
  page.on('pageerror', (e) => faults.push(String(e.stack).slice(0, 600)))
  await page.goto(`${SITE}#demo`)
  await page.locator('.poster').waitFor({ state: 'detached', timeout: 60000 })
  console.log(SITE, await gpu(page))
  /** One of the stations along the bottom of the page. */
  const mode = async (name) => { await page.locator('.stations').getByRole('button', { name, exact: true }).click(); await page.waitForTimeout(1300) }
  /** Sweeps the pointer over the picture and keeps the middle and size of every named target. */
  const scan = () => page.evaluate(async () => {
    const c = document.querySelector('.stage-gl canvas'), r = c.getBoundingClientRect(), found = {}
    for (let y = r.top + 4; y < r.bottom; y += 5) {
      for (let x = r.left + 4; x < r.right; x += 5) {
        c.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, pointerType: 'mouse', pointerId: 1, bubbles: true }))
        await null
        await null
        const t = document.querySelector('.readout')?.textContent
        if (!t) continue
        const e = (found[/put\)$/.test(t) ? t : t.slice(0, t.lastIndexOf(':'))] ??= [0, 0, 0])
        e[0] += x
        e[1] += y
        e[2]++
      }
      await new Promise((go) => setTimeout(go))
    }
    return Object.fromEntries(Object.entries(found).map(([k, [x, y, n]]) => [k, [x / n, y / n, n * 25]]))
  })
  const jack = (k) => /put\)$/.test(k)
  // The sound goes on first: its notice takes room from the picture until it is gone.
  await page.getByRole('button', { name: 'Turn on sound' }).click()
  await page.getByRole('button', { name: 'Done', exact: true }).click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(1500)
  // PLAY looks straight at the panel: whatever can be turned or plugged is in this one picture.
  const map = await scan()
  {
    const names = Object.keys(map), smallest = names.reduce((a, b) => (map[a][2] < map[b][2] ? a : b))
    check('every control and jack can be reached', names.filter((k) => !jack(k)).length === 98 && names.filter(jack).length === 68, `${names.filter((k) => !jack(k)).length} controls, ${names.filter(jack).length} jacks, smallest ${smallest} with ${map[smallest][2]} px²`)
  }
  const place = (...words) => { const k = Object.keys(map).find((n) => words.every((w) => n.includes(w)) && jack(n) === words.some((w) => w.endsWith('put)'))); if (!k) throw new Error(`nothing called ${words}`); return map[k] }
  const drag = async ([x, y], [u, v]) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move((x + u) / 2, (y + v) / 2, { steps: 6 }); await page.mouse.move(u, v, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(150) }
  const read = async ([x, y]) => { await page.mouse.move(5, 300); await page.mouse.move(x, y); await page.waitForTimeout(80); return page.locator('.readout').textContent() }
  const picture = ([x, y], w = 50, h = 90) => page.screenshot({ clip: { x: x - w / 2, y: y - h / 2, width: w, height: h } })
  for (const [name, by] of [['Filter, Cutoff', 60], ['Filter, Resonance', -60], ['Mixer, Oscillator B', -50]]) {
    const at = place(name), was = await read(at), seen = await picture(at)
    await drag(at, [at[0], at[1] + by])
    const now = await read(at)
    check(`${name} turns`, was !== now && !seen.equals(await picture(at)), `${was.split(': ')[1]} to ${now.split(': ')[1]}`)
  }
  /** In CABLES a socket names where its cable comes from; a built-in wire is not a cable. */
  const cables = async () => { await mode('Cables'); const n = await page.locator('button[aria-label*=", from "]:not([aria-label*="built in"])').count(); await mode('Play'); return n }
  const before = await cables()
  await page.waitForTimeout(600)
  await drag(place('LFO 2', '(output)'), place('Oscillator A', 'FM', '(input)'))
  const after = await cables()
  check('dragging between two jacks plugs a cable', after === before + 1, `${before} to ${after}`)
  await page.screenshot({ path: `${out}/patched.png` })
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await page.getByLabel('Look at').selectOption({ label: 'Whole instrument' })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(1800)
  const AT = await page.evaluate((deck) => { const r = document.querySelector('.stage-gl canvas').getBoundingClientRect(); return Object.fromEntries(Object.entries(deck).map(([k, [x, y]]) => [k, [r.left + r.width / 2 + x * r.height, r.top + r.height / 2 + y * r.height]])) }, DECK)
  await page.screenshot({ path: `${out}/whole.png` })
  const key = await picture(AT.key, 90, 110), meter = () => page.locator('.meter').first().evaluate((e) => e.outerHTML), quiet = await meter()
  await page.mouse.move(...AT.key)
  await page.mouse.down()
  let loud = false
  for (let i = 0; i < 20 && !loud; i++) { await page.waitForTimeout(200); loud = (await meter()) !== quiet }
  check('a held key goes down and sounds', loud && !key.equals(await picture(AT.key, 90, 110)), `meter ${loud ? 'moves' : 'still'}`)
  await page.mouse.up()
  const step = await picture(AT.step, 40, 30)
  await page.mouse.click(...AT.step)
  await page.waitForTimeout(400)
  await page.mouse.move(5, 300)
  check('a step button writes a step and lights its lamp', !step.equals(await picture(AT.step, 40, 30)))
  for (const name of ['bend', 'mod']) {
    const [x, y] = AT[name], slider = page.getByRole('slider', { name: name === 'bend' ? 'Bend' : 'Mod wheel' }), rest = await slider.inputValue()
    const still = await picture(AT[name])
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y - 60, { steps: 5 })
    await page.waitForTimeout(150)
    const held = await slider.inputValue(), turned = !still.equals(await picture(AT[name]))
    await page.mouse.up()
    await page.waitForTimeout(700)
    const end = await slider.inputValue()
    check(`the ${name} wheel turns and ${name === 'bend' ? 'springs back' : 'stays'}`, turned && held !== rest && (name === 'bend' ? end === rest : end === held), `${rest}, ${held}, ${end}`)
  }
  const clock = () => page.locator('.meter').first().evaluate((e) => e.closest('.machine').textContent), stood = await clock()
  await page.mouse.click(...AT.play)
  await page.waitForTimeout(2500)
  check('the play button starts the song', (await clock()) !== stood)
  await page.screenshot({ path: `${out}/playing.png` })
  check('the console stays clean', !faults.length, faults.join('\n'))
} finally {
  await browser.close()
}
process.exitCode = failed ? 1 : 0
