import { readFile } from 'node:fs/promises'
import type { Download, Page } from '@playwright/test'
import { expect, heard, menu, openFlat, test, turnOn } from './app.ts'
import { unzip } from '../src/files/zip.ts'

const box = (page: Page) => page.getByRole('dialog'), status = (page: Page) => box(page).locator('p[role=status]')
const open = async (page: Page) => { await menu(page, 'Export and record'); await expect(box(page).getByRole('heading', { name: 'Export', exact: true })).toBeVisible() }
const fine = (page: Page) => box(page).getByText('More settings').click()
const press = async (page: Page, name: string): Promise<Download> => (await Promise.all([page.waitForEvent('download', { timeout: 50000 }), box(page).getByRole('button', { name, exact: true }).click()]))[0]
const bytesOf = async (d: Download) => readFile(await d.path())
/** Presses Cancel in the very frame in which the export says it is doing this: some phases are short. */
const cancelAt = (page: Page, phase: string) => page.evaluate((want) => new Promise<void>((done, fail) => {
  const end = performance.now() + 45000
  const see = () => {
    if (document.querySelector('.phase')?.textContent?.startsWith(want)) { [...document.querySelectorAll<HTMLButtonElement>('dialog button')].find((b) => b.textContent === 'Cancel export')!.click(); return done() }
    if (performance.now() > end) return fail(new Error(`"${want}" was never shown.`))
    requestAnimationFrame(see)
  }
  see()
}), phase)

for (const [phase, set] of [
  ['Rendering', async () => {}],
  ['Writing FLAC', async (page: Page) => { await box(page).getByLabel('Format').selectOption('flac') }],
  ['Packing', async (page: Page) => { await box(page).getByLabel('What').selectOption('stems'); await fine(page); await box(page).getByRole('switch', { name: 'All files in one ZIP file' }).check() }],
] as [string, (page: Page) => Promise<void>][]) test(`cancelling while it says "${phase}" leaves nothing running and nothing saved`, async ({ page }) => {
  test.slow()
  let files = 0
  page.on('download', () => { files++ })
  await openFlat(page)
  // The threads that stay: whatever playing needs is started before they are counted.
  await turnOn(page)
  await open(page)
  await box(page).getByLabel('Part of the song').selectOption('pattern')
  await box(page).getByLabel('Repeats').selectOption('1')
  await set(page)
  const main = box(page).getByRole('button', { name: /^Export (WAV|FLAC)$/ }), before = page.workers().length
  await main.click()
  await cancelAt(page, phase)
  await expect(status(page)).toHaveText('Export cancelled.')
  await expect(box(page).getByRole('progressbar')).toHaveCount(0)
  await expect(main).toBeFocused()
  await expect.poll(() => page.workers().length).toBeLessThanOrEqual(before)
  await page.waitForTimeout(1500)
  expect(files).toBe(0)
  await expect(status(page)).toHaveText('Export cancelled.')
})

test('MP3 and FLAC are read back in by the reader of the app: the same note, from the same first sample', async ({ page }) => {
  test.slow()
  // The reader has no address of its own in the page, so the thread it runs in is taken from the first export.
  let reader = ''
  page.on('worker', (w) => { if (/files\.worker/.test(w.url())) reader = w.url() })
  await openFlat(page)
  await open(page)
  await box(page).getByLabel('What').selectOption('note')
  await box(page).getByLabel('Seconds the key is held').fill('0.5')
  await fine(page)
  await box(page).getByLabel('End', { exact: true }).selectOption('cut')
  const files: number[][] = []
  for (const f of ['wav', 'flac', 'mp3']) {
    await box(page).getByLabel('Format').selectOption(f)
    if (f === 'mp3') await box(page).getByLabel('Data rate').selectOption('320')
    const d = await press(page, `Export ${f.toUpperCase()}`)
    expect(d.suggestedFilename()).toMatch(new RegExp(`-c4\\.${f}$`))
    files.push([...(await bytesOf(d))])
  }
  expect(reader).not.toBe('')
  const x = await page.evaluate(async ({ files, reader }) => {
    const ask = (task: object) => new Promise<Record<string, never>>((yes, no) => { const w = new Worker(reader, { type: 'module' }); w.onmessage = (e) => { if (e.data.t === 'progress') return; w.terminate(); if (e.data.t === 'problem') no(new Error(e.data.message)); else yes(e.data) }; w.onerror = () => no(new Error('no worker')); w.postMessage(task) })
    const out: { look: { container: string; rate: number; channels: number }; data: Float32Array[] }[] = []
    for (const f of files) {
      const file = new Blob([new Uint8Array(f)]), { look } = (await ask({ t: 'look', file })) as never as { look: { container: string; rate: number; channels: number; seconds: number } }
      out.push({ look, data: ((await ask({ t: 'read', file, from: 0, to: look.seconds })) as never as { stretch: { data: Float32Array[] } }).stretch.data })
    }
    const [wav, flac, mp3] = out.map((o) => o.data[0]), n = wav.length
    let peak = 0, off = 0
    for (let i = 0; i < n; i++) { peak = Math.max(peak, Math.abs(wav[i])); off = Math.max(off, Math.abs(wav[i] - flac[i])) }
    /** What is left of the note when the MP3 is taken from it, moved by some samples. */
    const left = (by: number) => { let a = 0, b = 0; for (let i = 2000; i < n - 2000; i++) { a += (wav[i] - mp3[i + by]) ** 2; b += wav[i] ** 2 } return Math.sqrt(a / b) }
    const half = ((await ask({ t: 'read', file: new Blob([new Uint8Array(files[1])]), from: 1000.5 / 48000, to: 0.45 })) as never as { stretch: { data: Float32Array[] } }).stretch.data[0]
    let between = 0
    for (let i = 0; i < half.length - 1; i++) between = Math.max(between, Math.abs(half[i] - flac[1001 + i]))
    return { between, looks: out.map((o) => [o.look.container, o.look.rate, o.look.channels]), lengths: [n, flac.length, mp3.length], peak, off, left: [-2, -1, 0, 1, 2].map(left) }
  }, { files, reader })
  expect(x.looks).toEqual([['wav', 48000, 2], ['flac', 48000, 2], ['mp3', 48000, 2]])
  expect(x.peak).toBeGreaterThan(0.02)
  expect(x.lengths[0]).toBe(24000)
  expect(x.lengths[1]).toBe(24000)
  expect(x.off).toBeLessThan(1e-6)
  // An MP3 comes in blocks of 1152, and what fills the last one is left out again.
  expect(x.lengths[2]).toBe(24000)
  // A stretch that begins between two samples has no holes where the blocks of the file meet.
  expect(x.between).toBeLessThan(1e-6)
  expect(Math.min(...x.left)).toBe(x.left[2])
  expect(x.left[2]).toBeLessThan(0.2)
})

test('files for single instruments come in one ZIP file and are equally long', async ({ page }) => {
  test.slow()
  await openFlat(page)
  await open(page)
  await box(page).getByLabel('What').selectOption('stems')
  await box(page).getByLabel('Part of the song').selectOption('pattern')
  await box(page).getByLabel('Repeats').selectOption('1')
  await fine(page)
  await box(page).getByRole('switch', { name: 'All files in one ZIP file' }).check()
  const d = await press(page, 'Export WAV')
  expect(d.suggestedFilename()).toMatch(/-instruments\.zip$/)
  // `bytes()` checks the sum of each file as well.
  const inside = await unzip(new Blob([await bytesOf(d)]), 1e9), files = await Promise.all(inside.map((e) => e.bytes()))
  expect(inside.length).toBeGreaterThan(1)
  for (const [i, e] of inside.entries()) { expect(e.name).toMatch(/-[a-h]-.+\.wav$/); expect(String.fromCharCode(...files[i].subarray(0, 4))).toBe('RIFF') }
  expect(new Set(files.map((b) => new DataView(b.buffer).getUint32(40, true))).size).toBe(1)
  await expect(status(page)).toContainText(`holds ${inside.length} files`)
})

/** What the library of recordings holds, read past the app. */
const kept = (page: Page) => page.evaluate(async () => {
  const name = (await indexedDB.databases()).find((d) => d.name?.endsWith('-recordings'))?.name
  if (!name) return []
  const db = await new Promise<IDBDatabase>((yes, no) => { const r = indexedDB.open(name); r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error) })
  const all = await new Promise<{ name: string; tags: string[]; frames: number }[]>((yes, no) => { const r = db.transaction('list').objectStore('list').getAll(); r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error) })
  db.close()
  return all.map(({ name, tags, frames }) => ({ name, tags, frames }))
})
test('a note goes into the recordings and on into a new instrument, which plays it', async ({ page }) => {
  await openFlat(page)
  const row = page.locator('.parts-list .part'), n = await row.count()
  await open(page)
  await box(page).getByLabel('What').selectOption('note')
  await box(page).getByLabel('Seconds the key is held').fill('0.5')
  await box(page).getByLabel('Where to').selectOption('library')
  await expect(box(page).getByLabel('Format')).toHaveCount(0)
  await box(page).getByLabel('Name').fill('Out and in again')
  await box(page).getByLabel('Then play it with').selectOption('new')
  await box(page).getByRole('button', { name: 'Make a recording' }).click()
  await expect(status(page)).toContainText('Out and in again is in your samples', { timeout: 40000 })
  await expect(status(page)).toContainText(`instrument ${'ABCDEFGH'[n]} plays it`)
  expect(await kept(page)).toMatchObject([{ name: 'Out and in again', tags: ['export'] }])
  await page.keyboard.press('Escape')
  await expect(row).toHaveCount(n + 1)
  // From here on the engine has to know zones: on the branch of the export alone this instrument is silent.
  await turnOn(page)
  await page.keyboard.down('KeyA')
  await heard(page)
  await page.keyboard.up('KeyA')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(row).toHaveCount(n)
})

test('the last settings are there after a reload, and come back with a format that has them', async ({ page }) => {
  await openFlat(page)
  await open(page)
  await fine(page)
  await box(page).getByLabel('Sample rate').selectOption('96000')
  await box(page).getByLabel('Bits').selectOption('16')
  await box(page).getByRole('switch', { name: /^Dither/ }).uncheck()
  await box(page).getByLabel('Format').selectOption('mp3')
  await expect(box(page).getByLabel('Sample rate')).toHaveValue('48000')
  await expect(box(page)).toContainText('not an exact copy')
  await page.waitForTimeout(500)
  await openFlat(page)
  await open(page)
  await expect(box(page).getByRole('button', { name: 'Export MP3' })).toBeVisible()
  await fine(page)
  await box(page).getByLabel('Format').selectOption('flac')
  await expect(box(page).getByLabel('Sample rate')).toHaveValue('96000')
  await expect(box(page).getByLabel('Bits')).toHaveValue('16')
  await expect(box(page).getByRole('switch', { name: /^Dither/ })).not.toBeChecked()
})

test('a take that finds no room in the library is not lost, and is saved as WAV', async ({ page }) => {
  // The database of recordings is full; everything else can still be stored.
  await page.addInitScript(() => {
    const real = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...a: [unknown, IDBValidKey?]) {
      if (this.transaction.db.name.endsWith('-recordings')) throw new DOMException('Full', 'QuotaExceededError')
      return real.apply(this, a)
    }
  })
  await openFlat(page)
  await turnOn(page)
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await heard(page)
  await open(page)
  await box(page).getByLabel('Where to').selectOption('library')
  await box(page).getByRole('button', { name: 'Start recording' }).click()
  await page.waitForTimeout(1200)
  await box(page).getByRole('button', { name: 'Stop and save' }).last().click()
  const lost = box(page).getByRole('alert').filter({ hasText: 'it is still here' })
  await expect(lost).toContainText('no room left for recordings')
  const d = await press(page, 'Save it as WAV'), b = await bytesOf(d)
  expect(d.suggestedFilename()).toMatch(/-live\.wav$/)
  expect(b.toString('latin1', 0, 4)).toBe('RIFF')
  let peak = 0
  for (let i = 44; i < 44 + b.readUInt32LE(40); i += 3) peak = Math.max(peak, Math.abs(b.readIntLE(i, 3)))
  expect(peak / 2 ** 23).toBeGreaterThan(0.05)
  await expect(lost).toHaveCount(0)
  await expect(box(page).getByRole('button', { name: 'Start recording' })).toBeVisible()
})
