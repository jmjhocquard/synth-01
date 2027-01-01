/**
 * Five kinds of device, and one truth for hardware, page, 3D and sound. Every device here is simulated, and no number belongs to a maker: they are made up.
 */
import type { Page } from '@playwright/test'
import { cap, expect, lead, lookAt, openFlat, ready3d, test, turnOn } from './app.ts'
import { engineEar, fakeMidi, sceneEye } from './midi-fake.ts'

const ON = 0x90, OFF = 0x80, CC = 0xb0
const light = (page: Page) => page.locator('.midi-light')
/** Opens the demo song with devices that the browser allows already, and with the sound on. `flat`: without the 3D picture, which is drawn by the processor in a test browser and holds up everything else; for what is not about the picture. */
async function studio(page: Page, devices: Record<string, string>, settings: Record<string, unknown> = {}, flat = false) {
  const midi = await fakeMidi(page, devices, true), ear = await engineEar(page), eye = await sceneEye(page)
  if (flat) await openFlat(page)
  else { await page.goto('./#demo'); await ready3d(page) }
  await light(page).click()
  await page.getByRole('button', { name: 'Connect MIDI' }).click()
  if (Object.keys(settings).length) {
    await page.getByRole('dialog').getByRole('button', { name: 'Controllers', exact: true }).click()
    await page.getByRole('dialog').locator('input[type=file][aria-label="Open MIDI settings"]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'synth-01-midi', version: 1, ...settings })) })
    await expect(page.locator('.notice').filter({ hasText: 'Opened:' })).toBeVisible()
  }
  await page.keyboard.press('Escape')
  await turnOn(page)
  return { midi, ear, eye }
}
const none = (ear: { held: () => Promise<number> }) => expect.poll(ear.held, { message: 'keys held by the engine' }).toBe(0)
const quick = (page: Page, name: string) => page.locator('.quick').getByRole('slider', { name, exact: true })
/** Waits until the 3D picture has come to rest, and notes where every part is. */
async function still(page: Page, eye: Awaited<ReturnType<typeof sceneEye>>) {
  await expect(async () => { await eye.mark(); await page.waitForTimeout(400); expect(await eye.moved()).toEqual([]) }).toPass({ timeout: 40000 })
}

test.describe('one truth', () => {
  test('a knob of a device, the mouse and the 3D picture move one and the same control', async ({ page }) => {
    test.slow()
    const { midi, ear, eye } = await studio(page, { k: 'Knobs' }, { mappings: [{ source: 'cc', number: 21, to: 'filter.cutoff', pickup: true }] })
    const dial = quick(page, 'Cutoff'), value = page.locator('.quick .dial-value').first(), at = async () => Number(await dial.inputValue())
    // The knob waits until it passes the control.
    await midi.send('k', CC, 21, 0)
    await page.waitForTimeout(200)
    const start = await at(), hz = await value.textContent()
    expect(start).toBeGreaterThan(0.1)
    await midi.send('k', CC, 21, 127)
    await expect.poll(at).toBe(1)
    await still(page, eye)
    // Hardware to everything else.
    await midi.send('k', CC, 21, 64)
    await expect.poll(at).toBeCloseTo(64 / 127, 2)
    await expect(value).not.toHaveText(hz!)
    const half = await value.textContent()
    await expect.poll(async () => (await eye.moved()).length).toBeGreaterThan(0)
    await page.waitForTimeout(600)
    const moved = await eye.moved(), part = moved[0].part
    // One knob, 270 degrees from end to end.
    for (const m of moved) { expect(m.turn).toBeCloseTo((1 - 64 / 127) * 270, 0); expect(m.shift).toBeLessThan(0.02) }
    const engine = await ear.param('filter.cutoff')
    // The mouse takes it from there: the same part turns, and the hardware knob has to come and fetch it.
    await still(page, eye)
    const box = (await page.locator('.quick .dial').first().boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3); await page.mouse.down(); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3 - 60, { steps: 6 }); await page.mouse.up()
    const hand = await at()
    expect(hand).toBeGreaterThan(64 / 127 + 0.05)
    await expect.poll(async () => (await eye.moved()).map((m) => m.part)).toContain(part)
    await expect.poll(() => ear.param('filter.cutoff')).toBeGreaterThan(engine)
    await midi.send('k', CC, 21, 66)
    await page.waitForTimeout(200)
    expect(await at()).toBe(hand)
    await midi.send('k', CC, 21, 127)
    await expect.poll(at).toBe(1)
    await midi.send('k', CC, 21, 64)
    await expect(value).toHaveText(half!)
    await expect.poll(() => ear.param('filter.cutoff')).toBeCloseTo(engine, 0)
    // The curve of the filter is a display of its own.
    await lead(page, 'Filter')
    const drawn = () => page.locator('.graph.pad').innerHTML(), before = await drawn()
    await midi.send('k', CC, 21, 20)
    await expect.poll(drawn).not.toBe(before)
  })

  test('a part turned in the 3D picture turns on the page, and the device has to fetch it', async ({ page }) => {
    test.slow()
    const { midi, ear } = await studio(page, { k: 'Knobs' }, { mappings: [{ source: 'cc', number: 21, to: 'filter.cutoff', pickup: true }] })
    await midi.send('k', CC, 21, 127); await midi.send('k', CC, 21, 0); await midi.send('k', CC, 21, 40)
    const dial = quick(page, 'Cutoff'), at = async () => Number(await dial.inputValue())
    await expect.poll(at).toBeCloseTo(40 / 127, 2)
    await lookAt(page, 'Filter')
    await page.waitForTimeout(2500)
    const box = (await page.locator('.stage-gl canvas').boundingBox())!
    let spot: [number, number] | null = null
    for (let y = 0.2; y < 0.85 && !spot; y += 0.04) for (let x = 0.15; x < 0.85 && !spot; x += 0.03) {
      await page.mouse.move(box.x + box.width * x, box.y + box.height * y)
      if (/cutoff/i.test((await page.locator('.readout').allTextContents())[0] ?? '')) spot = [box.x + box.width * x, box.y + box.height * y]
    }
    expect(spot, 'the cutoff in the 3D picture').not.toBeNull()
    await page.mouse.down(); await page.mouse.move(spot![0], spot![1] - 70, { steps: 8 }); await page.mouse.up()
    const hand = await at(), engine = await ear.param('filter.cutoff')
    expect(hand).toBeGreaterThan(40 / 127 + 0.05)
    await midi.send('k', CC, 21, 41)
    await page.waitForTimeout(200)
    expect(await at()).toBe(hand)
    await midi.send('k', CC, 21, 127)
    await expect.poll(at).toBe(1)
    await expect.poll(() => ear.param('filter.cutoff')).toBeGreaterThan(engine)
  })

  test('every note from 0 to 127 sounds and ends, and the keys of the picture go down with those they have', async ({ page }) => {
    test.slow()
    const { midi, ear, eye } = await studio(page, { k: 'Keys' })
    await still(page, eye)
    for (const n of [0, 21, 47, 48, 60, 84, 85, 108, 127]) {
      await ear.clear()
      await midi.send('k', ON, n, 100)
      await expect.poll(ear.held, { message: `note ${n}` }).toBe(1)
      expect((await ear.sent()).filter((m) => m.t === 'on').map((m) => m.note)).toEqual([n])
      // The picture has 37 keys, from C3 to C6.
      if (n >= 48 && n <= 84) await expect.poll(async () => (await eye.moved()).length, { message: `key ${n}` }).toBeGreaterThan(0)
      else { await page.waitForTimeout(250); expect(await eye.moved(), `no key for ${n}`).toEqual([]) }
      await midi.send('k', OFF, n, 0)
      await none(ear)
      await expect.poll(async () => (await eye.moved()).length).toBe(0)
    }
    // All of them at once, and let go in another order.
    await page.evaluate(() => { const { midi } = window as unknown as { midi: { send(id: string, ...d: number[]): void } }; for (let n = 0; n < 128; n++) midi.send('k', 0x90, n, 90); for (let n = 127; n >= 0; n--) midi.send('k', 0x80, n, 0) })
    await none(ear)
  })
})

test.describe('five devices, each connected, played, pulled out with keys down and plugged in again', () => {
  test('a plain keyboard with 25 keys: touch, octave, wheels, pedals', async ({ page }) => {
    const { midi, ear } = await studio(page, { k: 'Keys 25' }, {}, true)
    for (const n of [48, 52, 55]) await midi.send('k', ON, n, 90)
    await midi.send('k', CC, 64, 127); await midi.send('k', OFF, 48, 0); await midi.send('k', 0xe0, 0, 96); await midi.send('k', CC, 1, 80); await midi.send('k', CC, 11, 40)
    await expect.poll(ear.held).toBe(3)
    await midi.unplug('k')
    await none(ear)
    await expect(page.getByText('Keys 25 was unplugged.')).toBeVisible()
    await expect(light(page)).toHaveAttribute('data-state', 'alone')
    // The browser may give it another id.
    await midi.plug('k-new', 'Keys 25')
    await expect(light(page)).toHaveAccessibleName('MIDI: on, 1 device')
    await midi.send('k-new', ON, 60, 90)
    await expect.poll(ear.held).toBe(1)
    await midi.send('k-new', OFF, 60, 0)
    await none(ear)
    expect((await ear.sent()).filter((m) => m.t === 'bend').at(-1)?.value).toBe(0)
  })

  test('pads and eight endless knobs, in each of the three ways such knobs speak', async ({ page }) => {
    const { midi, ear } = await studio(page, { p: 'Pads and knobs' }, {}, true)
    const kinds = [[1, 127, 'Endless knob (1 up, 127 down)'], [65, 63, 'Endless knob (65 up, 63 down)'], [1, 65, 'Endless knob (1 up, 65 down)']] as const
    const controls = ['filter.cutoff', 'filter.res', 'filter.env', 'env1.release', 'delay.mix', 'reverb.mix', 'chorus.mix', 'osca.level']
    await light(page).click()
    const box = page.getByRole('dialog')
    await box.getByRole('button', { name: 'Controllers', exact: true }).click()
    const all = await box.getByLabel('Assign', { exact: true }).locator('option').evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value))
    const to = controls.map((c, i) => (all.includes(c) ? c : all.filter((x) => x.includes('.'))[i * 3 + 1]))
    for (const [i, id] of to.entries()) {
      const [up, down, name] = kinds[i % 3]
      await box.getByLabel('Assign', { exact: true }).selectOption(id)
      await box.getByRole('button', { name: 'Learn', exact: true }).click()
      await page.evaluate(({ i, up, down }) => new Promise<void>((done) => {
        const { midi } = window as unknown as { midi: { send(id: string, ...d: number[]): void } }, turn = [up, up, up, up, down, down, down, down]
        const go = () => { const v = turn.shift(); if (v === undefined) return done(); midi.send('p', 0xb0, 100 - 30 + i, v); setTimeout(go, 15) }
        go()
      }), { i, up, down })
      const row = page.locator('#controllers li').filter({ hasText: `CC ${70 + i}` })
      await row.locator('summary').click()
      await expect(row.getByLabel('Works as').locator('option:checked')).toHaveText(name)
      await row.locator('summary').click()
    }
    await page.keyboard.press('Escape')
    const from = await ear.param(to[0])
    for (let i = 0; i < 10; i++) await midi.send('p', CC, 70, 127)
    await expect.poll(() => ear.param(to[0])).not.toBe(from)
    for (const n of [36, 37, 38, 39]) await midi.send('p', ON | 9, n, 110)
    await expect.poll(ear.held).toBe(4)
    await midi.unplug('p', true)
    await none(ear)
    await midi.plug('p', 'Pads and knobs')
    await midi.send('p', ON | 9, 36, 110)
    await expect.poll(ear.held).toBe(1)
    await midi.send('p', ON | 9, 36, 0)
    await none(ear)
    const again = await ear.param(to[0])
    await midi.send('p', CC, 70, 1)
    await expect.poll(() => ear.param(to[0])).not.toBe(again)
  })

  test('a mixer: its faders ride on the mix at once, and its buttons run the song', async ({ page }) => {
    const row = (to: number, channel: number) => ({ id: to + 1, to, channel })
    const { midi, ear } = await studio(page, { m: 'Mixer' }, { routes: [0, 1, 2, 3].map((i) => row(i, i + 1)), mappings: [{ source: 'note', number: 94, to: 'do:play' }, { source: 'cc', number: 40, to: 'do:next-pattern' }] }, true)
    const faders = page.getByRole('region', { name: 'Instruments', exact: true }).getByRole('slider', { name: /^Level of/ }), saved = await faders.evaluateAll((x) => x.map((i) => (i as HTMLInputElement).value))
    await midi.send('m', ON, 94, 127); await midi.send('m', OFF, 94, 0)
    await expect(cap(page, 'Pause')).toBeVisible()
    const level = () => page.evaluate(() => Number(document.querySelector<HTMLCanvasElement>('.meter canvas')!.dataset.level ?? 0))
    await expect.poll(level, { intervals: [50] }).toBeGreaterThan(0.01)
    for (const ch of [0, 1, 2, 3]) await midi.send('m', CC | ch, 7, 0)
    await expect.poll(level, { intervals: [100] }).toBeLessThan(0.004)
    await page.waitForTimeout(700)
    expect(await level()).toBeLessThan(0.004)
    // The window says why it is quiet, and has the way back.
    await light(page).click()
    await expect(page.locator('#midi-inputs')).toContainText('Volume 0%')
    await page.getByRole('button', { name: 'Back to the saved mix' }).click()
    await expect(page.locator('#midi-inputs')).not.toContainText('Volume')
    await page.keyboard.press('Escape')
    await expect.poll(level, { intervals: [50] }).toBeGreaterThan(0.01)
    for (const ch of [0, 1, 2, 3]) await midi.send('m', CC | ch, 7, 0)
    await expect.poll(level, { intervals: [100] }).toBeLessThan(0.004)
    // The saved mix has not moved, and comes back when the mixer goes.
    expect(await faders.evaluateAll((x) => x.map((i) => (i as HTMLInputElement).value))).toEqual(saved)
    await midi.send('m', ON | 1, 40, 100)
    await midi.unplug('m')
    await expect.poll(level, { intervals: [50] }).toBeGreaterThan(0.01)
    await midi.plug('m', 'Mixer')
    await midi.send('m', CC, 7, 64)
    await midi.send('m', ON, 94, 127); await midi.send('m', OFF, 94, 0)
    await expect(cap(page, 'Play')).toBeVisible()
    await none(ear)
  })

  test('a controller with a channel for every finger (MPE) sets itself up, bends one note alone and lets go of all', async ({ page }) => {
    const { midi, ear } = await studio(page, { x: 'Surface' }, {}, true)
    // It says by itself that channels 2 to 16 are fingers.
    for (const m of [[CC, 101, 0], [CC, 100, 6], [CC, 6, 15]]) await midi.send('x', ...m)
    const down = async (id: string) => { for (const [f, n] of [60, 64, 67].entries()) { await midi.send(id, 0xe0 | (f + 1), 0, 64); await midi.send(id, ON | (f + 1), n, 100) } }
    await down('x')
    await expect.poll(ear.held).toBe(3)
    await ear.clear()
    await midi.send('x', 0xe2, 0, 80); await midi.send('x', 0xd2, 90); await midi.send('x', CC | 2, 74, 100)
    await expect.poll(async () => (await ear.sent()).filter((m) => m.t === 'touch').map((m) => m.note)).toEqual([64, 64, 64])
    await midi.unplug('x')
    await none(ear)
    await midi.plug('y', 'Surface')
    for (const m of [[CC, 101, 0], [CC, 100, 6], [CC, 6, 15]]) await midi.send('y', ...m)
    await down('y')
    await expect.poll(ear.held).toBe(3)
    for (const [f, n] of [60, 64, 67].entries()) await midi.send('y', OFF | (f + 1), n, 0)
    await none(ear)
  })

  test('a drum machine with a clock: the song follows, plays on when it is pulled out, and follows again', async ({ page }) => {
    test.slow()
    const { midi, ear } = await studio(page, { d: 'Drum machine' }, { clock: { from: 'd' }, devices: [{ id: 'd', name: 'Drum machine', maker: 'Fake' }] }, true)
    await midi.send('d', 0xfa)
    await midi.send('d', ON | 9, 36, 120); await midi.send('d', ON | 9, 42, 90)
    const run = midi.clock('d', 120, 10)
    await expect(light(page)).toContainText(/follows 1(19|20)\.\d/, { timeout: 6000 })
    await run
    await midi.unplug('d')
    await expect(light(page)).toContainText('clock lost')
    await expect(cap(page, 'Pause')).toBeVisible()
    await cap(page, 'Stop').click()
    await none(ear)
    await midi.plug('d2', 'Drum machine')
    await midi.send('d2', 0xfa)
    const again = midi.clock('d2', 100, 8)
    await expect(light(page)).toContainText(/follows (99|100)\.\d/, { timeout: 6000 })
    await again
    await midi.send('d2', 0xfc)
    await expect(cap(page, 'Play')).toBeVisible()
    await none(ear)
  })
})

test('a thousand messages a second for five seconds lose no end of a note', async ({ page }) => {
  test.slow()
  const { midi, ear } = await studio(page, { k: 'Keys', w: 'Wheels' }, {}, true)
  await ear.clear()
  // Of ten messages two begin a note, two end the notes begun before, and six are wheels, pressure and a fader.
  // A second device plays one note again and again at the same time.
  const other = midi.flood('w', 200, 5000, '[i % 2 ? 0x80 : 0x90, 100, 90]')
  const [sent, ms] = await midi.flood('k', 1000, 5000, '[[0x90, 36 + (i / 10 | 0) % 48, 90], [0xe0, i % 128, i % 128], [0xb0, 1, i % 128], [0xd0, i % 128], [0x80, 36 + (i / 10 | 0) % 48, 0], [0x91, 84 - (i / 10 | 0) % 48, 70], [0xb0, 7, 64 + i % 64], [0xb0, 11, 127], [0xe1, 0, 64], [0x91, 84 - (i / 10 | 0) % 48, 0]][i % 10]')
  expect(sent).toBe(5000)
  expect((await other)[0]).toBe(1000)
  await none(ear)
  const all = await ear.sent(), on = all.filter((m) => m.t === 'on').length, off = all.filter((m) => m.t === 'off').length
  console.log(`flood: ${sent} messages in ${Math.round(ms)} ms, ${on} notes begun and ${off} ended`)
  expect([on, off]).toEqual([1500, 1500])
  // And with a device pulled out in the middle of one.
  const second = midi.flood('k', 1000, 1500, '[0x90, i % 128, 90]')
  await page.waitForTimeout(600)
  await midi.unplug('k')
  await second
  await none(ear)
})

test('how long a message takes from the browser to the engine and to the page', async ({ page }) => {
  const { ear } = await studio(page, { k: 'Keys' }, { mappings: [{ source: 'cc', number: 21, to: 'filter.cutoff' }] }, true)
  await ear.clear()
  // Without the 3D picture, which a machine without a graphics card draws slowly.
  const times = await page.evaluate(async () => {
    const { midi, ear } = window as unknown as { midi: { send(id: string, ...d: number[]): void }; ear: { sent: { t: string; at: number }[] } }, out: Record<'note' | 'knob' | 'shown', number[]> = { note: [], knob: [], shown: [] }, text = () => document.querySelector('.quick .dial-value')!.textContent
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
    for (let i = 0; i < 60; i++) {
      let from = performance.now(), n = ear.sent.length
      midi.send('k', 0x90, 60, 90)
      out.note.push(ear.sent.slice(n).find((m) => m.t === 'on')!.at - from)
      midi.send('k', 0x80, 60, 0)
      await wait(20)
      const was = text()
      n = ear.sent.length
      from = performance.now()
      midi.send('k', 0xb0, 21, i % 2 ? 20 : 100)
      out.knob.push(ear.sent.slice(n).find((m) => m.t === 'param')!.at - from)
      while (text() === was && performance.now() - from < 1000) await new Promise((r) => requestAnimationFrame(r))
      out.shown.push(performance.now() - from)
      await wait(20)
    }
    const at = (x: number[], q: number) => [...x].sort((a, b) => a - b)[Math.floor(x.length * q)]
    return Object.fromEntries(Object.entries(out).map(([k, x]) => [k, [at(x, 0.5), at(x, 0.95)]]))
  })
  console.log(`latency in the page, ms (half of them, 95 of 100): ${JSON.stringify(times)}`)
  // Generous, for a machine that does other work as well. What counts is that nothing waits for a picture to be drawn.
  expect(times.note[0]).toBeLessThan(8)
  expect(times.knob[0]).toBeLessThan(8)
})
