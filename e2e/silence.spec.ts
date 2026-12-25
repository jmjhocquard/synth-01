import type { Page } from '@playwright/test'
import { expect, openFlat, test, view } from './app.ts'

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
const turnOn = async (page: Page) => {
  await page.getByRole('button', { name: 'Turn on sound' }).click()
  await expect(page.locator('.mute').first()).toHaveAttribute('data-sound', 'running')
}
const sound = (page: Page, name: string) => page.locator('.browser .sound', { has: page.getByText(name, { exact: true }) })
const hear = (page: Page, name: string) => page.locator('.browser').getByRole('button', { name: `Preview ${name}`, exact: true })

test.beforeEach(async ({ page }) => { await listen(page); await openFlat(page) })

test('loading, turning the sound on, moving about and choosing sounds are silent', async ({ page }) => {
  await page.waitForTimeout(800)
  expect(await page.evaluate(() => (window as unknown as { ears: Ears }).ears.contexts.length)).toBe(0)
  await turnOn(page)
  await quiet(page, 2500, 'after turning the sound on')
  const from = await now(page)
  for (const v of ['Shape', 'Patch', 'Sequence', 'Perform']) await view(page, v)
  for (const name of ['Plain saw', 'Cellar door', 'Wet cardboard', 'Girder']) await sound(page, name).first().click()
  const all = page.locator('.browser .sound')
  for (const i of [3, 30, 50, 60, 70, 80]) await all.nth(i).click()
  await page.waitForTimeout(3000)
  const s = await since(page, from - 400)
  expect(s.top).toBeLessThan(SILENT)
  expect(await page.evaluate(() => (window as unknown as { ears: Ears }).ears.contexts.length)).toBe(1)
})
test('a preview is heard, ends by itself, and leaves the project as it was', async ({ page }) => {
  await turnOn(page)
  const before = await page.locator('.parts').innerText()
  const names = (await page.locator('.browser .sound b').allInnerTexts()).slice(1, 6)
  // Four in a hurry; only the last may go on.
  for (const n of names) await hear(page, n).click()
  await sounds(page, 'the preview')
  await expect(page.locator('.browser .hear.on')).toHaveCount(1)
  await expect(page.locator('.browser .hear.on')).toHaveCount(0, { timeout: 15000 })
  await page.waitForTimeout(500)
  await quiet(page, 3000, 'after the preview')
  expect(await page.locator('.parts').innerText()).toBe(before)
  await hear(page, names[0]).click()
  await sounds(page, 'the second preview')
  await page.getByRole('button', { name: `Stop the preview of ${names[0]}` }).click()
  await page.waitForTimeout(300)
  await quiet(page, 2000, 'after stopping the preview')
})
test('Stop ends the song, its echoes die away, and Panic is silent at once', async ({ page }) => {
  await go(page).click()
  await sounds(page, 'the song')
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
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
  await go(page).click()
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
  await go(page).click()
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
  await go(page).click()
  await sounds(page, 'the song')
  await page.getByRole('button', { name: 'Mute', exact: true }).click()
  await page.waitForTimeout(300)
  await quiet(page, 1500, 'while muted')
  await expect(go(page)).toHaveText('Pause')
  await page.getByRole('button', { name: 'Mute', exact: true }).click()
  await sounds(page, 'the song after unmuting')
})
test('another skin leaves the sound alone', async ({ page }) => {
  await go(page).click()
  await sounds(page, 'the song')
  const sent = () => page.evaluate(() => { const e = (window as unknown as { ears: Ears }).ears; return { contexts: e.contexts.length, messages: e.sent.length } }), before = await sent()
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  for (const name of ['Ivory', 'Graphite', 'Olive', 'Cobalt', 'Signal']) {
    await page.locator('.menu .skins label', { hasText: name }).click()
    await expect(page.locator('html')).toHaveAttribute('data-skin', name.toLowerCase())
  }
  expect(await sent()).toEqual(before)
  await expect(go(page)).toHaveText('Pause')
  await sounds(page, 'the song in another skin')
})
