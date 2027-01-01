import type { Page } from '@playwright/test'
import { expect, heard, level, openFlat, silent, test } from './app.ts'

/** Keeps the page's contexts within reach of a test, and lets it freeze their clocks. */
const watchContexts = (page: Page) => page.addInitScript(() => {
  const Real = AudioContext, all: AudioContext[] = []
  Object.assign(window, { contexts: all })
  window.AudioContext = class extends Real {
    stopped = -1
    constructor(o?: AudioContextOptions) { super(o); all.push(this) }
    override get currentTime() { return this.stopped >= 0 ? this.stopped : super.currentTime }
  }
})
const count = (page: Page) => page.evaluate(() => (window as unknown as { contexts: AudioContext[] }).contexts.length)
/** What the sound does, as the page itself writes it down. A small screen keeps Mute in the menu, so there the transport says it. */
const status = (page: Page) => page.locator('[data-sound]').first()
const trouble = (page: Page) => page.locator('.tools .snd')
const LATE = 'The sound took too long to start. Play the note again.'
const key = (page: Page) => page.locator('.keys button[data-note="60"]:visible').first()

test('control: this browser really refuses sound without a gesture', async ({ page, browserName }) => {
  // Reading anything through evaluate() counts as a gesture, so the page itself writes down what it got.
  await page.route('**/bare', (r) => r.fulfill({ contentType: 'text/html', body: '<title>wait</title><script>const c = new AudioContext(); c.resume().catch(() => {}); setTimeout(() => { document.title = c.state }, 1200)</script>' }))
  await page.goto('./bare')
  await expect(page).not.toHaveTitle('wait')
  const got = await page.title()
  test.info().annotations.push({ type: 'without a gesture', description: `${browserName}: ${got}` })
  // Where this fails, the tests below show that the app starts, but not that it starts in time for the gesture rule.
  if (browserName === 'chromium') expect(got).toBe('suspended')
})
test('the button turns the sound on, and a test can be asked for and is measured', async ({ page }) => {
  await openFlat(page)
  await expect(status(page)).toHaveAttribute('data-sound', 'off')
  await page.getByRole('button', { name: 'Turn on sound' }).click()
  await expect(status(page)).toHaveAttribute('data-sound', 'running')
  await page.getByRole('button', { name: 'I hear nothing' }).click()
  const dialog = page.getByRole('dialog', { name: 'Sound check' })
  await dialog.getByRole('button', { name: 'Test sound' }).click()
  await expect(dialog.locator('.result')).toHaveText(/The page sent two notes to your device \(-\d+\.\d dB\)/)
  await dialog.getByText('Technical details').click()
  await expect(dialog.locator('.facts').getByText(/running, \d+ Hz/)).toBeVisible()
  const fact = (name: string) => dialog.locator('.facts > div', { has: page.locator('dt', { hasText: name }) }).locator('dd')
  await expect(fact('Song')).toHaveText('stopped')
  await expect(fact('Voices sounding')).toHaveText('0')
  await expect(fact('Notes held')).toHaveText('0 in the engine, 0 by keys, MIDI or Hold')
  await expect(fact('Preview')).toHaveText('none')
  await page.evaluate(() => { dispatchEvent(new ErrorEvent('error', { message: 'made up by a test' })) })
  await expect(dialog.locator('.log')).toContainText('error: made up by a test')
  await expect(dialog.locator('.log').getByText('test sound measured').first()).toBeVisible()
})
test('the first key played starts the sound and is heard', async ({ page, hasTouch }) => {
  await openFlat(page)
  // A short tap rings for less than a second, so the page itself remembers the highest level: looking in from outside can miss it on a busy machine.
  await page.evaluate(() => { const w = window as unknown as { peak: number }; w.peak = 0; setInterval(() => { w.peak = Math.max(w.peak, Number(document.querySelector<HTMLCanvasElement>('.meter canvas')!.dataset.level ?? 0)) }, 10) })
  const press = () => (hasTouch ? key(page).tap() : key(page).click()), top = () => page.evaluate(() => (window as unknown as { peak: number }).peak)
  await press()
  // A machine that needs more than 1.5 s for the sound drops the tap, and must say so. Silence without a word is a fault.
  const late = page.getByText(LATE)
  await expect.poll(async () => (await top()) > 0.004 || (await late.count()) > 0).toBe(true)
  if ((await top()) <= 0.004) await press()
  await expect.poll(top).toBeGreaterThan(0.004)
  await expect(status(page)).toHaveAttribute('data-sound', 'running')
})
test('a tap that the sound came too late for says so, and the next one is heard', async ({ page, hasTouch }) => {
  await page.addInitScript(() => {
    const load = AudioWorklet.prototype.addModule
    AudioWorklet.prototype.addModule = async function (...a) { await load.apply(this, a); await new Promise((r) => setTimeout(r, 1700)) }
  })
  await openFlat(page)
  if (hasTouch) await key(page).tap()
  else await key(page).click()
  await expect(page.getByText(LATE)).toBeVisible()
  expect(await level(page)).toBeLessThan(0.002)
  await key(page).hover()
  await page.mouse.down()
  await heard(page)
  await page.mouse.up()
})
test('a sound the browser holds back is explained as that, not as a note to play again', async ({ page }) => {
  await page.addInitScript(() => {
    AudioContext.prototype.resume = () => new Promise(() => {})
    Object.defineProperty(AudioContext.prototype, 'state', { get: () => 'suspended' })
  })
  await openFlat(page)
  await key(page).click()
  await expect(trouble(page)).toHaveText('Bring the sound back')
  await expect(page.locator('.notices')).toContainText('The browser paused the sound.')
  // Looked at again and again, because a notice goes by itself, and for longer than the app waits for the sound to come after all.
  for (const end = Date.now() + 5500; Date.now() < end; await page.waitForTimeout(200)) expect(await page.getByText(LATE).count()).toBe(0)
})
test('a key still held when the sound comes late is heard, without a word', async ({ page }) => {
  await page.addInitScript(() => {
    const load = AudioWorklet.prototype.addModule
    AudioWorklet.prototype.addModule = async function (...a) { await load.apply(this, a); await new Promise((r) => setTimeout(r, 1700)) }
  })
  await openFlat(page)
  await key(page).hover()
  await page.mouse.down()
  await heard(page)
  await page.mouse.up()
  await expect(page.getByText(LATE)).toHaveCount(0)
})
test('Play is heard without turning the sound on first', async ({ page }) => {
  await openFlat(page)
  await page.getByRole('region', { name: 'Transport' }).getByRole('button', { name: 'Play', exact: true }).click()
  await heard(page)
})
test('asks iOS for media playback before the first context', async ({ page }) => {
  await page.addInitScript(() => {
    const session = { type: 'auto' }, Real = AudioContext
    Object.defineProperty(navigator, 'audioSession', { value: session })
    window.AudioContext = class extends Real { constructor(o?: AudioContextOptions) { super(o); document.documentElement.dataset.session = session.type } }
  })
  await openFlat(page)
  await page.getByRole('button', { name: 'Turn on sound' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-session', 'playback')
})
test('a sound engine that cannot be loaded is explained, and can be tried again', async ({ page }) => {
  // Blocking the file on the network does not reach the request a worklet makes, so the browser's own call is made to fail.
  await page.addInitScript(() => {
    const load = AudioWorklet.prototype.addModule
    AudioWorklet.prototype.addModule = function (...a) {
      return document.documentElement.dataset.engine === 'back' ? load.apply(this, a) : Promise.reject(new DOMException('Unable to load a worklet module.', 'AbortError'))
    }
  })
  await openFlat(page)
  await page.getByRole('button', { name: 'Turn on sound' }).click()
  await expect(page.getByRole('alert')).toContainText('Sound could not start')
  await expect(trouble(page)).toHaveText('Sound failed')
  await page.evaluate(() => { document.documentElement.dataset.engine = 'back' })
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(status(page)).toHaveAttribute('data-sound', 'running')
  await key(page).click()
  await heard(page)
})
test('a paused context comes back with the next tap on a key', async ({ page }) => {
  await watchContexts(page)
  await openFlat(page)
  await page.getByRole('button', { name: 'Turn on sound' }).click()
  await expect(status(page)).toHaveAttribute('data-sound', 'running')
  await silent(page)
  await page.evaluate(() => (window as unknown as { contexts: AudioContext[] }).contexts[0].suspend())
  await expect(trouble(page)).toHaveText('Bring the sound back')
  // Held, because a browser may take longer to come back than a short tap waits.
  await key(page).hover()
  await page.mouse.down()
  await heard(page)
  await page.mouse.up()
  await expect(status(page)).toHaveAttribute('data-sound', 'running')
  expect(await count(page)).toBe(1)
})
test('a context with a frozen clock is replaced on a tap, and the song waits for Play', async ({ page }) => {
  await watchContexts(page)
  await openFlat(page)
  await page.getByRole('region', { name: 'Transport' }).getByRole('button', { name: 'Play', exact: true }).click()
  await heard(page)
  await page.evaluate(() => { const c = (window as unknown as { contexts: (AudioContext & { stopped: number })[] }).contexts[0]; c.stopped = c.currentTime })
  await expect(trouble(page)).toHaveText('Bring the sound back')
  // One repair without a tap comes first; it cannot help here.
  await page.waitForTimeout(2600)
  // Somewhere with nothing to press and no notice: they go where they cover the least.
  const spot = await page.locator('#main').evaluate((q) => {
    const r = q.getBoundingClientRect()
    for (let y = r.top + 6; y < r.bottom - 4; y += 6) for (let x = r.left + 6; x < r.right - 4; x += 6) { const el = document.elementFromPoint(x, y); if (el && q.contains(el) && !el.closest('button, input, select, label, .dial')) return { x, y } }
    return null
  })
  expect(spot).not.toBeNull()
  await page.mouse.click(spot!.x, spot!.y)
  await expect(status(page)).toHaveAttribute('data-sound', 'running')
  expect(await count(page)).toBe(2)
  await expect(page.locator('.go:visible')).toHaveText('Play')
  await page.locator('.go:visible').click()
  await heard(page)
})
