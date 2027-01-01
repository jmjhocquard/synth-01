import { type Browser, type Locator, type Page, test as base, expect } from '@playwright/test'

const hasWebGL = async (b: Browser) => {
  const page = await b.newPage()
  try { return await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')) } finally { await page.close() }
}

/** Fails any test in which the page logs an error, unless the test expects it. */
export const test = base.extend<{ problems: string[] }, { browser: Browser }>({
  // Firefox decides once, as it starts, whether it has WebGL, and on a busy machine without a graphics card it now and then
  // decides wrongly. Such a browser is replaced before any test sees it. What the app does without WebGL has its own tests.
  browser: [async ({ browser, browserName, playwright }, use) => {
    let mine = browser
    for (let i = 1; browserName === 'firefox' && !(await hasWebGL(mine)); i++) {
      if (i > 3) throw new Error('Firefox has no WebGL on this machine, so the 3D tests cannot run.')
      console.log(`Firefox started without WebGL; starting another (${i})`)
      if (mine !== browser) await mine.close()
      mine = await playwright.firefox.launch()
    }
    await use(mine)
    if (mine !== browser) await mine.close()
  }, { scope: 'worker' }],
  problems: [async ({ page, browserName }, use, info) => {
    const list: string[] = []
    // Browsers tell little about a failed promise, so the page notes when and why for the message.
    const trail: string[] = []
    await page.addInitScript(() => {
      const note = (kind: string, why: unknown) => console.debug(`trail ${kind} ${Object.prototype.toString.call(why)} ${String(why)} ${(why as Error)?.stack ?? ''} ${document.readyState} ${Math.round(performance.now())} ms`)
      addEventListener('unhandledrejection', (e) => note('rejection', e.reason))
      addEventListener('error', (e) => note(`error ${e.filename}:${e.lineno}`, e.error))
      addEventListener('pagehide', () => note('page left', ''))
      addEventListener('pageshow', () => note('page shown', ''))
      // What the transport, the sound and the messages showed, and when. A message is gone long before a test gives up waiting.
      const story: string[] = []
      let was = ''
      Object.assign(window, { story })
      new MutationObserver(() => {
        const now = [document.querySelector('.go')?.textContent, document.querySelector<HTMLElement>('[data-sound]')?.dataset.sound, ...[...document.querySelectorAll('.notices .notice p')].map((x) => x.textContent)].join(' | ')
        if (now !== was && story.length < 400) story.push(`${Math.round(performance.now())} ${was = now}`)
      }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-sound', 'class'] })
    })
    // Reloading while a page still works makes Firefox report this once, after `pagehide`, with no script, line or reason: it is the old page being taken down.
    // It can arrive just after the next page shows. One is let through for each page left, within a second, unless a page has reported an error of its own since.
    let left = 0
    const torn = (text: string, url: string) => {
      const yes = Date.now() - left < 1000 && browserName === 'firefox' && !url && text === '[JavaScript Error: "uncaught exception: undefined"]'
      if (yes) left = 0
      return yes
    }
    page.on('console', (m) => {
      if (m.text().startsWith('trail ')) { trail.push(m.text()); if (!m.text().startsWith('trail page shown')) left = m.text().startsWith('trail page left') ? Date.now() : 0 }
      if (m.type() === 'error' && !torn(m.text(), m.location().url)) { list.push(m.text()); trail.push(`logged from ${JSON.stringify(m.location())}`) }
    })
    page.on('pageerror', (e) => list.push(`${e} at ${page.url()} ${e.stack ?? ''}`))
    await use(list)
    if (info.status !== info.expectedStatus) {
      const told = await page.evaluate(() => (window as unknown as { story?: string[] }).story?.join('\n') ?? '').catch((e: Error) => `no story: ${e.message}`)
      await info.attach('what the page showed', { body: told, contentType: 'text/plain' })
    }
    expect(list, trail.join('\n')).toEqual([])
  }, { auto: true }],
})
export { expect }

/** Most tests need music, so they open the demo song, which a first visit does not. Opens the app without WebGL work: the browser is told it has no WebGL, so the flat panel takes over. */
export async function openFlat(page: Page, at = './#demo') {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith('webgl') ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...rest)
    } as typeof real
  })
  // The same address with a # in it would not load the page again.
  if (page.url().endsWith(at.slice(1))) await page.reload()
  else await page.goto(at)
  // A screen without room for the panel opens on the display and loads the instrument's picture only when asked (usePlate in ui.ts).
  const small = await page.evaluate(() => !matchMedia('(min-width: 1001px) and (min-height: 640px)').matches)
  await expect(page.locator(small ? '.who' : '.flat-note')).toBeVisible({ timeout: 30000 })
}
/** The 3D instrument is there, and so is its camera. */
export const ready3d = (page: Page, timeout = 60000) => expect(page.locator('.cam')).toBeAttached({ timeout })
/** The camera: beside the instrument, or in the window of the key "View" where the panel is the front of the page itself. */
export async function cam(page: Page) {
  const at = page.getByRole('group', { name: 'Camera', exact: true })
  if (!(await at.isVisible())) await page.getByRole('button', { name: 'View', exact: true }).click()
  await expect(at).toBeVisible()
  return at
}
/** Goes to a place of the camera, and closes its window again when it has one. */
export async function lookAt(page: Page, label: string) {
  await (await cam(page)).getByRole('combobox', { name: 'Look at' }).selectOption({ label })
  await shutView(page)
}
export async function lookInside(page: Page) {
  await (await cam(page)).getByRole('button', { name: 'Look inside' }).click()
  await shutView(page)
}
/** The window of the camera fades: it is waited for, or the next one to ask would find it still there. */
export const shutView = async (page: Page) => {
  if (!(await page.locator(':popover-open .cam').count())) return
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await expect(page.getByRole('group', { name: 'Camera', exact: true })).toBeHidden()
}
/** Presses an entry of the menu in the top bar. */
export async function menu(page: Page, name: string) {
  // On a wide screen MIDI has its lamp in the head, and no second key in the menu.
  if (name === 'MIDI' && !(await isNarrow(page))) return page.locator('.tools .midi-light').click()
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.locator('.menu').getByRole('button', { name, exact: true }).click()
}
/** The instrument's own window for a question. */
/** One of a few words that stand side by side under one name: the kind of an export, its format, how often it goes round. */
export async function word(at: Page | Locator, of: string, name: string) {
  const key = at.getByRole('group', { name: of, exact: true }).getByRole('button', { name, exact: true })
  await key.click()
  await expect(key).toHaveAttribute('aria-pressed', 'true')
}
export const question = (page: Page) => page.getByRole('alertdialog')
/** Says yes to every question that comes up from now on. */
export const sayYes = (page: Page) => page.addLocatorHandler(question(page), (q) => q.getByRole('button').last().click())
/** Opens the drawing of the instrument on a small screen. */
export const look = (page: Page) => page.getByRole('button', { name: '3D', exact: true }).click()
/** How far the middle of the page is scrolled. The page itself never is, except at extreme zoom. */
export const scrolled = (page: Page) => page.evaluate(() => Math.max(document.querySelector('#main')!.scrollTop, scrollY))
/** What the output meter shows, 0 to 1. */
export const level = (page: Page) => page.evaluate(() => Number(document.querySelector<HTMLCanvasElement>('.meter canvas')!.dataset.level ?? 0))
export const heard = (page: Page) => expect.poll(() => level(page), { intervals: [50] }).toBeGreaterThan(0.004)
export const silent = (page: Page) => expect.poll(() => level(page), { intervals: [100] }).toBeLessThan(0.002)
/** Waits until what moves or changes its colour has arrived: before that, a contrast is not the real one. */
export async function settled(page: Page) {
  await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))))
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime))).map((a) => a.finished.catch(() => {}))))
}
export type Place = 'Play' | 'Notes' | 'Source' | 'Tone' | 'Motion' | 'Effects' | 'Mix' | 'Song' | 'Cables' | 'Studio'
/** The line of places, and the station of one. */
export const line = (page: Page) => page.getByRole('navigation', { name: 'Places' })
export const station = (page: Page, name: Place) => line(page).getByRole('button', { name: name === 'Effects' ? /Effects$/ : name, exact: true })
const isNarrow = (page: Page) => page.evaluate(() => matchMedia('(max-width: 900px), (max-height: 480px)').matches)
/** Goes to a place as a hand does. On a small screen the way to the cables is beside the four stages of the sound. */
export async function view(page: Page, name: Place) {
  if (name === 'Cables' && await isNarrow(page)) {
    const way = station(page, 'Cables').or(page.locator('.who').getByRole('button', { name: 'Cables', exact: true })).filter({ visible: true })
    if (!(await way.count())) await station(page, 'Tone').click()
    return way.first().click()
  }
  await station(page, name).click()
}
/** The keys of the machine: Play or Pause, Stop. A place is called Play too, so they are always looked for in their own group. */
export const cap = (page: Page, name: 'Play' | 'Pause' | 'Stop') => page.getByRole('region', { name: 'Transport' }).getByRole('button', { name, exact: true })
/** The instruments of the song, each with its name, its level and its switches where there is room. */
export const instruments = (page: Page) => page.getByRole('region', { name: 'Instruments', exact: true })
/** The front edge: what the hands play on. */
export const edge = (page: Page) => page.getByRole('region', { name: 'Playing', exact: true })
/** Opens the list of sounds: beside the place on a wide screen, in a window on a small one. */
/** Compare and Undo changes stand in the line of the sound where there is room, and behind one key where there is not. */
export async function changed(page: Page, name: 'Compare' | 'Back to mine' | 'Undo changes') {
  const key = page.locator('.who-keep').getByRole('button', { name, exact: true }), sign = page.locator('.who-keep').getByRole('button', { name: 'Changed', exact: true })
  if (!(await key.isVisible()) && (await sign.count())) await sign.click()
  return key
}
export const openSounds = (page: Page) => page.getByRole('button', { name: /^Choose a sound/ }).click()
/** What can be done to a sound of one's own stands with what there is to say about it, under its row. */
export async function about(page: Page, name: string) {
  const sign = page.locator('.sounds').getByRole('button', { name: `About ${name}`, exact: true })
  if (await sign.getAttribute('aria-expanded') !== 'true') await sign.click()
}
/** The notes of the chosen instrument, in the form asked for: the place opens in the form it was left in. */
export async function notes(page: Page, as: 'Roll' | 'Rows' | 'Automation') {
  await view(page, 'Notes')
  await page.getByRole('group', { name: 'Show the notes as' }).getByRole('button', { name: as, exact: true }).click()
}
const STAGES = {
  Source: ['Oscillator A', 'Oscillator B', 'Noise', 'Sampler', 'Grains', 'Mixer'], Tone: ['Filter', 'Envelope 1', 'Envelope 2', 'VCA'],
  Motion: ['LFO 1', 'LFO 2', 'Utility', 'Control', 'Arpeggiator'], Effects: ['Drive', 'Phaser', 'Chorus', 'Delay', 'Reverb', 'Output'],
} as const
/** Name, length, swing and what empties the open pattern: behind the sign after the patterns, or behind its name on a phone. */
export async function pattern(page: Page) {
  const all = page.locator('.pat-more')
  await all.getByRole('button').first().click()
  return all.locator(':popover-open')
}
export async function steps(page: Page, n: number) {
  const box = await pattern(page)
  await box.getByLabel('Steps', { exact: true }).selectOption(`${n}`)
  await page.keyboard.press('Escape')
  await expect(box).toHaveCount(0)
}
/** The word under the notes for what is to be done to them. */
export async function foot(page: Page, name: 'Note' | 'Phrase' | 'Rhythm' | 'Variation' | 'Feel') {
  const open = page.locator('.foot-open')
  if (await open.isVisible()) await open.click()
  await page.getByRole('group', { name: 'What to change' }).getByRole('button', { name, exact: true }).click()
}
/** A scene is chosen first; what can be done to it stands in one line under the song. */
export const scene = (page: Page, n: number) => page.getByRole('list', { name: 'Scenes' }).getByRole('button', { name: new RegExp(`^Scene ${n}, \\d`) }).click()
export const clear = async (page: Page) => (await pattern(page)).getByRole('button', { name: 'Clear', exact: true }).click()
/** What is set once beside the notes: quantize, step input, follow, key and scale. */
export async function tools(page: Page) {
  await page.getByRole('button', { name: 'Tools', exact: true }).click()
  return page.locator(':popover-open')
}
export async function stepInput(page: Page) {
  await (await tools(page)).getByRole('button', { name: 'Step input' }).click()
  await page.keyboard.press('Escape')
}
export type Module = (typeof STAGES)[keyof typeof STAGES][number]
/** All twenty-one modules, in the order of the signal. */
export const MODULES = Object.values(STAGES).flat() as Module[]
/** The module that leads a stage, with all of its controls. Each of the others has its name as the way to it. */
export const module = (page: Page, name: Module) => page.locator('.lead').and(page.getByRole('region', { name, exact: true }))
/** Goes to the stage of a module, if it is not open, and lets the module lead there. */
export async function lead(page: Page, name: Module) {
  const at = (Object.keys(STAGES) as (keyof typeof STAGES)[]).find((k) => (STAGES[k] as readonly string[]).includes(name))!, box = module(page, name)
  if (await station(page, at).getAttribute('aria-current') !== 'page') await station(page, at).click()
  await expect(page.locator('.lead')).toBeVisible()
  if (!(await box.count())) await page.locator('nav[aria-label="Module"], .beside-lead, .rack > .sub').getByRole('button', { name: new RegExp(`(^|, )${name}( ?, o(n|ff))?$`) }).filter({ visible: true }).first().click()
  await expect(box).toBeVisible()
  return box
}
/** Turns the sound on and waits for it: what is pressed earlier may be dropped when a machine is slow to start. */
export async function turnOn(page: Page) {
  await page.getByRole('button', { name: 'Turn on sound' }).click()
  // A small screen keeps Mute in the menu: there the plate that turned the sound on says so, from the same state.
  await expect(page.locator('.mute[data-sound="running"]').or(page.getByRole('region', { name: 'Sound', exact: true }).getByRole('status').filter({ hasText: 'Sound is on' })).first()).toBeVisible()
}

/** Brings a page of the MIDI window, or a panel that shares its place at the bench, to the front. */
export const tab = (page: Page, name: string) => page.locator('.panel-tabs').getByRole('button', { name, exact: true }).click()
