import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { cap, expect, instruments, menu, notes, openFlat, openSounds, test, turnOn, view } from './app.ts'

/** Quieter than -80 dBFS counts as silence. */
const SILENT = 1e-4
type Ears = { all: { at: number; top: number }[]; contexts: AudioContext[]; sent: string[] }
/** Listens to whatever any part of the page sends to the speakers, all the time, and writes down the highest sample of every slice. */
const listen = (page: Page) => page.addInitScript(() => {
  const ears: Ears = { all: [], contexts: [], sent: [] }
  Object.assign(window, { ears })
  const post = MessagePort.prototype.postMessage as (...a: unknown[]) => void
  MessagePort.prototype.postMessage = function (this: MessagePort, ...a: unknown[]) {
    const m = a[0] as { t?: string }
    if (m?.t && m.t !== 'recycle') ears.sent.push(`${Math.round(performance.now())} ${m.t}`)
    post.apply(this, a)
  } as typeof MessagePort.prototype.postMessage
  const connect = AudioNode.prototype.connect as (...a: unknown[]) => unknown, taps = new Map<BaseAudioContext, AnalyserNode>()
  AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) {
    if (a[0] instanceof AudioDestinationNode) {
      const c = this.context
      let t = taps.get(c)
      if (!t) {
        t = new AnalyserNode(c, { fftSize: 16384 })
        taps.set(c, t)
        ears.contexts.push(c as AudioContext)
        const x = new Float32Array(16384), tap = t
        setInterval(() => { if (c.state !== 'running') return; tap.getFloatTimeDomainData(x); let top = 0; for (const v of x) top = Math.max(top, Math.abs(v)); ears.all.push({ at: performance.now(), top }) }, 60)
      }
      connect.call(this, t)
    }
    return connect.apply(this, a)
  } as typeof AudioNode.prototype.connect
})
const now = (page: Page) => page.evaluate(() => performance.now())
/** Loudest sample since `from`. Each slice looks back a third of a second, so what sounded before `from` is left out. */
const since = (page: Page, from: number) => page.evaluate((f) => { const s = (window as unknown as { ears: Ears }).ears.all.filter((x) => x.at > f + 400); return { top: s.reduce((m, x) => Math.max(m, x.top), 0), slices: s.length } }, from)
/** Nothing may be heard for `ms` from now on, and somebody has to have been listening. */
async function quiet(page: Page, ms: number, what: string) {
  const from = await now(page)
  await page.waitForTimeout(ms)
  const s = await since(page, from)
  expect(s.slices, `${what}: slices listened to`).toBeGreaterThan((ms - 400) / 400)
  const story = s.top < SILENT ? '' : await page.evaluate((f) => { const e = (window as unknown as { ears: Ears }).ears; return `, listening from ${Math.round(f)}. Sent: ${e.sent.slice(-8).join(', ')}. Heard: ${e.all.filter((x) => x.at > f - 600).map((x) => `${Math.round(x.at)}:${x.top.toFixed(4)}`).join(' ')}` }, from)
  expect(s.top, what + story).toBeLessThan(SILENT)
}
const sounds = async (page: Page, what: string) => {
  const from = await now(page)
  await expect.poll(async () => (await since(page, from - 350)).top, { message: what, intervals: [80] }).toBeGreaterThan(0.01)
}
const go = (page: Page) => page.locator('.go:visible')
/** The first press of Play. A machine that needs more than 1.5 s for the sound drops it and says so; then a second press is what the page asks for. */
async function begin(page: Page) {
  const late = page.getByText('The sound took too long to start. Press Play again.')
  await go(page).click()
  await expect.poll(async () => (await late.count()) > 0 || (await go(page).textContent()) === 'Pause', { message: 'Play starts, or says why not', timeout: 20000 }).toBe(true)
  if ((await go(page).textContent()) !== 'Pause') await go(page).click()
  await expect(go(page)).toHaveText('Pause')
}
const sound = (page: Page, name: string) => page.locator('.browser .sound', { has: page.getByText(name, { exact: true }) })
const hear = (page: Page, name: string) => page.locator('.browser').getByRole('button', { name: `Preview ${name}`, exact: true })

test.beforeEach(async ({ page }) => {
  await listen(page)
  // What the page said and how the sound was, for a failure that is only seen long afterwards.
  await page.addInitScript(() => {
    let was = ''
    new MutationObserver(() => {
      const now = [document.querySelector('.go')?.textContent, document.querySelector<HTMLElement>('.mute')?.dataset.sound, ...[...document.querySelectorAll('.notices .notice p')].map((x) => x.textContent)].join(' | ')
      if (now !== was) (window as unknown as { ears: Ears }).ears.sent.push(`${Math.round(performance.now())} [${was = now}]`)
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-sound', 'class'] })
  })
  await openFlat(page)
  await openSounds(page)
})
test.afterEach(async ({ page }, info) => {
  if (info.status !== info.expectedStatus) await info.attach('story', { body: await page.evaluate(() => (window as unknown as { ears: Ears }).ears.sent.join('\n')), contentType: 'text/plain' })
})

test('loading, turning the sound on, moving about and choosing sounds are silent', async ({ page }) => {
  await page.waitForTimeout(800)
  expect(await page.evaluate(() => (window as unknown as { ears: Ears }).ears.contexts.length)).toBe(0)
  await turnOn(page)
  await quiet(page, 2500, 'after turning the sound on')
  const from = await now(page)
  for (const v of ['Notes', 'Source', 'Tone', 'Motion', 'Effects', 'Mix', 'Song', 'Cables', 'Studio', 'Play'] as const) await view(page, v)
  for (const name of ['Plain saw', 'Cellar door', 'Wet cardboard acid', 'Girder']) await sound(page, name).first().click()
  const all = page.locator('.browser .sound')
  for (const i of [3, 30, 50, 60, 70, 80]) await all.nth(i).click()
  await page.waitForTimeout(3000)
  const s = await since(page, from - 400)
  expect(s.top).toBeLessThan(SILENT)
  expect(await page.evaluate(() => (window as unknown as { ears: Ears }).ears.contexts.length)).toBe(1)
})
test('a preview is heard, ends by itself, and leaves the project as it was', async ({ page }) => {
  await turnOn(page)
  const before = await instruments(page).innerText()
  const names = (await page.locator('.browser .sound b').allInnerTexts()).slice(1, 6)
  // Four in a hurry; only the last may go on.
  for (const n of names) await hear(page, n).click()
  await sounds(page, 'the preview')
  await expect(page.locator('.browser .hear.on')).toHaveCount(1)
  await expect(page.locator('.browser .hear.on')).toHaveCount(0, { timeout: 15000 })
  await page.waitForTimeout(500)
  await quiet(page, 3000, 'after the preview')
  expect(await instruments(page).innerText()).toBe(before)
  await hear(page, names[0]).click()
  await sounds(page, 'the second preview')
  await page.getByRole('button', { name: `Stop the preview of ${names[0]}` }).click()
  await page.waitForTimeout(300)
  await quiet(page, 2000, 'after stopping the preview')
})
test('Stop ends the song, its echoes die away, and Panic is silent at once', async ({ page }) => {
  await begin(page)
  await sounds(page, 'the song')
  await cap(page, 'Stop').click()
  await expect.poll(async () => { const from = await now(page); await page.waitForTimeout(900); return (await since(page, from)).top }, { timeout: 30000 }).toBeLessThan(SILENT)
  await quiet(page, 2000, 'long after Stop')
  await go(page).click()
  await sounds(page, 'the song again')
  await page.keyboard.press('Shift+Period')
  await page.waitForTimeout(150)
  await quiet(page, 3000, 'after Panic')
  await expect(go(page)).toHaveText('Play')
  await page.keyboard.down('KeyA')
  await sounds(page, 'a key right after Panic')
  await page.keyboard.up('KeyA')
})
test('after an interruption nothing plays until Play is pressed', async ({ page }) => {
  await begin(page)
  await sounds(page, 'the song')
  const ctx = (f: 'suspend' | 'resume') => page.evaluate((k) => (window as unknown as { ears: Ears }).ears.contexts[0][k](), f)
  await ctx('suspend')
  await expect(go(page)).toHaveText('Play')
  await ctx('resume')
  await expect(page.locator('.mute').first()).toHaveAttribute('data-sound', 'running')
  await page.waitForTimeout(200)
  await quiet(page, 2500, 'after the interruption')
  await go(page).click()
  await sounds(page, 'the song after pressing Play')
})
test('Pause is silent once the echoes are gone, and Play goes on from there', async ({ page }) => {
  const place = () => page.locator('.meter .pos').first().innerText()
  await begin(page)
  await sounds(page, 'the song')
  await expect.poll(place, { timeout: 20000 }).toMatch(/^2\./)
  await go(page).click()
  await expect(go(page)).toHaveText('Play')
  await page.waitForTimeout(500)
  const at = await place()
  await expect.poll(async () => { const from = await now(page); await page.waitForTimeout(900); return (await since(page, from)).top }, { timeout: 30000 }).toBeLessThan(SILENT)
  expect(await place()).toBe(at)
  await go(page).click()
  await sounds(page, 'the song going on')
  expect(Number.parseInt(await place(), 10)).toBeGreaterThanOrEqual(2)
})
test('Mute silences the speakers while the song goes on, and lets go again', async ({ page }) => {
  await begin(page)
  await sounds(page, 'the song')
  await page.getByRole('button', { name: 'Mute', exact: true }).click()
  await page.waitForTimeout(300)
  await quiet(page, 1500, 'while muted')
  await expect(go(page)).toHaveText('Pause')
  await page.getByRole('button', { name: 'Mute', exact: true }).click()
  await sounds(page, 'the song after unmuting')
})
test('Play pressed while the last project is still being opened plays that project', async ({ page }) => {
  await page.getByRole('spinbutton', { name: 'Tempo' }).fill('101')
  await page.keyboard.press('Enter')
  // A preview beside the release keeps its work apart, under a name of its own.
  const home = () => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name ?? '').find((n) => /^synth-01(-preview)?$/.test(n)) ?? '')
  await expect.poll(home).not.toBe('')
  await page.waitForTimeout(1500)
  // Another tab at work, say: the database answers, but only after a while.
  await page.addInitScript((name) => {
    const q = indexedDB.open(name), until = performance.now() + 2500
    q.onsuccess = () => {
      const s = q.result.transaction([...q.result.objectStoreNames], 'readwrite').objectStore('projects')
      const again = () => { if (performance.now() < until) s.count().onsuccess = again; else q.result.close() }
      again()
    }
  }, await home())
  await page.goto('./?again')
  await expect(page.getByText('Opening your last project')).toBeVisible()
  await go(page).click()
  await expect(page.getByText('Opening your last project')).toBeVisible()
  await expect(page.getByRole('spinbutton', { name: 'Tempo' })).toHaveValue('101')
  await expect(go(page)).toHaveText('Pause')
  await sounds(page, 'the project that was opened')
  await expect(page.getByText('Nothing to play yet')).toHaveCount(0)
})
test('a song that the sound came too late for says so, and the next press plays it', async ({ page }) => {
  await page.addInitScript(() => {
    const real = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state')!.get!, Real = AudioContext
    let came = false
    window.AudioContext = class extends Real {
      constructor(o?: AudioContextOptions) { super(o); addEventListener('comes', () => { came = true; this.dispatchEvent(new Event('statechange')) }) }
      override get state() { return came ? real.call(this) as AudioContextState : 'suspended' }
    }
  })
  await page.reload()
  await go(page).click()
  await expect(page.getByText('The sound took too long to start. Press Play again.')).toBeVisible()
  await expect(go(page)).toHaveText('Play')
  await page.evaluate(() => dispatchEvent(new Event('comes')))
  // The sound is there now, and the press that was given up does not come back.
  await page.waitForTimeout(1500)
  await expect(go(page)).toHaveText('Play')
  await go(page).click()
  await sounds(page, 'the song after the second press')
  await expect(go(page)).toHaveText('Pause')
})
test('another skin leaves the sound alone', async ({ page }) => {
  await begin(page)
  await sounds(page, 'the song')
  const sent = () => page.evaluate(() => { const e = (window as unknown as { ears: Ears }).ears; return { contexts: e.contexts.length, messages: e.sent.filter((m) => !m.includes('[')).length } }), before = await sent()
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  for (const [name, id] of [['Bone', 'ivory'], ['Graphite', 'graphite'], ['Field', 'olive'], ['Cobalt', 'cobalt'], ['Aluminium', 'signal']]) {
    await page.locator('.menu .skins label', { hasText: name }).click()
    await expect(page.locator('html')).toHaveAttribute('data-skin', id)
  }
  expect(await sent()).toEqual(before)
  await expect(go(page)).toHaveText('Pause')
  await sounds(page, 'the song in another skin')
})

/** Silent once the last echo has died away, and still silent long after. */
async function dies(page: Page, what: string) {
  await expect.poll(async () => { const from = await now(page); await page.waitForTimeout(900); return (await since(page, from)).top }, { message: what, timeout: 30000 }).toBeLessThan(SILENT)
  await quiet(page, 2000, what)
}
const held = (page: Page) => page.locator('.edge .keys .on')
type Plug = { send: (...data: number[]) => void; unplug: (how: 'marked' | 'gone') => void }
for (const how of ['marked', 'gone'] as const) {
  test(`a MIDI keyboard pulled out with keys and pedal down goes silent, ${how === 'marked' ? 'marked as disconnected' : 'dropped from the list'}`, async ({ page }) => {
    await page.addInitScript(() => {
      const input = { id: 'k', name: 'Test keys', state: 'connected', onmidimessage: null as null | ((e: { data: number[] }) => void) }
      const access = { inputs: new Map([['k', input]]), onstatechange: null as null | (() => void) }
      Object.assign(window, { plug: {
        send: (...data: number[]) => input.onmidimessage?.({ data }),
        unplug: (h: string) => { if (h === 'gone') access.inputs.delete('k'); else input.state = 'disconnected'; access.onstatechange?.() },
      } })
      Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async () => access })
    })
    await openFlat(page)
    await openSounds(page)
    await turnOn(page)
    await menu(page, 'MIDI')
    await page.getByRole('button', { name: 'Connect MIDI' }).click()
    await expect(page.getByRole('dialog')).toContainText('Test keys')
    await page.keyboard.press('Escape')
    const send = (...m: number[]) => page.evaluate((x) => (window as unknown as { plug: Plug }).plug.send(...x), m)
    await sound(page, 'Plain saw').first().click()
    await send(0xb0, 64, 127)
    await send(0x90, 60, 100)
    await send(0x80, 60, 0)
    await send(0x90, 64, 100)
    await sounds(page, 'the MIDI keys')
    await page.evaluate((h) => (window as unknown as { plug: Plug }).plug.unplug(h), how)
    await expect(held(page)).toHaveCount(0)
    await dies(page, 'after pulling out the keyboard')
  })
}
for (const [what, act] of [
  ['another sound', async (page: Page) => { await sound(page, 'Plain saw').first().click() }],
  ['a new project', async (page: Page) => { await menu(page, 'New project') }],
  ['another part', async (page: Page) => { await page.keyboard.press('Digit2') }],
] as const) {
  test(`an arpeggio kept by Hold ends with ${what}`, async ({ page }) => {
    await turnOn(page)
    await sound(page, 'Stairwell').first().click()
    await page.getByRole('button', { name: 'Hold', exact: true }).click()
    await page.keyboard.press('KeyA', { delay: 120 })
    await page.waitForTimeout(700)
    await sounds(page, 'the arpeggio')
    await act(page)
    await expect(held(page)).toHaveCount(0)
    await dies(page, `after ${what}`)
  })
}
test('a page that goes out of sight ends keys and previews, and coming back plays nothing', async ({ page }) => {
  await turnOn(page)
  const show = (state: 'hidden' | 'visible') => page.evaluate((s) => { Object.defineProperty(document, 'visibilityState', { configurable: true, value: s }); Object.defineProperty(document, 'hidden', { configurable: true, value: s === 'hidden' }); document.dispatchEvent(new Event('visibilitychange')) }, state)
  await sound(page, 'Stairwell').first().click()
  await page.keyboard.down('KeyA')
  await sounds(page, 'the arpeggio')
  await show('hidden')
  await dies(page, 'out of sight')
  await show('visible')
  await quiet(page, 2000, 'back in sight')
  await page.keyboard.up('KeyA')
  await hear(page, 'Plain saw').click()
  await sounds(page, 'the preview')
  await show('hidden')
  await dies(page, 'a preview out of sight')
  await show('visible')
  await quiet(page, 2000, 'back in sight again')
})
test('an interruption while recording ends the take, and nothing comes back by itself', async ({ page }) => {
  await turnOn(page)
  await menu(page, 'New project')
  await page.getByRole('button', { name: 'Record notes' }).click()
  await quiet(page, 2000, 'recording on an empty project')
  await page.keyboard.down('KeyA')
  await sounds(page, 'the recorded key')
  const ctx = (f: 'suspend' | 'resume') => page.evaluate((k) => (window as unknown as { ears: Ears }).ears.contexts[0][k](), f)
  await ctx('suspend')
  await expect(page.getByRole('button', { name: 'Record notes' })).toHaveAttribute('aria-pressed', 'false')
  await expect(held(page)).toHaveCount(0)
  await ctx('resume')
  await expect(page.locator('.mute').first()).toHaveAttribute('data-sound', 'running')
  await page.waitForTimeout(200)
  await quiet(page, 2500, 'after the interruption')
  await page.keyboard.up('KeyA')
})
test('opening the library, going through its places, choosing and writing are silent until Hear is pressed', async ({ page }) => {
  test.setTimeout(90000)
  await turnOn(page)
  await menu(page, 'Phrases and rhythms')
  const box = page.getByRole('dialog'), to = (name: string) => box.getByRole('navigation', { name: 'Library' }).getByRole('button', { name, exact: true }).click(), from = await now(page)
  for (const name of ['Rhythms', 'Motion', 'Songs', 'Projects', 'New', 'Lessons', 'Sounds', 'Phrases']) { await to(name); await page.waitForTimeout(150) }
  await box.getByRole('button', { name: /^Bite and slide/ }).click()
  await box.getByRole('button', { name: /^Add to pattern/ }).click()
  await menu(page, 'Motion')
  await box.getByRole('button', { name: /^Slow stereo drift/ }).click()
  await box.getByRole('button', { name: /to instrument A$/ }).click()
  await menu(page, 'Songs')
  await box.getByRole('button', { name: /^Tin Parade/ }).click()
  await menu(page, 'Songs')
  await to('New')
  await box.getByRole('button', { name: /^Slow and wide/ }).click()
  await page.waitForTimeout(2500)
  const s = await since(page, from - 400)
  expect(s.slices).toBeGreaterThan(20)
  expect(s.top).toBeLessThan(SILENT)
  await menu(page, 'Phrases and rhythms')
  await box.getByRole('button', { name: 'Hear Neon stairs' }).click()
  await sounds(page, 'the phrase')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(400)
  await quiet(page, 2000, 'after closing the library')
})

/** One second of a plain tone in a WAV file of 16 bits. */
function tone(hz: number, rate = 44100): Buffer {
  const n = rate, b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((i * hz * 2 * Math.PI) / rate) * 16000), 44 + i * 2)
  return b
}
test('the whole way: a silent new project, a sample imported, played, recorded, stopped and exported', async ({ page }) => {
  test.setTimeout(120000)
  await turnOn(page)
  await menu(page, 'New project')
  await quiet(page, 1500, 'a new project')
  await menu(page, 'Songs')
  const box = page.getByRole('dialog')
  await box.getByRole('navigation', { name: 'Library' }).getByRole('button', { name: 'Samples', exact: true }).click()
  await page.locator('input[type=file][aria-label="Import audio"]').last().setInputFiles([{ name: 'Glass.wav', mimeType: 'audio/wav', buffer: tone(330) }])
  await expect(box.getByRole('list', { name: 'Samples' }).getByRole('listitem').filter({ hasText: 'Glass' })).toBeVisible()
  await box.getByRole('button', { name: 'Play it in instrument A' }).click()
  await quiet(page, 1500, 'a sample imported and put on the keys')
  await page.keyboard.press('Escape')
  await page.keyboard.down('KeyA')
  await sounds(page, 'the sample on a key')
  await page.keyboard.up('KeyA')
  await page.waitForTimeout(2500)
  const rec = page.getByRole('button', { name: 'Record notes' })
  await rec.click()
  await expect(rec).toHaveAttribute('aria-pressed', 'true')
  await quiet(page, 1500, 'recording before anything is played')
  await page.keyboard.down('KeyA')
  await sounds(page, 'the key that is recorded')
  await page.keyboard.up('KeyA')
  await cap(page, 'Stop').click()
  await expect(rec).toHaveAttribute('aria-pressed', 'false')
  await page.waitForTimeout(3000)
  await quiet(page, 1500, 'after Stop')
  await notes(page, 'Roll')
  await expect(page.locator('.roll [data-id]')).toHaveCount(1)
  await menu(page, 'Export and record')
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), box.getByRole('button', { name: 'Export WAV', exact: true }).click()])
  const b = await readFile(await file.path()), at = b.indexOf('data') + 8, bytes = b.readUInt16LE(34) / 8, step = bytes * b.readUInt16LE(22), rate = b.readUInt32LE(24), n = Math.floor(b.readUInt32LE(at - 4) / step)
  const x = Float32Array.from({ length: n }, (_, i) => b.readIntLE(at + i * step, bytes) / 2 ** (8 * bytes - 1)), top = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0), first = x.findIndex((v) => Math.abs(v) > top * 0.5)
  expect(top).toBeGreaterThan(0.02)
  // The tone that went in is the tone that comes out.
  let turns = 0
  for (let i = first + 1; i < first + rate / 10; i++) if (x[i - 1] < 0 && x[i] >= 0) turns++
  expect(turns * 10).toBeGreaterThan(310)
  expect(turns * 10).toBeLessThan(350)
})
