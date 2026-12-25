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
  problems: [async ({ page, browserName }, use) => {
    const list: string[] = []
    // Browsers tell little about a failed promise, so the page notes when and why for the message.
    const trail: string[] = []
    await page.addInitScript(() => {
      const note = (kind: string, why: unknown) => console.debug(`trail ${kind} ${Object.prototype.toString.call(why)} ${String(why)} ${(why as Error)?.stack ?? ''} ${document.readyState} ${Math.round(performance.now())} ms`)
      addEventListener('unhandledrejection', (e) => note('rejection', e.reason))
      addEventListener('error', (e) => note(`error ${e.filename}:${e.lineno}`, e.error))
      addEventListener('pagehide', () => note('page left', ''))
      addEventListener('pageshow', () => note('page shown', ''))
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
    expect(list, trail.join('\n')).toEqual([])
  }, { auto: true }],
})
export { expect }

/** Opens the app without WebGL work: the browser is told it has no WebGL, so the flat panel takes over. */
export async function openFlat(page: Page) {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith('webgl') ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...rest)
    } as typeof real
  })
  await page.goto('./')
  // A small screen opens on the display and loads the instrument's picture only when asked.
  const small = await page.evaluate(() => matchMedia('(max-width: 900px), (max-height: 480px)').matches)
  await expect(page.locator(small ? '.screen' : '.flat-note')).toBeVisible({ timeout: 30000 })
}
/** Presses an entry of the menu in the top bar. */
export async function menu(page: Page, name: string) {
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.locator('.menu').getByRole('button', { name, exact: true }).click()
}
/** Opens the drawing of the instrument on a small screen. */
export const look = (page: Page) => page.getByRole('button', { name: '3D', exact: true }).click()
/** How far the middle of the page is scrolled. The page itself never is, except at extreme zoom. */
export const scrolled = (page: Page) => page.evaluate(() => Math.max(document.querySelector('#main')!.scrollTop, scrollY))
/** Lit part of the output meter, 0 to 1. */
export const level = (page: Page) => page.evaluate(() => {
  const c = document.querySelector<HTMLCanvasElement>('.meter canvas')!, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data
  let lit = 0
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128 && d[i + 1] > 140 && d[i] < 200) lit++
  return lit / (d.length / 4)
})
export const heard = (page: Page) => expect.poll(() => level(page), { intervals: [50] }).toBeGreaterThan(0.02)
export const silent = (page: Page) => expect.poll(() => level(page), { intervals: [100] }).toBe(0)
export const view = (page: Page, name: string) => page.getByRole('navigation', { name: 'Views' }).getByRole('button', { name, exact: true }).click()
