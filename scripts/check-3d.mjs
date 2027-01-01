/**
 * Plays the 3D instrument with a real mouse: every control and jack must be reachable, and knobs, faders, cables, keys, steps, wheels and buttons must
 * work and be seen to move. Exits with an error if one does not. Build and run `pnpm preview` first, then `node scripts/check-3d.mjs [picture folder]`.
 * In WSL, headless Chrome only gets the real GPU when Windows' own Node starts it, from /mnt/c:
 *   "/mnt/c/Program Files/nodejs/node.exe" '\\wsl.localhost\<distro>\<path to this file>'
 */
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { SITE, chrome, gpu, open } from './lib-browser.mjs'

const out = process.argv[2] ?? `${tmpdir()}/synth01-shots`
mkdirSync(out, { recursive: true })
/** Deck parts have no name under the pointer. These are their places in the opening view, from the middle of the picture, in heights of the picture. */
const DECK = { key: [-0.311, 0.251], step: [-0.463, 0.099], bend: [-0.701, 0.251], mod: [-0.579, 0.236], play: [-0.694, 0.126] }
let failed = 0
const check = (what, ok, detail = '') => { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', what, detail) }
const faults = [], browser = await chrome()
try {
  const page = await open(browser, faults)
  console.log(SITE, await gpu(page))
  const mode = async (name) => { await page.getByRole('button', { name, exact: true }).click(); await page.waitForTimeout(1300) }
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
  let map = {}
  // The sound goes on first: its notice takes room from the picture until it is gone.
  await page.getByRole('button', { name: 'Turn on sound' }).click()
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await page.waitForTimeout(1500)
  const AT = await page.evaluate((deck) => { const r = document.querySelector('.stage-gl canvas').getBoundingClientRect(); return Object.fromEntries(Object.entries(deck).map(([k, [x, y]]) => [k, [r.left + r.width / 2 + x * r.height, r.top + r.height / 2 + y * r.height]])) }, DECK)
  for (const name of ['Patch', 'Perform']) {
    await mode(name)
    if (name === 'Patch') await mode('Panel')
    map = await scan()
    const names = Object.keys(map), smallest = names.reduce((a, b) => (map[a][2] < map[b][2] ? a : b))
    check(`${name}: every control and jack can be reached`, names.filter((k) => !jack(k)).length === 98 && names.filter(jack).length === 68, `${names.filter((k) => !jack(k)).length} controls, ${names.filter(jack).length} jacks, smallest ${smallest} with ${map[smallest][2]} px²`)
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
  const cables = async () => { await mode('Patch'); const n = await page.getByRole('region', { name: 'Patch cables' }).getByRole('listitem').count(); await mode('Perform'); return n }
  const before = await cables()
  await drag(place('LFO 2', '(output)'), place('Oscillator A', 'FM', '(input)'))
  const after = await cables()
  check('dragging between two jacks plugs a cable', after === before + 1, `${before} to ${after}`)
  await page.screenshot({ path: `${out}/patched.png` })
  const key = await picture(AT.key, 90, 160)
  await page.mouse.move(...AT.key)
  await page.mouse.down()
  const lights = () => page.evaluate(() => Number(document.querySelector('.meter canvas').dataset.level))
  let lit = 0
  for (let i = 0; i < 20 && lit <= 0.004; i++) { await page.waitForTimeout(200); lit = await lights() }
  check('a held key goes down and sounds', lit > 0.004 && !key.equals(await picture(AT.key, 90, 160)), `meter at ${lit}`)
  await page.mouse.up()
  const steps = async () => { await mode('Sequence'); const n = await page.locator('.step:is([data-on="1"], [data-on="2"])').count(); await mode('Perform'); return n }
  const n0 = await steps()
  await page.mouse.click(...AT.step)
  const n1 = await steps()
  check('a step button writes a step', n1 !== n0, `${n0} to ${n1}`)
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
  await page.mouse.click(...AT.play)
  await page.waitForTimeout(1500)
  check('the play button starts the song', (await page.locator('.pos').textContent()) !== '1.1', await page.locator('.pos').textContent())
  await page.screenshot({ path: `${out}/playing.png` })
  check('the console stays clean', !faults.length, faults.join('\n'))
} finally {
  await browser.close()
}
process.exitCode = failed ? 1 : 0
