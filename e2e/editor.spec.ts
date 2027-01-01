import AxeBuilder from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import { cap, edge, expect, lead, menu, openFlat, test, turnOn } from './app.ts'

/** Chromium brings a microphone for tests, which beeps, and allows it without asking. */
test.use({ launchOptions: [async ({ browserName }, use) => use(browserName === 'chromium' ? { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } : {}), { scope: 'worker' }] })

const RATE = 44100
function wav(seconds: number, f: (t: number) => number): Buffer {
  const n = Math.round(seconds * RATE), b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(f(i / RATE) * 32767), 44 + i * 2)
  return b
}
/** Eight hits, a quarter of a second apart. */
const hits = (t: number) => { const u = t % 0.25; return t < 2 ? Math.sin(2 * Math.PI * 180 * u) * Math.exp(-u * 18) * 0.8 : 0 }
const box = (page: Page) => page.getByRole('dialog')
const button = (page: Page, name: string | RegExp) => box(page).getByRole('button', { name, exact: typeof name === 'string' })
const handle = (page: Page, name: string) => box(page).getByRole('slider', { name, exact: true })
const at = async (page: Page, name: string) => Number(await handle(page, name).getAttribute('aria-valuenow'))
/** A knob is given a number by writing it under it. */
const typed = async (page: Page, name: string, to: string) => {
  await button(page, new RegExp(`^${name}: .*Type a value`)).click()
  await box(page).getByRole('textbox', { name: `${name}, type a value` }).fill(to)
  await page.keyboard.press('Enter')
}
/** The pages of the editor: Sound, Loop, Slices, Zones, Change. */
const section = (page: Page, name: string) => box(page).getByRole('navigation', { name: 'Settings' }).getByRole('button', { name, exact: true }).click()
/** Every recording the instrument plays, each in a line: under "Zones". */
const zoneList = async (page: Page) => { await section(page, 'Zones'); return box(page).locator('.ed-list') }
const addRecording = async (page: Page) => { await section(page, 'Zones'); await button(page, 'Add a recording').click() }
/** The instrument plays no recording of one's own: in the place of the wave stands what there is to choose from. */
const empty = async (page: Page) => { await expect(box(page).locator('.ed-pick').getByRole('heading', { name: /^(No recording yet|On this device)$/ })).toBeVisible(); await expect(handle(page, 'Start')).toHaveCount(0) }
const undo = (page: Page) => button(page, 'Undo').click()

/** Measures what goes to the speakers. The meter of the app shows the instruments, and a recording that is heard here goes past them. */
const tap = (page: Page) => page.addInitScript(() => {
  const real = AudioNode.prototype.connect as (...a: unknown[]) => AudioNode, w = window as unknown as { taps: AnalyserNode[] }
  w.taps = []
  AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode | AudioParam, ...rest: unknown[]) {
    if (to instanceof AudioDestinationNode) { const a = new AnalyserNode(this.context, { fftSize: 8192 }); w.taps.push(a); real.call(this, a) }
    return real.call(this, to, ...rest)
  } as typeof AudioNode.prototype.connect
})
const out = (page: Page) => page.evaluate(() => (window as unknown as { taps: AnalyserNode[] }).taps.reduce((m, a) => { const d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); return Math.max(m, ...d.map(Math.abs)) }, 0))
const heard = (page: Page) => expect.poll(() => out(page), { intervals: [50] }).toBeGreaterThan(0.02)
/** For what lasts half a second: the page itself notes the highest level from now on, because looking in from outside can come too late on a slow machine. */
const listening = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { taps: AnalyserNode[]; peak: number }, d = new Float32Array(8192)
  w.peak = 0
  setInterval(() => { for (const a of w.taps) { a.getFloatTimeDomainData(d); for (const v of d) w.peak = Math.max(w.peak, Math.abs(v)) } }, 50)
})
const wasHeard = (page: Page) => expect.poll(() => page.evaluate(() => (window as unknown as { peak: number }).peak)).toBeGreaterThan(0.02)
const silent = (page: Page) => expect.poll(() => out(page), { intervals: [100] }).toBeLessThan(0.001)

/** Imports a recording, puts it into the first instrument and opens the editor from the Sampler. */
async function open(page: Page, seconds = 2.1, sound = hits, size?: { width: number; height: number }) {
  await openFlat(page, './')
  await menu(page, 'Songs')
  await box(page).getByRole('navigation', { name: 'Library' }).getByRole('button', { name: 'Samples', exact: true }).click()
  await page.locator('input[type=file][aria-label="Import audio"]').last().setInputFiles({ name: 'hits.wav', mimeType: 'audio/wav', buffer: wav(seconds, sound) })
  await button(page, 'Play it in instrument A').click({ timeout: 30000 })
  await button(page, 'Close').click()
  if (size) await page.setViewportSize(size)
  await lead(page, 'Sampler')
  await page.getByRole('button', { name: 'Edit the recording' }).first().click()
  await expect(handle(page, 'Start')).toBeVisible()
}

test('one drag of a handle is one step back', async ({ page }) => {
  await open(page)
  const end = await at(page, 'End'), h = (await handle(page, 'Start').boundingBox())!
  expect(await at(page, 'Start')).toBe(0)
  await page.mouse.move(h.x + 12, h.y + 10)
  await page.mouse.down()
  for (let k = 1; k <= 8; k++) await page.mouse.move(h.x + 12 + k * 30, h.y + 10)
  await expect(box(page).locator('.ed-wave-near')).toBeVisible()
  await page.mouse.up()
  await expect(box(page).locator('.ed-wave-near')).toHaveCount(0)
  const moved = await at(page, 'Start')
  expect(moved).toBeGreaterThan(0.15 * end)
  // The arrow keys go on from there, to where the wave crosses zero next.
  await handle(page, 'Start').press('ArrowRight')
  const typed = await at(page, 'Start')
  expect(typed).toBeGreaterThan(moved)
  expect(typed).toBeLessThan(moved + 0.02 * RATE)
  await undo(page)
  expect(await at(page, 'Start')).toBe(moved)
  await undo(page)
  expect(await at(page, 'Start')).toBe(0)
  // Start never passes End.
  await handle(page, 'Start').press('End')
  expect(await at(page, 'Start')).toBeLessThan(end)
})

test('zooms round the pointer and moves the picture along', async ({ page }) => {
  await open(page)
  const pic = (await box(page).locator('.ed-wave').boundingBox())!, strip = handle(page, 'What is in the picture')
  await expect(strip).toHaveAttribute('aria-valuetext', 'All of the recording')
  await page.mouse.move(pic.x + pic.width / 2, pic.y + 90)
  for (let k = 0; k < 6; k++) await page.mouse.wheel(0, -160)
  await expect(strip).not.toHaveAttribute('aria-valuetext', 'All of the recording')
  // What was under the pointer is still there: the middle.
  const from = Number(await strip.getAttribute('aria-valuenow'))
  expect(from).toBeGreaterThan(0.35 * 2.1 * RATE)
  expect(from).toBeLessThan(0.5 * 2.1 * RATE)
  await strip.press('ArrowRight')
  expect(Number(await strip.getAttribute('aria-valuenow'))).toBeGreaterThan(from)
  await button(page, 'Show all of the recording').click()
  await expect(strip).toHaveAttribute('aria-valuetext', 'All of the recording')
})

test('a selected stretch is heard by its button, once or round and round', async ({ page }) => {
  await tap(page)
  await open(page)
  await silent(page)
  const pic = (await box(page).locator('.ed-wave').boundingBox())!
  await page.mouse.move(pic.x + 4, pic.y + 100)
  await page.mouse.down()
  await page.mouse.move(pic.x + pic.width / 4, pic.y + 100, { steps: 5 })
  await page.mouse.up()
  await button(page, 'Hear it round and round').click()
  await button(page, 'Hear selection').click()
  await heard(page)
  // The stretch lasts half a second, and it goes on.
  await page.waitForTimeout(1500)
  await heard(page)
  await expect.poll(() => box(page).locator('.ed-wave-head').evaluate((e) => getComputedStyle(e).opacity)).toBe('1')
  await button(page, 'Stop').click()
  await silent(page)
  await button(page, 'Hear it round and round').click()
  await listening(page)
  await button(page, 'Hear selection').click()
  await wasHeard(page)
  // Once: it ends by itself.
  await expect(button(page, 'Hear selection')).toBeVisible()
  await silent(page)
  // Closing the editor ends what it plays.
  await button(page, 'Hear it round and round').click()
  await button(page, 'Hear selection').click()
  await heard(page)
  await button(page, 'Close').click()
  await silent(page)
})

test('ways to play, and a loop with its handles', async ({ page }) => {
  await open(page)
  const way = box(page).getByLabel('How it plays')
  await way.selectOption('loop')
  await expect(handle(page, 'Loop begins')).toBeVisible()
  const from = await at(page, 'Loop begins')
  expect(await at(page, 'Loop ends')).toBeGreaterThan(from)
  await handle(page, 'Loop begins').press('PageDown')
  expect(await at(page, 'Loop begins')).toBeLessThan(from)
  await way.selectOption('shot')
  await undo(page)
  await expect(way).toHaveValue('loop')
  // One recording makes no kit: the reason is told, and nothing changes.
  await way.selectOption('kit')
  await expect(box(page).getByText('It needs two recordings or more.')).toBeVisible()
  await expect(way).toHaveValue('loop')
})

test('cuts a loop into slices, writes them as a phrase, and warns before notes would play others', async ({ page }) => {
  await open(page)
  const ask = page.getByRole('alertdialog'), count = async (n: number) => { await expect((await zoneList(page)).locator('li')).toHaveCount(n); await section(page, 'Slices') }
  await button(page, 'Slices').click()
  await button(page, 'Cut, and write into Pattern 1').click()
  await count(8)
  await expect(await zoneList(page)).toContainText('G2')
  await section(page, 'Slices')
  // The slices and their notes are one step.
  await undo(page)
  await count(1)
  await button(page, 'Cut, and write into Pattern 1').click()
  await expect(button(page, 'Replace the notes of Pattern 1')).toBeVisible()
  const pic = (await box(page).locator('.ed-wave').boundingBox())!
  await page.mouse.click(pic.x + pic.width * 0.4, pic.y + 90)
  await button(page, 'Add marker').click()
  await expect(ask).toContainText('4 written notes')
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await count(8)
  await button(page, 'Add marker').click()
  await ask.getByRole('button', { name: 'Move the notes along' }).click()
  await count(9)
  await undo(page)
  await count(8)
  // The chosen marker is a handle too.
  const was = await at(page, 'Marker 4')
  await handle(page, 'Marker 4').press('ArrowRight')
  expect(await at(page, 'Marker 4')).toBeGreaterThan(was)
  // While the pattern plays, the picture shows where in the recording it is.
  await button(page, 'Close').click()
  await turnOn(page)
  await cap(page, 'Play').click()
  await page.getByRole('button', { name: 'Edit the recording' }).first().click()
  const head = box(page).locator('.ed-wave-head'), seen = new Set<string>()
  await expect.poll(async () => { const [on, x] = await head.evaluate((e) => [getComputedStyle(e).opacity, (e as HTMLElement).style.transform]); if (on === '1') seen.add(x); return seen.size }, { intervals: [60], timeout: 20000 }).toBeGreaterThan(8)
})

test('stretches into a new recording, and Cancel leaves everything as it was', async ({ page }) => {
  await open(page, 60, (t) => Math.sin(2 * Math.PI * 220 * t) * 0.5)
  await button(page, 'Change').click()
  await typed(page, 'Length', '200')
  await button(page, 'Stretch it').click()
  await button(page, 'Cancel').click()
  await expect(button(page, 'Stretch it')).toBeVisible()
  expect(await at(page, 'End')).toBe(60 * RATE)
  await expect(await zoneList(page)).toContainText('hits')
  await section(page, 'Change')
  // A short one, to its end.
  await handle(page, 'End').press('Home')
  for (let k = 0; k < 2; k++) await handle(page, 'End').press('PageUp')
  const end = await at(page, 'End')
  await typed(page, 'Length', '150')
  await button(page, 'Stretch it').click()
  await expect.poll(() => at(page, 'End'), { timeout: 40000 }).toBeGreaterThan(end * 1.45)
  expect(await at(page, 'End')).toBeLessThan(end * 1.55)
  await addRecording(page)
  await expect(box(page).locator('.ed-recs')).toContainText('hits, 150%')
  await expect(box(page).locator('.ed-recs')).not.toContainText('200%')
  await button(page, 'Back').click()
  await undo(page)
  await expect.poll(() => at(page, 'End')).toBe(end)
})

/** Presses with the keyboard, and looks where the focus is once what was pressed has gone. */
async function press(page: Page, what: Locator, then: Locator) {
  await what.focus()
  await page.keyboard.press('Enter')
  await expect(then).toBeFocused({ timeout: 3000 })
}
test('the keyboard goes on from every button that disappears', async ({ page }) => {
  await open(page)
  const wave = handle(page, 'Place in the recording'), tabs = (name: string) => box(page).getByRole('navigation', { name: 'Settings' }).getByRole('button', { name, exact: true }).click()
  const select = async () => { await wave.focus(); await page.keyboard.press('Home'); await page.keyboard.press('PageUp'); await page.keyboard.down('Shift'); for (let i = 0; i < 3; i++) await page.keyboard.press('PageUp'); await page.keyboard.up('Shift') }
  await tabs('Loop')
  await select()
  await press(page, button(page, 'Loop the selection'), button(page, 'Back and forth'))
  await select()
  await press(page, button(page, 'Play only this'), box(page).locator('.ed-sound button:focus'))
  await tabs('Slices')
  await press(page, button(page, /^Cut into \d+ slices$/), box(page).getByLabel('The loop is this long'))
  await button(page, 'Equal parts').click()
  await press(page, button(page, 'Keep the slices as they are'), box(page).getByLabel('The loop is this long'))
  // Made anew, with all of the panel, once the reversed recording is there.
  await tabs('Change')
  await button(page, 'Reverse').evaluate((b) => { b.dataset.old = '1' })
  await button(page, 'Reverse').focus()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Reverse')).not.toHaveAttribute('data-old', { timeout: 20000 })
  await expect(button(page, 'Reverse')).toBeFocused()
  await tabs('Zones')
  await press(page, button(page, 'Add a recording'), button(page, 'Back'))
  await press(page, button(page, 'Back'), box(page).locator('.ed :focus'))
  // As far back as it goes: the instrument has no recording any more, and Redo is at hand.
  await button(page, 'Undo').focus()
  while (await button(page, 'Undo').isEnabled()) await page.keyboard.press('Enter')
  await empty(page)
  await expect(button(page, 'Redo')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(handle(page, 'Start')).toBeVisible()
})

test.describe('microphone', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'only Chromium has a microphone for tests')
  /** Counts how often the microphone is asked for, and keeps what the browser gives. */
  const spy = (page: Page) => page.addInitScript(() => {
    const w = window as unknown as { asked: MediaStreamConstraints[]; streams: MediaStream[] }, real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    w.asked = []
    w.streams = []
    navigator.mediaDevices.getUserMedia = async (c) => { w.asked.push(c!); const s = await real(c); w.streams.push(s); return s }
  })
  const asked = (page: Page) => page.evaluate(() => (window as unknown as { asked: MediaStreamConstraints[] }).asked)
  const live = (page: Page) => page.evaluate(() => (window as unknown as { streams: MediaStream[] }).streams.some((s) => s.getTracks().some((t) => t.readyState === 'live')))
  const toMic = async (page: Page) => {
    await open(page)
    await addRecording(page)
    await button(page, 'Record with the microphone').click()
  }
  const start = async (page: Page) => {
    await button(page, 'Turn on the microphone').click()
    await expect(button(page, 'Record')).toBeVisible({ timeout: 20000 })
  }

  test('records only when asked, plays nothing back, and lets go of the microphone', async ({ page }) => {
    await tap(page)
    await spy(page)
    await toMic(page)
    expect(await asked(page)).toEqual([])
    await start(page)
    const c = (await asked(page))[0].audio as MediaTrackConstraints
    expect([c.echoCancellation, c.noiseSuppression, c.autoGainControl]).toEqual([false, false, false])
    await expect.poll(async () => Number(await box(page).locator('.ed-level').getAttribute('data-level'))).toBeGreaterThan(0.5)
    await button(page, 'Record').click()
    await expect(box(page).locator('.ed-now')).toContainText('Recording')
    await page.waitForTimeout(1500)
    expect(await out(page)).toBeLessThan(0.001)
    await button(page, 'Stop').click()
    await expect(handle(page, 'End')).toBeVisible()
    expect(await live(page)).toBe(false)
    const long = await at(page, 'End')
    expect(long).toBeGreaterThan(1.2 * RATE)
    // Trimmed at will, named, and kept.
    await handle(page, 'Start').press('PageUp')
    const from = await at(page, 'Start')
    expect(from).toBeGreaterThan(0)
    await box(page).getByLabel('Name').fill('Beeps')
    await button(page, 'Keep and use it for hits').click()
    await expect(await zoneList(page)).toContainText('Beeps')
    expect(await at(page, 'End')).toBe(long - from)
  })

  test('goes off when the editor closes or the page is out of sight, and a take waits', async ({ page }) => {
    await spy(page)
    await toMic(page)
    await start(page)
    await button(page, 'Record').click()
    await page.waitForTimeout(900)
    await button(page, 'Close').click()
    await expect.poll(() => live(page)).toBe(false)
    await page.getByRole('button', { name: 'Edit the recording' }).first().click()
    await expect(box(page).getByText('Your take')).toBeVisible()
    await button(page, 'Throw it away').click()
    await start(page)
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')) })
    await expect.poll(() => live(page)).toBe(false)
    await expect(box(page).locator('.ed-mic').getByText('the microphone was switched off')).toBeVisible()
  })

  test('is offered to an instrument that has no recording yet, beside importing one', async ({ page }) => {
    await spy(page)
    await openFlat(page, './')
    await lead(page, 'Sampler')
    await page.getByRole('button', { name: 'Use your own recording' }).first().click()
    await empty(page)
    await expect(button(page, 'Record with the microphone')).toBeVisible()
    expect(await asked(page)).toEqual([])
    // The window for files opens at once.
    const files = page.waitForEvent('filechooser')
    await button(page, 'Import a file').click()
    expect((await files).isMultiple()).toBe(true)
    // A take becomes the first recording of the instrument.
    await button(page, 'Record with the microphone').click()
    await start(page)
    await button(page, 'Record').click()
    await page.waitForTimeout(900)
    await button(page, 'Stop').click()
    await button(page, 'Keep and play it on the keys').click()
    await expect(await zoneList(page)).toContainText('Take')
  })

  test('is worked with the keyboard alone, and says that it is too loud', async ({ page }) => {
    await spy(page)
    await toMic(page)
    await press(page, button(page, 'Turn on the microphone'), button(page, 'Record'))
    // The microphone for tests beeps as loud as it can.
    await expect(box(page).getByRole('status').filter({ hasText: 'Too loud.' })).toHaveCount(1)
    await page.keyboard.press('Enter')
    await expect(button(page, 'Stop')).toBeFocused()
    await page.waitForTimeout(900)
    await page.keyboard.press('Enter')
    await expect(box(page).getByText('Your take')).toBeVisible()
    await expect(box(page).locator('.ed-mic :focus')).toHaveCount(1)
    // Closed and opened again, it says why the take is there.
    await button(page, 'Close').click()
    await page.getByRole('button', { name: 'Edit the recording' }).first().click()
    await expect(box(page).getByText('You recorded this earlier')).toBeVisible()
    await press(page, button(page, 'Only keep it'), box(page).locator('.ed :focus'))
    await expect(box(page).getByText('Your take')).toHaveCount(0)
  })

  test('says what to do when it is refused', async ({ page }) => {
    await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')) })
    await toMic(page)
    await button(page, 'Turn on the microphone').click()
    await expect(box(page).getByRole('alert')).toBeVisible()
    await expect(button(page, 'Turn on the microphone')).toBeEnabled()
  })
})

test('an instrument with audio from before 2.3 is not changed by looking at it', async ({ page }) => {
  await open(page)
  await button(page, 'Close').click()
  await page.waitForTimeout(1500)
  const stored = () => page.evaluate(async () => {
    const d = await new Promise<IDBDatabase>((yes) => { const r = indexedDB.open(location.pathname.includes('/mk2/') ? 'synth-01-preview' : 'synth-01'); r.onsuccess = () => yes(r.result) }), all = await new Promise<{ data: { parts: { sampling?: unknown; sampleKey?: string }[] } }[]>((yes) => { const q = d.transaction('projects').objectStore('projects').getAll(); q.onsuccess = () => yes(q.result) })
    d.close()
    return all.map((r) => ({ zones: !!r.data.parts[0].sampling, old: r.data.parts[0].sampleKey?.length ?? 0 }))
  })
  // The project becomes one of those days: a key to the audio, and no zones.
  await page.evaluate(async () => {
    const d = await new Promise<IDBDatabase>((yes) => { const r = indexedDB.open(location.pathname.includes('/mk2/') ? 'synth-01-preview' : 'synth-01'); r.onsuccess = () => yes(r.result) }), t = d.transaction(['projects', 'samples'], 'readwrite'), key = 'a'.repeat(64)
    t.objectStore('samples').put({ key, name: 'Old door', rate: 44100, root: 0, data: Float32Array.from({ length: 44100 }, (_, i) => Math.sin(i / 9) / 3).buffer })
    const q = t.objectStore('projects').getAll()
    q.onsuccess = () => { for (const r of q.result) { delete r.data.parts[0].sampling; Object.assign(r.data.parts[0], { sampleKey: key, sampleName: 'Old door' }); t.objectStore('projects').put(r) } }
    await new Promise((yes) => { t.oncomplete = yes })
    d.close()
  })
  await page.reload()
  await lead(page, 'Sampler')
  const edit = page.getByRole('button', { name: 'Edit Old door' }).first()
  await edit.click()
  await expect(handle(page, 'Start')).toBeVisible()
  expect(await at(page, 'End')).toBe(44100)
  await expect(button(page, 'Undo')).toBeDisabled()
  await button(page, 'Close').click()
  await expect(edit).toBeVisible()
  await page.waitForTimeout(1500)
  expect(await stored()).toEqual([{ zones: false, old: 64 }])
  // The first change gives it zones, and one step back takes them away again.
  await edit.click()
  await handle(page, 'Start').press('PageUp')
  await expect.poll(() => at(page, 'Start')).toBeGreaterThan(0)
  await undo(page)
  await expect.poll(() => at(page, 'Start')).toBe(0)
  await button(page, 'Close').click()
  await expect(edit).toBeVisible()
})

test('nothing in the editor fails the accessibility scan', async ({ page }) => {
  await open(page)
  const scan = async () => expect((await new AxeBuilder({ page }).include('dialog').analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
  await scan()
  await button(page, 'Slices').click()
  await button(page, /^Cut into 8/).click()
  await scan()
  // The keys on the screen are where the slices are: all eight, from C2 up, are among them.
  await page.keyboard.press('Escape')
  for (const n of [36, 43]) await expect(edge(page).locator(`.keys [data-note="${n}"]`)).toBeInViewport()
})

test.describe('on a phone', () => {
  test.use({ hasTouch: true })
  test('one Undo too many is taken back in the window', async ({ page }) => {
    await open(page, 2.1, hits, { width: 390, height: 664 })
    while (await button(page, 'Undo').isEnabled()) await button(page, 'Undo').tap()
    await empty(page)
    await button(page, 'Redo').tap()
    await expect(handle(page, 'Start')).toBeVisible()
  })
  for (const [width, height] of [[390, 844], [844, 390]]) test(`${width} by ${height}: everything can be reached and taken with a finger`, async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'only Chromium takes two fingers from a test')
    await open(page, 2.1, hits, { width, height })
    // The title stays on one line, and the button for hearing keeps its icon, a word that fits and its full name.
    const title = box(page).getByRole('heading', { name: 'Samples of A' })
    expect(await title.evaluate((e) => e.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(e).fontSize))).toBeLessThan(2)
    // biome-ignore lint/performance/useDomNodeTextContent: part of the words is hidden on a phone, and only what is shown counts
    const cut = () => button(page, /^Hear (the stretch|Slice)/).evaluate((b) => { const i = b.querySelector('svg')!.getBoundingClientRect(), t = b.querySelector('span')!; return { icon: i.width, over: t.scrollWidth - t.clientWidth, says: t.innerText.trim() } })
    expect(await cut()).toEqual({ icon: 18, over: 0, says: 'Hear' })
    for (const t of ['Zones', 'Sound', 'Loop', 'Slices', 'Change']) {
      await button(page, t).tap()
      const wrong = await box(page).evaluate((d) => {
        const list = [...d.querySelectorAll('button, select, summary, .ed-flag')].map((e) => [e, e.getBoundingClientRect()] as const).filter(([, r]) => r.width && (r.height < 43.5 || r.width < 43.5)).map(([e, r]) => `${e.getAttribute('aria-label') ?? e.textContent} ${Math.round(r.width)} by ${Math.round(r.height)}`)
        return d.scrollWidth > d.clientWidth ? [...list, 'wider than the screen'] : list
      })
      expect(wrong, t).toEqual([])
    }
    await button(page, 'Sound').tap()
    await handle(page, 'Start').scrollIntoViewIfNeeded()
    const cdp = await page.context().newCDPSession(page), touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', pts: { x: number; y: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, id) => ({ ...p, id })) }), h = (await handle(page, 'Start').boundingBox())!
    await touch('touchStart', [{ x: h.x + 20, y: h.y + 30 }])
    for (let k = 1; k <= 6; k++) await touch('touchMove', [{ x: h.x + 20 + k * 15, y: h.y + 30 }])
    // The enlarged picture is beside the hand, not under it.
    const near = (await box(page).locator('.ed-wave-near').boundingBox())!
    expect(near.x).toBeGreaterThan(h.x + 20 + 90)
    await touch('touchEnd', [])
    expect(await at(page, 'Start')).toBeGreaterThan(0.1 * RATE)
    // Two fingers apart look closer, and select nothing.
    const pic = (await box(page).locator('.ed-wave').boundingBox())!, y = pic.y + pic.height * 0.7, mid = pic.x + pic.width / 2
    await touch('touchStart', [{ x: mid - 20, y }, { x: mid + 20, y }])
    for (let k = 1; k <= 6; k++) await touch('touchMove', [{ x: mid - 20 - k * 12, y }, { x: mid + 20 + k * 12, y }])
    await touch('touchEnd', [])
    await expect(handle(page, 'What is in the picture')).not.toHaveAttribute('aria-valuetext', 'All of the recording')
    await expect(button(page, 'Play only this')).toHaveCount(0)
    // The buttons for markers are in view beside the picture, not under the edge of the screen.
    await button(page, 'Slices').tap()
    await button(page, /^Cut into \d/).tap()
    await box(page).evaluate((d) => d.scrollTo(0, 0))
    const del = button(page, /^Delete marker/), r = (await del.boundingBox())!, zones = Number(/Cut into (\d+)/.exec(await box(page).locator('.ed-panel .help').first().innerText())![1])
    expect(r.y + r.height).toBeLessThanOrEqual(height)
    await touch('touchStart', [{ x: r.x + r.width / 2, y: r.y + r.height / 2 }])
    await touch('touchEnd', [])
    await expect(box(page).getByText(`Cut into ${zones - 1} slices.`)).toBeVisible()
  })
})

test('a zone has its name, its keys, its fades, its place and the touch it answers, and two on one key take turns or come by chance', async ({ page }) => {
  await open(page)
  const knob = (name: string) => button(page, new RegExp(`^${name}: .*Type a value`))
  await section(page, 'Sound')
  for (const [name, to, reads] of [['Fade in', '20 ms', /20(\.0)? ms/], ['Fade out', '150 ms', /150 ms/], ['Left and right', '-30', /30% left/], ['Softest touch that plays it', '40', /: 40\./], ['Hardest touch that plays it', '90', /: 90\./]] as const) {
    await typed(page, name, to)
    await expect(knob(name)).toHaveAccessibleName(reads)
  }
  // The hardest never comes under the softest.
  await typed(page, 'Hardest touch that plays it', '10')
  await expect(knob('Hardest touch that plays it')).toHaveAccessibleName(/: 40\./)
  const zones = await zoneList(page), pick = box(page).getByRole('group', { name: 'Several on one key' })
  await box(page).getByLabel('Name', { exact: true }).fill('Knock')
  await page.keyboard.press('Enter')
  await expect(zones).toContainText('Knock')
  await expect(pick).toHaveCount(0)
  await addRecording(page)
  await button(page, 'Add hits').click()
  await expect((await zoneList(page)).locator('li')).toHaveCount(2)
  // Both are given the same key.
  for (let i = 0; i < 2; i++) {
    await zones.locator('.ed-zone').nth(i).click()
    await box(page).getByLabel('Highest key', { exact: true }).selectOption('60')
    await box(page).getByLabel('Lowest key', { exact: true }).selectOption('60')
    await expect(zones.locator('li').nth(i)).toContainText(/C[34]/)
  }
  await pick.getByRole('button', { name: 'By chance' }).click()
  await expect(pick.getByRole('button', { name: 'By chance' })).toHaveAttribute('aria-pressed', 'true')
  await undo(page)
  await expect(pick.getByRole('button', { name: 'In turn' })).toHaveAttribute('aria-pressed', 'true')
})
