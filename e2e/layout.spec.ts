import type { Browser, Locator, Page } from '@playwright/test'
import { edge, expect, foot, line, notes, openFlat, station, test, turnOn, view } from './app.ts'
import { type Found, faults } from './layout-check.ts'

/**
 * One walk through every place, window and menu at each size the owner named. It looks for what an eye would call careless: a name that
 * is cut, a key that leaves its plate, two that share a place, one too small for a finger, a row whose keys do not stand level.
 * What is meant to be so is named with its reason in layout-check.ts.
 */
const COARSE = [[320, 568], [360, 740], [360, 800], [375, 667], [375, 812], [390, 844], [414, 896], [430, 932], [667, 375], [844, 390], [932, 430], [768, 1024], [1024, 768]]
/** With a mouse. Among them the edges where the page changes its composition: 901, 1001 x 640 and a line below it, 1120, 1180 and 1181. */
const FINE = [[901, 700], [1001, 640], [1001, 639], [1120, 700], [1140, 800], [1180, 800], [1181, 800], [1280, 720], [1440, 900], [1920, 1080], [2560, 1440]]
const PLACES = ['Play', 'Roll', 'Rows', 'Automation', 'Source', 'Tone', 'Motion', 'Effects', 'Mix', 'Song', 'Cables', 'Studio'] as const
/** They act at once, and have no window of their own. */
const ACTS = /^(Undo|Redo|Save now|New project|Close menu|Full screen|Leave full screen|Look at the instrument in 3D|Restart the sound|Turn (on|off) (the )?sound|Install|Silence everything|Stop every sound)/

async function open(browser: Browser, [width, height]: number[], coarse: boolean, scale = 1) {
  const name = browser.browserType().name(), context = await browser.newContext({ viewport: { width, height }, hasTouch: coarse, ...(name === 'firefox' ? {} : { isMobile: coarse }), deviceScaleFactor: scale, reducedMotion: 'reduce' }), page = await context.newPage(), wrong: string[] = []
  page.on('pageerror', (e) => wrong.push(String(e)))
  return { page, wrong }
}
const rest = (page: Page) => page.waitForTimeout(120)
/** Lines for a person: what, which, where on the page, and at which stop. The same fault at several stops is one line. */
class List {
  private all = new Map<string, string[]>()
  add(stop: string, found: Found[]) { for (const f of found) { const k = `${f.kind}: ${f.what} @ ${f.at}`; this.all.set(k, [...(this.all.get(k) ?? []), stop]) } }
  lines() { return [...this.all].map(([k, at]) => `${k} | ${at.length > 3 ? `${at.slice(0, 3).join(', ')} and ${at.length - 3} more` : at.join(', ')}`).sort() }
}
const go = (page: Page, at: (typeof PLACES)[number]) => (at === 'Roll' || at === 'Rows' || at === 'Automation' ? notes(page, at) : view(page, at))
/** Every menu that a key on this page opens, one after the other. */
async function menus(page: Page, stop: string, coarse: boolean, list: List, done: Set<string>) {
  const keys = page.locator('.case [popovertarget]:visible')
  for (let i = 0; i < await keys.count(); i++) {
    const key = keys.nth(i), name = (await key.getAttribute('aria-label') ?? await key.textContent() ?? '').trim(), id = `${await key.getAttribute('title') ?? name}`
    if (done.has(id) || await key.isDisabled()) continue
    done.add(id)
    await key.click({ timeout: 4000 }).catch(() => list.add(stop, [{ kind: 'covered', what: `the key of the menu ${name} cannot be pressed`, at: '' }]))
    await rest(page)
    if (await page.locator(':popover-open').count()) list.add(`${stop}, menu ${name}`, await faults(page, coarse, ':popover-open'))
    await page.keyboard.press('Escape')
  }
}
/** The first page as a visitor finds it, and then without the plate that turns the sound on: it lies over the place until it is used. */
async function begin(page: Page, coarse: boolean, list: List) {
  await rest(page)
  list.add('Play, sound off', await faults(page, coarse))
  await turnOn(page)
  await page.getByRole('button', { name: 'Done', exact: true }).click({ timeout: 15000 }).catch(() => {})
  await expect(page.locator('.gate')).toHaveCount(0, { timeout: 15000 })
}
async function places(page: Page, coarse: boolean, list: List, only: readonly (typeof PLACES)[number][] = PLACES, withMenus = true) {
  const done = new Set<string>()
  for (const at of only) {
    if (at === 'Studio' && !(await station(page, 'Studio').count())) continue
    await go(page, at)
    await rest(page)
    const words = page.getByRole('navigation', { name: 'Module' }).getByRole('button')
    for (let i = 0; i < Math.max(1, await words.count()); i++) {
      if (await words.count()) { await words.nth(i).click(); await rest(page) }
      list.add(`${at}${await words.count() ? ` ${i + 1}` : ''}`, await faults(page, coarse))
      if (withMenus) await menus(page, at, coarse, list, done)
      if (at === 'Roll') {
        for (const word of ['Phrase', 'Rhythm', 'Variation', 'Feel', 'Note'] as const) { await foot(page, word); await rest(page); list.add(`Roll, ${word}`, await faults(page, coarse)) }
        // On a low screen the editing has the whole place until it is closed.
        const shut = page.getByRole('button', { name: 'Close editing' })
        if (await shut.isVisible()) { await shut.click(); await rest(page) }
      }
    }
  }
  // The front edge as pads and as steps, and folded away.
  await view(page, 'Play')
  for (const as of ['pads', 'steps', 'keys'] as const) { await edge(page).getByRole('button', { name: as, exact: true }).click(); await rest(page); list.add(`Play, ${as}`, await faults(page, coarse)) }
}
async function windows(page: Page, coarse: boolean, list: List) {
  const burger = page.getByRole('button', { name: 'Menu', exact: true }), box = page.getByRole('dialog')
  await burger.click()
  await rest(page)
  list.add('Menu', await faults(page, coarse, '.menu'))
  const names = (await page.locator('.menu button').evaluateAll((all) => all.filter((e) => e.checkVisibility() && !(e as HTMLButtonElement).disabled).map((e) => (e.getAttribute('aria-label') ?? e.textContent ?? '').trim()))).filter((n) => n && !ACTS.test(n))
  await page.keyboard.press('Escape')
  const seen = new Set<string>()
  for (const name of names) {
    await burger.click()
    await page.locator('.menu').getByRole('button', { name, exact: true }).first().click()
    await rest(page)
    if (!(await box.count())) { await page.keyboard.press('Escape'); continue }
    const pages = box.last().locator('nav button, [role=tab], .panel-tabs button'), n = await pages.count()
    for (let i = 0; i < Math.max(1, n); i++) {
      const sub = n ? (await pages.nth(i).textContent() ?? '').trim() : ''
      if (n) { if (!(await pages.nth(i).isVisible())) continue; if (seen.has(sub)) continue; seen.add(sub); await pages.nth(i).click(); await rest(page) }
      if (!(await box.count())) break
      list.add(`window ${name}${sub ? `, ${sub}` : ''}`, await faults(page, coarse, 'dialog[open]'))
    }
    for (let i = 0; i < 3 && await box.count(); i++) { await page.keyboard.press('Escape'); await rest(page) }
  }
  // Windows with a key of their own beside what they are about.
  await view(page, 'Play')
  const hands = page.locator('.play-hands'), own: [string, Locator, Locator?][] = [['MIDI', page.locator('.tools .midi-light')], ['Save sound', page.locator('.who').getByRole('button', { name: /^Save sound/ })], ['All keys', edge(page).getByRole('button', { name: /^All keys/ })], ['Macros', hands.getByRole('button', { name: 'Edit macros' }), hands.getByRole('button', { name: 'Macros', exact: true })]]
  for (const [name, key, before] of own) {
    if (!(await (before ?? key).isVisible())) continue
    await before?.click()
    await key.click()
    await rest(page)
    list.add(`window ${name}`, await faults(page, coarse, 'dialog[open]'))
    for (let i = 0; i < 3 && await box.count(); i++) { await page.keyboard.press('Escape'); await rest(page) }
  }
}

for (const [sizes, coarse] of [[COARSE, true], [FINE, false]] as const) for (const size of sizes) {
  test(`${size[0]} x ${size[1]}: every place, window and menu stands as it should`, async ({ browser }) => {
    test.setTimeout(300000)
    const { page, wrong } = await open(browser, size, coarse), list = new List()
    await openFlat(page)
    await begin(page, coarse, list)
    await places(page, coarse, list)
    await windows(page, coarse, list)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
    expect(wrong).toEqual([])
    expect(list.lines()).toEqual([])
    await page.context().close()
  })
}
for (const [size, coarse] of [[[390, 844], true], [[1024, 768], true], [[1280, 720], false]] as [number[], boolean][]) test(`${size[0]} x ${size[1]}: while the key for the sound lies on the glass, nothing under it can be reached`, async ({ browser }) => {
  const { page } = await open(browser, size, coarse), under = page.locator('.machine .window'), gate = page.locator('.gate.on-glass')
  await openFlat(page)
  // Where the key has a place of its own nothing lies under it, and the glass is there for everyone.
  if (!(await gate.count())) { await expect(under).not.toHaveAttribute('inert'); return page.context().close() }
  await expect(under).toHaveAttribute('inert')
  const n = await page.locator('button, input, select, a[href], [tabindex="0"]').filter({ visible: true }).count(), met = new Set<string>()
  for (let i = 0; i < n; i++) {
    await page.keyboard.press('Tab')
    met.add(await page.evaluate(() => { const e = document.activeElement!; return e.closest('.machine .window') ? 'under the key' : e.closest('.gate') ? 'the key' : 'elsewhere' }))
  }
  expect([...met].sort()).toEqual(['elsewhere', 'the key'])
  await turnOn(page)
  await expect(under).not.toHaveAttribute('inert')
  await page.context().close()
})
test('1440 x 900 at a browser zoom of 200 %: every place, window and menu stands as it should', async ({ browser }) => {
  test.setTimeout(300000)
  const { page, wrong } = await open(browser, [720, 450], false, 2), list = new List()
  await openFlat(page)
  await begin(page, false, list)
  await places(page, false, list)
  await windows(page, false, list)
  expect(wrong).toEqual([])
  expect(list.lines()).toEqual([])
  await page.context().close()
})
for (const [size, coarse] of [[[390, 844], true], [[1440, 900], false]] as const) {
  test(`${size[0]} wide: letters that arrive late move no control, and nothing is cut before they do`, async ({ browser }) => {
    test.setTimeout(120000)
    const { page } = await open(browser, [...size], coarse), list = new List()
    let let_go = () => {}
    const wait = new Promise<void>((ok) => { let_go = ok })
    await page.route(/\.woff2?($|\?)/, async (r) => { await wait; await r.continue() })
    await openFlat(page)
    await rest(page)
    const where = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.case button, .case select, .case .dial')].filter((e) => e.checkVisibility()).map((e) => { const r = e.getBoundingClientRect(); return { name: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 30), x: r.x, y: r.y } }))
    const before = await where()
    list.add('before the letters', await faults(page, coarse))
    let_go()
    await page.evaluate(() => document.fonts.ready)
    await expect.poll(() => page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loading').length)).toBe(0)
    await rest(page)
    const after = await where()
    list.add('with the letters', await faults(page, coarse))
    // A key may become a little wider or narrower with its word. No row moves up or down.
    const moved = before.flatMap((b, i) => (after[i] && after[i].name === b.name && Math.abs(after[i].y - b.y) > 2 ? [`${b.name}: ${Math.round(after[i].y - b.y)} px`] : []))
    expect.soft(moved).toEqual([])
    expect(list.lines()).toEqual([])
    await page.context().close()
  })
  test(`${size[0]} wide: a sound of 40 letters and a project of 60 fit every place`, async ({ browser }) => {
    test.setTimeout(180000)
    const { page } = await open(browser, [...size], coarse), list = new List(), sound = 'Extraordinarily wide harmonium reverie 7', project = 'Nachtspaziergang durch die Speicherstadt, dritte Fassung neu'
    expect([sound.length, project.length]).toEqual([40, 60])
    await openFlat(page)
    await begin(page, coarse, list)
    await page.locator('.who').getByRole('button', { name: /^Save sound/ }).click()
    await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill(sound)
    await page.getByRole('dialog').getByRole('button', { name: 'Save sound' }).click()
    await page.getByRole('button', { name: 'Menu', exact: true }).click()
    await page.locator('.menu').getByRole('button', { name: 'Projects', exact: true }).click()
    await page.getByRole('dialog').getByLabel('Name', { exact: true }).first().fill(project)
    list.add('window Projects', await faults(page, coarse, 'dialog[open]'))
    for (let i = 0; i < 3 && await page.getByRole('dialog').count(); i++) { await page.keyboard.press('Escape'); await rest(page) }
    await expect(page.locator('.sound-name b')).toHaveText(sound)
    await places(page, coarse, list, PLACES, false)
    expect(list.lines()).toEqual([])
    await page.context().close()
  })
  test(`${size[0]} wide: every finish keeps everything in its place`, async ({ browser }) => {
    test.setTimeout(180000)
    const { page } = await open(browser, [...size], coarse), list = new List()
    await openFlat(page)
    await begin(page, coarse, list)
    for (const skin of ['signal', 'ivory', 'graphite', 'olive', 'cobalt']) {
      await page.evaluate((id) => { document.documentElement.dataset.skin = id }, skin)
      for (const at of ['Play', 'Roll', 'Tone', 'Mix', 'Song', 'Cables'] as const) { await go(page, at); await rest(page); list.add(`${skin}, ${at}`, await faults(page, coarse)) }
    }
    await expect(line(page)).toBeVisible()
    expect(list.lines()).toEqual([])
    await page.context().close()
  })
}
