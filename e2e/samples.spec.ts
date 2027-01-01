import { readFile } from 'node:fs/promises'
import AxeBuilder from '@axe-core/playwright'
import type { Locator, Page } from '@playwright/test'
import { expect, menu, openFlat, openSounds, question, sayYes, test, turnOn } from './app.ts'

/** A tone in a WAV file of 16 bits. `claims` is the length its header states, in frames. */
function wav(seconds: number, hz = 440, { rate = 44100, ch = 1, claims, loud = 0.5 }: { rate?: number; ch?: number; claims?: number; loud?: number } = {}): Buffer {
  const n = Math.round(seconds * rate), b = Buffer.alloc(44 + n * ch * 2)
  b.write('RIFF', 0); b.writeUInt32LE(Math.min(0xffffffff, 36 + (claims ?? n) * ch * 2), 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(ch, 22); b.writeUInt32LE(rate, 24)
  b.writeUInt32LE(rate * ch * 2, 28); b.writeUInt16LE(ch * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(Math.min(0xffffffff, (claims ?? n) * ch * 2), 40)
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) b.writeInt16LE(Math.round(Math.sin((i * hz * 2 * Math.PI) / rate) * loud * (0.6 + 0.4 * Math.sin(i / rate / 3)) * 32767), 44 + (i * ch + c) * 2)
  return b
}
const file = (name: string, buffer: Buffer, mimeType = 'audio/wav') => ({ name, mimeType, buffer })
const box = (page: Page) => page.getByRole('dialog', { name: /^Samples for instrument/ })
const row = (page: Page, name: string) => box(page).getByRole('list', { name: 'Samples' }).getByRole('listitem').filter({ hasText: name })
const give = (page: Page, files: ReturnType<typeof file>[]) => page.getByLabel('Import audio', { exact: true }).locator('visible=true').or(page.locator('input[type=file][aria-label="Import audio"]')).last().setInputFiles(files)
async function samples(page: Page) {
  await menu(page, 'Songs')
  await page.getByRole('dialog').getByRole('navigation', { name: 'Library' }).getByRole('button', { name: 'Samples', exact: true }).click()
  await expect(box(page)).toBeVisible()
}
/** Drops files where a hand would, as the browser reports it. */
async function drop(page: Page, files: ReturnType<typeof file>[], let_go = true) {
  await page.evaluate(({ files, let_go }) => {
    const d = new DataTransfer()
    for (const f of files) d.items.add(new File([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], f.name))
    const send = (kind: string) => (document.querySelector('dialog[open]') ?? document.body).dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer: d }))
    send('dragenter'); send('dragover')
    if (let_go) send('drop')
  }, { files: files.map((f) => ({ name: f.name, data: f.buffer.toString('base64') })), let_go })
}
const sampling = (page: Page) => page.evaluate(async () => {
  const open = (name: string) => new Promise<IDBDatabase>((yes, no) => { const r = indexedDB.open(name); r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error) })
  const d = await open(location.pathname.includes('/mk2/') ? 'synth-01-preview' : 'synth-01'), all = await new Promise<{ name: string; data: { parts: { sampling?: { zones: { name: string; lo: number; hi: number }[] } }[] } }[]>((yes) => { const r = d.transaction('projects').objectStore('projects').getAll(); r.onsuccess = () => yes(r.result) })
  return all.map((p) => [p.name, p.data.parts[0].sampling?.zones.map((z) => `${z.name} ${z.lo}-${z.hi}`).join()])
})

test('from an empty library to a sample on the keyboard: import, hear, rename, use, and Undo', async ({ page }) => {
  await openFlat(page, './')
  await turnOn(page)
  await samples(page)
  await expect(box(page)).toContainText('No samples yet')
  await give(page, [file('Rain_on tin.wav', wav(2, 330, { ch: 2 }))])
  const rain = row(page, 'Rain on tin')
  await expect(rain).toContainText('2.0 s, stereo, 44.1 kHz, 353 KB')
  // Chosen, and offered, but nowhere yet and silent. The meter only knows the instruments, so what a player is given is noted here.
  await expect(rain.locator('.rec-line')).toHaveAttribute('aria-pressed', 'true')
  await page.evaluate(() => {
    const w = window as unknown as { heard: { s: number; ch: number; peak: number }[] }, start = AudioBufferSourceNode.prototype.start
    w.heard = []
    AudioBufferSourceNode.prototype.start = function (...x) { const b = this.buffer!; w.heard.push({ s: b.duration, ch: b.numberOfChannels, peak: b.getChannelData(0).reduce((m, v) => Math.max(m, Math.abs(v)), 0) }); return start.apply(this, x) }
  })
  await rain.getByRole('button', { name: 'Hear Rain on tin' }).click()
  await expect(rain.getByRole('button', { name: 'Stop Rain on tin' })).toBeVisible()
  const heard = await page.evaluate(() => (window as unknown as { heard: { s: number; ch: number; peak: number }[] }).heard)
  expect(heard).toHaveLength(1)
  expect(heard[0]).toMatchObject({ s: 2, ch: 2 })
  expect(heard[0].peak).toBeGreaterThan(0.2)
  await expect(rain.getByRole('button', { name: 'Hear Rain on tin' })).toBeVisible()
  await rain.getByRole('button', { name: /^Name and words/ }).click()
  await rain.getByLabel('Name', { exact: true }).fill('Tin roof')
  await rain.getByLabel('Words to find it by').fill('rain, metal')
  await box(page).getByRole('searchbox', { name: 'Search samples' }).fill('metal')
  await expect(box(page).locator('.recs li')).toHaveCount(1)
  await expect(row(page, 'Tin roof')).toContainText('rain, metal')
  await box(page).getByRole('button', { name: 'Play it in instrument A' }).click()
  await expect(row(page, 'Tin roof')).toContainText('In instrument A')
  await expect.poll(async () => (await sampling(page))[0]?.[1], { timeout: 15000 }).toBe('Tin roof 0-127')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect.poll(async () => (await sampling(page))[0]?.[1], { timeout: 15000 }).toBeUndefined()
})
test('many files at once: each that fails says why, the others go on, and the same sound is stored once', async ({ page }) => {
  await openFlat(page, './')
  await samples(page)
  const lying = wav(0.5, 220)
  lying.writeUInt32LE(0xfffffff0, 40)
  await give(page, [
    file('Kick.wav', wav(0.3, 60)), file('Empty.wav', Buffer.alloc(0)), file('Letter.wav', Buffer.from('Dear reader, this is a letter.')), file('Silence.wav', wav(1, 440, { loud: 0 })),
    file('Snare.mp3', wav(0.2, 900)), file('Kick again.wav', wav(0.3, 60)), file('Cut.wav', wav(1, 500, { claims: 44100 * 3 })), file('Lies.wav', lying),
    file('Eight.wav', wav(0.4, 300, { ch: 8, rate: 192000 })),
  ])
  await expect(box(page).locator('.recs li')).toHaveCount(5)
  const said = box(page).getByRole('alert', { name: 'About the last import' })
  await expect(said).toContainText('3 files could not be imported')
  await expect(said).toContainText('Empty.wav That file is empty.')
  await expect(said).toContainText('Letter.wav That is not an audio file SYNTH-01 knows.')
  await expect(said).toContainText('Silence.wav That is silent from beginning to end.')
  await expect(said).toContainText('Kick again.wav It is here already, as Kick, so it was not stored again.')
  await expect(said).toContainText('Cut.wav The file was cut off, and 2.0 s at its end could not be read.')
  await expect(said).toContainText('Eight.wav Its 8 channels were brought down to two.')
  // All of them make a kit, in the order they came.
  await box(page).getByRole('button', { name: 'Make a kit in instrument A' }).click()
  await expect.poll(async () => (await sampling(page))[0]?.[1], { timeout: 15000 }).toBe('Kick 36-36,Snare 37-37,Cut 38-38,Lies 39-39,Eight 40-40')
  const r = await new AxeBuilder({ page }).include('.dialog').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()
  expect(r.violations.map((v) => `${v.id} ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
})
test('a file longer than fits is drawn while it is read, and a stretch of it is taken by handles and by numbers', async ({ page }) => {
  await openFlat(page, './')
  await turnOn(page)
  await samples(page)
  // Twenty minutes at a low rate: long, and quick to make.
  await give(page, [file('Field.wav', wav(1200, 200, { rate: 8000 }))])
  const pick = page.getByRole('dialog', { name: 'Choose a stretch of Field.wav' })
  await expect(pick).toContainText('WAV, 20:00, mono, 8 kHz, 19 MB')
  await expect(pick.locator('.long-foot')).not.toContainText('Drawing', { timeout: 30000 })
  const from = pick.getByRole('slider', { name: 'Start of the stretch' }), to = pick.getByRole('slider', { name: 'End of the stretch' })
  await expect(to).toHaveAttribute('aria-valuetext', '0:30')
  await pick.getByLabel('Start', { exact: true }).fill('10:00.5')
  await pick.getByLabel('Start', { exact: true }).press('Enter')
  // The end cannot lie before the start, and comes along.
  await expect(from).toHaveAttribute('aria-valuetext', '10:00.50')
  await pick.getByLabel('End', { exact: true }).fill('10:02')
  await pick.getByLabel('End', { exact: true }).press('Enter')
  await to.focus()
  await page.keyboard.press('ArrowRight')
  await expect(pick.getByLabel('End', { exact: true })).toHaveValue('10:03')
  // Never longer than fits: the other end follows.
  await to.focus()
  await page.keyboard.press('End')
  await expect(from).toHaveAttribute('aria-valuetext', '15:00')
  await page.getByRole('button', { name: 'See the stretch nearer' }).click()
  const b = (await from.boundingBox())!
  await page.mouse.move(b.x + b.width / 2, b.y + 60)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2 + 120, b.y + 60, { steps: 5 })
  await page.mouse.up()
  await expect.poll(async () => Number(await from.getAttribute('aria-valuenow'))).toBeGreaterThan(910)
  // One field after the other and straight on to the button, as it is done by hand.
  // fill() selects first and writes afterwards. If the last of the drag is drawn in between, it writes behind the old number.
  await expect(async () => { await pick.getByLabel('Start', { exact: true }).fill('5:00'); expect(await pick.getByLabel('Start', { exact: true }).inputValue()).toBe('5:00') }).toPass()
  await page.keyboard.press('Tab')
  await page.keyboard.type('5:04')
  await pick.getByRole('button', { name: 'Hear it', exact: true }).click()
  await expect(pick.getByRole('button', { name: 'Stop', exact: true })).toBeVisible()
  await expect(pick.locator('.long-times')).toContainText(/Length\s*4\.0 s/)
  await pick.getByRole('button', { name: 'Stop', exact: true }).click()
  await pick.getByRole('button', { name: 'Import this stretch' }).click()
  await expect(row(page, 'Field')).toContainText('4.0 s, mono, 8 kHz, 64 KB')
})
test('a project goes to another device with its recordings, dropped anywhere on the page', async ({ page, browser, baseURL }) => {
  await openFlat(page, './')
  await drop(page, [file('Bell.wav', wav(1, 700))], false)
  await expect(page.locator('.drop-sign')).toBeVisible()
  await drop(page, [file('Bell.wav', wav(1, 700))])
  await expect(page.locator('.drop-sign')).toBeHidden()
  await box(page).getByRole('button', { name: 'Play it in instrument A' }).click()
  await page.evaluate(() => { document.title = 'here' })
  // The export dialog belongs to someone else: a saved sound goes the same way.
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: /^Save sound/ }).first().click()
  await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill('Bellflower')
  await page.getByRole('dialog').getByRole('button', { name: 'Save sound' }).click()
  if (!(await page.locator('.browser').isVisible())) await openSounds(page)
  await page.locator('.browser').getByRole('button', { name: 'Files', exact: true }).click()
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export all of yours' }).click()])
  expect(d.suggestedFilename()).toBe('synth-01-sounds.zip')
  const data = await readFile((await d.path())!)
  const other = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } }), there = await other.newPage()
  await openFlat(there, './')
  await drop(there, [file('any name', data)])
  await expect(there.getByText('1 sound added under Yours.')).toBeVisible()
  await samples(there)
  await expect(row(there, 'Bell')).toContainText('1.0 s, mono')
  await expect(row(there, 'Bell').locator('.there')).toHaveCount(0)
  // Deleting names what plays it.
  await row(there, 'Bell').getByRole('button', { name: /^Name and words/ }).click()
  await row(there, 'Bell').getByRole('button', { name: 'Delete' }).click()
  await expect(question(there)).toHaveAccessibleName('Delete “Bell” from this device?')
  await expect(question(there)).toContainText('It is used by the sound Bellflower. It will be missing there. This cannot be undone.')
  await question(there).getByRole('button', { name: 'Delete' }).click()
  await expect(box(there)).toContainText('No samples yet')
  await other.close()
})
test('a recording that is missing is named, and the same file or another one takes its place', async ({ page }) => {
  await openFlat(page, './')
  await samples(page)
  await give(page, [file('Bell.wav', wav(1, 700))])
  await box(page).getByRole('button', { name: 'Play it in instrument A' }).click()
  await sayYes(page)
  await box(page).getByRole('region', { name: 'Chosen samples' }).getByRole('button', { name: 'Delete the chosen samples' }).click()
  const gone = box(page).getByRole('region', { name: 'Missing recordings' }), choose = page.locator('input[aria-label="File for a missing recording"]')
  await expect(gone).toContainText('Bell')
  await gone.getByRole('button', { name: 'Choose a file for Bell' }).click()
  await choose.setInputFiles([file('whatever.wav', wav(1, 700))])
  await expect(box(page).getByText('Bell is back.')).toBeVisible()
  await expect(gone).toHaveCount(0)
  await expect(row(page, 'Bell')).toContainText('In instrument A')
  await row(page, 'Bell').getByRole('button', { name: /^Name and words/ }).click()
  await row(page, 'Bell').getByRole('button', { name: 'Delete' }).click()
  await gone.getByRole('button', { name: 'Choose a file for Bell' }).click()
  await choose.setInputFiles([file('Gong.wav', wav(0.5, 90))])
  await expect(box(page).getByText('Gong plays in place of Bell.')).toBeVisible()
  await expect(gone).toHaveCount(0)
})
test('audio imported before 2.3 is brought into the list by a button', async ({ page }) => {
  await openFlat(page, './')
  await page.evaluate(async () => {
    const d = await new Promise<IDBDatabase>((yes) => { const r = indexedDB.open(location.pathname.includes('/mk2/') ? 'synth-01-preview' : 'synth-01'); r.onsuccess = () => yes(r.result) }), t = d.transaction('samples', 'readwrite')
    t.objectStore('samples').put({ key: 'a'.repeat(64), name: 'Old door.wav', rate: 44100, root: 0, data: Float32Array.from({ length: 22050 }, (_, i) => Math.sin(i / 9) / 3).buffer })
    await new Promise((yes) => { t.oncomplete = yes })
  })
  await samples(page)
  await box(page).getByRole('button', { name: 'Add it to the list' }).click()
  await expect(row(page, 'Old door')).toContainText('0.50 s, mono, 44.1 kHz')
  await expect(box(page).getByRole('button', { name: 'Add it to the list' })).toHaveCount(0)
})

/** The same tone of 0.4 seconds, made with ffmpeg: small enough to stand here. */
const TONES = {
  mp3: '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',
  ogg: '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',
  opus: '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',
}
/** An AIFF file of 16 bits, which stores its numbers the other way round. */
function aiff(seconds: number, hz: number): Buffer {
  const w = wav(seconds, hz), n = (w.length - 44) / 2, b = Buffer.alloc(54 + n * 2)
  b.write('FORM', 0); b.writeUInt32BE(46 + n * 2, 4); b.write('AIFFCOMM', 8); b.writeUInt32BE(18, 16); b.writeUInt16BE(1, 20); b.writeUInt32BE(n, 22); b.writeUInt16BE(16, 26)
  b.writeUInt16BE(0x400e, 28); b.writeUInt16BE(44100, 30); b.write('SSND', 38); b.writeUInt32BE(8 + n * 2, 42)
  for (let i = 0; i < n; i++) b.writeInt16BE(w.readInt16LE(44 + i * 2), 54 + i * 2)
  return b
}
test('compressed files and AIFF are read by what is in them, with any ending', async ({ page }) => {
  await openFlat(page, './')
  await samples(page)
  const of = (n: keyof typeof TONES) => Buffer.from(TONES[n], 'base64')
  await give(page, [file('One.mp3', of('mp3')), file('Two.ogg', of('ogg')), file('Three.wav', of('opus')), file('Four.aiff', aiff(0.4, 523)), file('Half.mp3', of('mp3').subarray(0, 1100))])
  await expect(box(page).locator('.recs li')).toHaveCount(5)
  // Coders fill their last block with silence, so a compressed file may be some hundredths longer than its sound.
  for (const name of ['One', 'Two', 'Three', 'Four']) await expect(row(page, name)).toContainText(/0\.4\d s, mono/)
  await expect(row(page, 'Half')).toContainText(/0\.[12]\d s, mono/)
  await expect(box(page).getByRole('status', { name: 'About the last import' })).toContainText('Half.mp3 The file was cut off')
})
test('a long import can be stopped, and says what came in', async ({ page }) => {
  await openFlat(page, './')
  await samples(page)
  await give(page, [file('Short.wav', wav(0.3, 80)), file('Long one.wav', wav(1200, 200, { rate: 8000 })), file('Long two.wav', wav(1200, 300, { rate: 8000 }))])
  await page.getByRole('dialog', { name: 'Choose a stretch of Long one.wav' }).getByRole('button', { name: 'Skip this file' }).click()
  await page.getByRole('dialog', { name: 'Choose a stretch of Long two.wav' }).getByRole('button', { name: 'Cancel' }).last().click()
  await expect(box(page).locator('.recs li')).toHaveCount(1)
  await expect(row(page, 'Short').locator('.rec-line')).toHaveAttribute('aria-pressed', 'true')
})
test('on a small phone an import shows what came in: the row is clear of the bar, and the bar is whole', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await openFlat(page, './')
  await drop(page, [file('Kick.wav', wav(0.3, 60)), file('A door in the long corridor behind the kitchen.wav', wav(0.5, 140)), file('Bell.wav', wav(1, 700)), file('Letter.wav', Buffer.from('Dear reader'))])
  await expect(box(page).locator('.recs li')).toHaveCount(3)
  const bar = box(page).getByRole('region', { name: 'Chosen samples' })
  const clear = async (name: string) => { const r = (await row(page, name).boundingBox())!, b = (await bar.boundingBox())!, top = (await box(page).locator('.dialog-top').boundingBox())!; return r.y >= top.y + top.height - 1 && r.y + r.height <= b.y + 1 }
  // Newest first, so the last one stands on top.
  await expect.poll(() => clear('Bell')).toBe(true)
  // The page slides in, so its place counts once it has arrived.
  await expect.poll(async () => { const b = (await bar.boundingBox())!; return b.y + b.height }).toBeLessThanOrEqual(664)
  const b = (await bar.boundingBox())!
  expect(b.height).toBeLessThan(110)
  for (const name of ['Make a kit in instrument A', 'Delete the chosen samples', 'Choose none']) {
    const r = (await bar.getByRole('button', { name }).boundingBox())!
    expect(r.x >= 0 && r.x + r.width <= 390 && r.y + r.height <= 664, name).toBe(true)
  }
  // Also with a search that would hide it.
  await box(page).getByRole('searchbox', { name: 'Search samples' }).fill('door')
  await drop(page, [file('Rain.wav', wav(0.7, 333))])
  await expect.poll(() => row(page, 'Rain').count()).toBe(1)
  await expect.poll(() => clear('Rain')).toBe(true)
})
test('an import that takes longer shows how far it is and can be cancelled half way', async ({ page }) => {
  await openFlat(page, './')
  await samples(page)
  await give(page, Array.from({ length: 150 }, (_, i) => file(`Tone ${i}.wav`, wav(0.6, 100 + i * 7))))
  const work = page.getByRole('dialog', { name: 'Importing 150 files' })
  // Not at the first file: stopped there, nothing would have come in.
  await expect(work.locator('.dialog-in').getByRole('status')).toContainText(/(?:[3-9]|\d\d+) of 150: Tone \d+\.wav/)
  await work.getByRole('button', { name: 'Cancel' }).last().click()
  await expect(work).toHaveCount(0)
  await expect(box(page).getByText(/^Stopped\. \d+ of 150 (is|are) in your samples\.$/)).toBeVisible()
  // The list is read again a moment after the message, and then holds as many as that says.
  const n = Number((await box(page).getByText(/^Stopped\. \d+ of 150/).textContent())!.match(/\d+/)![0])
  expect(n).toBeGreaterThan(0)
  expect(n).toBeLessThan(150)
  await expect(box(page).locator('.recs li')).toHaveCount(n)
})
test('from a recording to the editor and back: one that plays already, one of a kit, and one that has to be put in first', async ({ page }) => {
  await openFlat(page, './')
  await samples(page)
  await give(page, [file('Kick.wav', wav(0.3, 60)), file('Bell.wav', wav(1, 700)), file('Rain.wav', wav(0.7, 333))])
  await expect(box(page).locator('.recs li')).toHaveCount(3)
  await row(page, 'Rain').locator('.rec-line').click()
  await box(page).getByRole('button', { name: 'Make a kit in instrument A' }).click()
  const editor = page.getByRole('dialog', { name: 'Samples of instrument A' }), open = (name: string) => row(page, name).getByRole('button', { name: /^Name and words/ }).click()
  // The second of the kit, and not the first that the editor would show by itself.
  await open('Bell')
  await row(page, 'Bell').getByRole('button', { name: 'Edit', exact: true }).click()
  await editor.getByRole('button', { name: 'Zones', exact: true }).click()
  await expect(editor.getByRole('list', { name: 'Zones' }).getByRole('button', { name: /^Bell/ })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
  await expect(row(page, 'Bell').locator('.rec-line')).toBeFocused()
  // Not in the instrument yet: the button and the line above it say what will happen, and one Undo takes it back.
  await open('Rain')
  await expect(row(page, 'Rain')).toContainText('To be edited it takes the place of Kick and Bell in instrument A; Undo brings that back.')
  await row(page, 'Rain').getByRole('button', { name: 'Play it in instrument A and edit it' }).click()
  await expect(editor).toBeVisible()
  await expect.poll(async () => (await sampling(page))[0]?.[1], { timeout: 15000 }).toBe('Rain 0-127')
  await editor.getByRole('button', { name: 'Close' }).first().click()
  await expect(row(page, 'Rain').locator('.rec-line')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect.poll(async () => (await sampling(page))[0]?.[1], { timeout: 15000 }).toBe('Kick 36-36,Bell 37-37')
})

/** A control that is pressed with the keyboard, and what has the focus once it has gone. */
async function press(page: Page, what: Locator, then: Locator) {
  await what.focus()
  await page.keyboard.press('Enter')
  await expect(then).toBeFocused()
}
test('in the list of samples the keyboard goes on from every button that disappears', async ({ page }) => {
  await sayYes(page)
  await openFlat(page, './')
  await samples(page)
  await give(page, [file('Kick.wav', wav(0.3, 60)), file('Bell.wav', wav(1, 700)), file('Rain.wav', wav(0.7, 333)), file('Bad.wav', Buffer.from('nothing'))])
  await expect(box(page).locator('.recs li')).toHaveCount(3)
  const b = (name: string) => box(page).getByRole('button', { name, exact: true }), rec = (i: number) => box(page).locator('.recs .rec-line').nth(i)
  await press(page, b('Close this message'), b('Import audio').first())
  await press(page, b('Choose none'), rec(0))
  await press(page, b('Choose all'), b('Make a kit in instrument A'))
  await box(page).getByRole('searchbox').fill('Rai')
  await expect(box(page).locator('.recs li')).toHaveCount(1)
  await press(page, b('Show all'), box(page).getByRole('searchbox'))
  await expect(box(page).locator('.recs li')).toHaveCount(3)
  await b('Name and words of Rain').click()
  const name = box(page).getByLabel('Name', { exact: true })
  await name.fill('Drizzle')
  await press(page, name, name)
  await expect(row(page, 'Drizzle')).toBeVisible()
  await expect(b('Name and words of Drizzle')).toHaveAttribute('aria-expanded', 'true')
  // The row goes only after the list was read again, so the focus is looked at once it has.
  await box(page).locator('.rec-more').getByRole('button', { name: 'Delete' }).focus()
  await page.keyboard.press('Enter')
  await expect(box(page).locator('.recs li')).toHaveCount(2)
  await expect(rec(0)).toBeFocused()
  await b('Delete the chosen samples').focus()
  await page.keyboard.press('Enter')
  await expect(box(page)).toContainText('No samples yet')
  await expect(box(page).locator('button:focus, select:focus')).toHaveCount(1)
})
test('a phone tells in full what a kit replaces and how many keys there are', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await openFlat(page)
  await samples(page)
  await give(page, [file('A very long name of a recording made in the kitchen at night.wav', wav(0.3, 60))])
  const told = box(page).locator('.picked .brief'), whole = () => told.evaluate((e) => { const r = e.getBoundingClientRect(), p = e.closest('.picked')!.getBoundingClientRect(), n = e.parentElement!.querySelector('b')!; return { fits: r.left >= p.left && r.right <= p.right && e.scrollWidth <= e.clientWidth, short: n.getBoundingClientRect().height <= parseFloat(getComputedStyle(n).lineHeight) * 2 + 1 } })
  await expect(told).toHaveText('replaces Late stage piano')
  expect(await whole()).toEqual({ fits: true, short: true })
  await give(page, Array.from({ length: 95 }, (_, i) => file(`Hit ${i}.wav`, wav(0.05, 100 + i * 7))))
  await expect(box(page).locator('.recs li')).toHaveCount(96, { timeout: 90000 })
  await box(page).getByRole('button', { name: 'Choose all' }).click()
  await expect(told).toHaveText('first 92 of 96, replaces Late stage piano')
  expect((await whole()).fits).toBe(true)
})
