import { type Browser, type Page, test as base, expect } from '@playwright/test'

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
        const now = [document.querySelector('.go')?.textContent, document.querySelector<HTMLElement>('.mute')?.dataset.sound, ...[...document.querySelectorAll('.notices .notice p')].map((x) => x.textContent)].join(' | ')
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
  // A small screen opens on the display and loads the instrument's picture only when asked.
  const small = await page.evaluate(() => matchMedia('(max-width: 900px), (max-height: 480px)').matches)
  await expect(page.locator(small ? '.screen' : '.flat-note')).toBeVisible({ timeout: 30000 })
}
/** Presses an entry of the menu in the top bar. */
export async function menu(page: Page, name: string) {
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.locator('.menu').getByRole('button', { name, exact: true }).click()
}
/** The instrument's own window for a question. */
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
export const view = (page: Page, name: string) => page.getByRole('navigation', { name: 'Views' }).getByRole('button', { name, exact: true }).click()
/** Turns the sound on and waits for it: what is pressed earlier may be dropped when a machine is slow to start. */
export async function turnOn(page: Page) {
  await page.getByRole('button', { name: 'Turn on sound' }).click()
  await expect(page.locator('.mute').first()).toHaveAttribute('data-sound', 'running')
}

/** On a wide screen, brings the panel with this name to the front of the place it shares. */
export const tab = (page: Page, name: string) => page.locator('.panel-tabs').getByRole('button', { name, exact: true }).click()

/** Phones show one section of Sequence at a time. */
export const section = (page: Page, name: string) => page.getByRole('navigation', { name: 'Sections of Sequence' }).getByRole('button', { name, exact: true }).tap()
