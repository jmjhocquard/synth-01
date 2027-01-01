import { expect, type Page } from '@playwright/test'
import { test } from './app.ts'

const open = async (page: Page) => { await page.goto('#demo'); await expect(page.locator('.screen').first()).toBeVisible() }
const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first().click()

/** What moves, and for how long, in the frame after `act`. Movements are held, so that a slow machine sees the same as a fast one. */
const moves = (page: Page, sel: string) => page.evaluate((sel) => document.getAnimations().filter((a) => (a.effect as KeyframeEffect).target?.matches(sel)).map((a) => (a as CSSTransition).transitionProperty ?? (a as CSSAnimation).animationName ?? 'script'), sel)
/** Keeps what leaves, and when it came. */
const watchLeaving = (page: Page) => page.evaluate(() => {
  const seen: string[] = []
  Object.assign(window, { seen })
  new MutationObserver((all) => { for (const m of all) for (const n of m.addedNodes) if (n instanceof HTMLElement && n.classList.contains('leaving')) seen.push(`${n.className} ${Math.round(n.getBoundingClientRect().width)}`) }).observe(document.documentElement, { childList: true, subtree: true })
})
const left = (page: Page) => page.evaluate(() => (window as unknown as { seen: string[] }).seen)
const close = (page: Page) => page.getByRole('dialog').getByRole('button', { name: 'Close' })
const settings = async (page: Page) => { await click(page, 'Menu'); await page.locator('.menu').getByRole('button', { name: 'Settings' }).click(); await expect(page.getByRole('dialog')).toBeVisible() }

test('a window that closes sinks where it stood, and nothing waits for it', async ({ page }) => {
  await open(page)
  await watchLeaving(page)
  await settings(page)
  const wide = Math.round((await page.getByRole('dialog').boundingBox())!.width)
  await close(page).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await left(page)).toEqual([`sinking leaving ${wide}`])
  await expect(page.locator('.leaving')).toHaveCount(0)
})

test('what a key opens or closes is there at once, and a pointer brings the movement back', async ({ page }) => {
  await open(page)
  await watchLeaving(page)
  const menu = page.getByRole('button', { name: 'Menu', exact: true })
  await menu.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.menu')).toBeVisible()
  expect(await moves(page, '.menu')).toEqual([])
  await page.keyboard.press('Escape')
  await settings(page)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await left(page)).toEqual([])
  await settings(page)
  await close(page).click()
  expect(await left(page)).toHaveLength(1)
})

test('playing notes with the letters does not count as working with keys', async ({ page }) => {
  await open(page)
  await page.keyboard.press('a')
  expect(await page.evaluate(() => document.documentElement.dataset.by)).toBeUndefined()
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => document.documentElement.dataset.by)).toBe('keys')
})

/** Without `overlay` (Firefox 162) a closed panel leaves the top layer at once: it is gone in the same frame instead of fading. */
const fades = (page: Page) => page.evaluate(() => CSS.supports('overlay', 'auto'))

test('a small panel grows out of its key, and turns round where it is when it is opened again', async ({ page }) => {
  await open(page)
  await click(page, 'Shape')
  const key = page.getByRole('button', { name: 'Vary' }).first(), pop = page.locator('.pop:popover-open')
  await key.click()
  await expect(pop).toBeVisible()
  const k = (await key.boundingBox())!, { x, at } = await pop.evaluate((e) => ({ x: (e as HTMLElement).offsetLeft, at: Number.parseFloat((e as HTMLElement).style.transformOrigin) }))
  expect(Math.abs(x + at - (k.x + k.width / 2))).toBeLessThan(2)
  if (!await fades(page)) {
    await pop.evaluate((e) => (e as HTMLElement).hidePopover())
    expect(await page.locator('.pop:popover-open').count()).toBe(0)
    await key.click()
    await expect(pop).toHaveCSS('opacity', '1')
    return
  }
  const turned = await pop.evaluate(async (e) => {
    const p = e as HTMLElement, frame = () => new Promise((r) => requestAnimationFrame(r)), show = () => Number(getComputedStyle(p).opacity)
    await Promise.all(p.getAnimations().map((a) => a.finished))
    p.hidePopover()
    await frame()
    for (const a of p.getAnimations()) { a.pause(); a.currentTime = 40 }
    const half = show()
    p.showPopover()
    return { half, next: show() }
  })
  expect(turned.half).toBeGreaterThan(0)
  expect(turned.half).toBeLessThan(1)
  expect(Math.abs(turned.next - turned.half)).toBeLessThan(0.15)
})

test('a message that is dismissed fades where it stood', async ({ page }) => {
  await page.addInitScript(() => { Object.assign(navigator, { requestMIDIAccess: async () => ({ inputs: new Map([['k', { id: 'k', name: 'Test keys', manufacturer: '', state: 'connected', onmidimessage: null }]]), outputs: new Map(), onstatechange: null }) }) })
  await open(page)
  await watchLeaving(page)
  await click(page, 'Menu')
  await page.locator('.menu').getByRole('button', { name: 'MIDI' }).click()
  await click(page, 'Connect MIDI')
  const message = page.locator('.notices [data-notice]').first()
  await expect(message).toBeVisible()
  await message.getByRole('button', { name: 'Dismiss' }).click()
  expect((await left(page)).filter((s) => s.startsWith('notice'))).toHaveLength(1)
  await expect(page.locator('.leaving')).toHaveCount(0)
})

test('the drawer keeps its columns while it goes, and another view is there at once', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  await click(page, 'Menu')
  if (!await fades(page)) expect(await page.locator('.menu').evaluate((e) => { (e as HTMLElement).hidePopover(); return getComputedStyle(e).display })).toBe('none')
  else {
  const places = await page.locator('.menu').evaluate(async (e) => {
    const m = e as HTMLElement, at = () => [...m.querySelectorAll('section')].map((s) => [s.offsetLeft, s.offsetTop].join())
    await Promise.all(m.getAnimations().map((a) => a.finished))
    const before = at()
    m.hidePopover()
    await new Promise((r) => requestAnimationFrame(r))
    for (const a of m.getAnimations()) { a.pause(); a.currentTime = 30 }
    const during = at()
    for (const a of m.getAnimations()) a.finish()
    return { before, during }
  })
  expect(places.during).toEqual(places.before)
  }
  await click(page, 'Shape')
  expect(await page.locator('.shape').evaluate((e) => getComputedStyle(e).opacity)).toBe('1')
  expect(await moves(page, '.panel *:not(button):not(input)')).toEqual([])
})

test('the key of a module\'s wiring is named by the module, not by its sign', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  await click(page, 'Shape')
  await expect(page.getByRole('button', { name: 'Wiring of Filter', exact: true })).toBeVisible()
})
