import type { Page } from '@playwright/test'
import { expect, menu, openFlat, test, view } from './app.ts'

/** The library, the menu, help and the keyboard: everything can be reached, seen and understood where it stands. */
const library = async (page: Page) => { await menu(page, 'Sound library'); await expect(page.locator('.dialog .browser')).toBeVisible() }
const notes = (page: Page) => page.locator('.dialog .sounds > li')
const whole = async (page: Page) => { const h = page.viewportSize()!.height; let n = 0; for (const li of (await notes(page).all()).slice(0, 12)) { const r = (await li.boundingBox())!; if (r.y >= 0 && r.y + r.height <= h) n++ } return n }

test('the nine places of the library are one row to push on a phone, upright and on its side', async ({ page }) => {
  for (const [width, height, least] of [[390, 664, 4], [844, 390, 2]] as const) {
    await page.setViewportSize({ width, height })
    await openFlat(page)
    await library(page)
    const row = page.getByRole('navigation', { name: 'Library', exact: true }), all = row.getByRole('button')
    await expect(all).toHaveCount(9)
    // All at one moment: the window still slides in, and nine questions one after the other would each see it at another height.
    // Not rounded: on its way the row can stand at half a pixel, and nine roundings need not agree.
    expect(await all.evaluateAll((list) => { const y = list.map((b) => b.getBoundingClientRect().y); return Math.max(...y) - Math.min(...y) })).toBeLessThan(2)
    await page.locator('.dialog').evaluate((d) => Promise.all(d.getAnimations().map((a) => a.finished)))
    expect(await whole(page)).toBeGreaterThanOrEqual(least)
    await all.last().scrollIntoViewIfNeeded()
    await all.last().click()
    await expect(page.locator('.dialog')).toContainText('A bass from one wave')
    await expect(row.getByRole('button', { name: 'Lessons' })).toBeInViewport({ ratio: 0.9 })
  }
})
test('an open filter leads back to the list, and says how many sounds are in it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await openFlat(page)
  await library(page)
  await page.locator('.dialog').getByRole('button', { name: /^Filter/ }).click()
  const show = page.getByRole('button', { name: /^Show \d+ sounds$/ })
  await expect(show).toBeInViewport()
  await show.click()
  await expect(show).toHaveCount(0)
  await expect(notes(page).first()).toBeInViewport()
})
test('a search that finds nothing says so under the field, and one press clears it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openFlat(page)
  await library(page)
  const box = page.locator('.dialog'), field = box.getByRole('searchbox', { name: 'Search sounds' })
  await field.fill('xyzzy')
  const says = box.getByText('No sound is called or described as “xyzzy”.'), at = (await field.boundingBox())!
  expect((await says.boundingBox())!.y - at.y - at.height).toBeLessThan(40)
  await box.getByRole('button', { name: 'Clear search' }).click()
  await expect(field).toHaveValue('')
  await expect(field).toBeFocused()
  await expect(notes(page).first()).toBeVisible()
})
test('no name of a sound is cut in the panel', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await openFlat(page)
  expect(await page.locator('.side .sound b, .panel .sound b').evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent))).toEqual([])
})
test('the whole menu is seen at once on a wide screen, and help is near the top on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 })
  await openFlat(page)
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  const box = page.locator('.menu')
  await expect(box).toBeVisible()
  expect(await box.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0)
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await expect(box.getByRole('button', { name: 'How to play' })).toBeInViewport()
})
test('help speaks of the project that is open', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openFlat(page, './')
  await menu(page, 'How to play')
  const help = page.getByRole('dialog')
  await expect(help).toContainText('This project has no notes yet')
  await help.getByRole('button', { name: 'Hear a demo song' }).click()
  await expect(help).toHaveCount(0)
  await expect(page.locator('.proj')).toContainText('Paper Lanterns')
  await menu(page, 'How to play')
  await expect(help).toContainText('Press Play to hear “Paper Lanterns”')
})
test('Tab meets the keyboard once, and the arrows play the way along it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openFlat(page)
  await view(page, 'Shape')
  const keys = page.getByRole('group', { name: 'Keyboard', exact: true })
  await expect(keys.locator('button[tabindex="0"]')).toHaveCount(1)
  await keys.locator('button[tabindex="0"]').focus()
  const from = Number(await page.locator(':focus').getAttribute('data-note'))
  await page.keyboard.press('ArrowRight')
  await expect(page.locator(':focus')).toHaveAttribute('data-note', String(from + 1))
  await page.keyboard.press('ArrowUp')
  await expect(page.locator(':focus')).toHaveAttribute('data-note', String(from + 13))
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => !!document.activeElement?.closest('.keys'))).toBe(false)
})
test('a lesson marks Play until it is pressed', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openFlat(page)
  await menu(page, 'Lessons')
  await page.getByRole('dialog').getByRole('button', { name: /A bass from one wave/ }).click()
  const go = page.locator('.go:visible').first()
  await expect(go).toHaveClass(/pointed/)
  await go.click()
  await expect(go).not.toHaveClass(/pointed/)
  await expect(page.getByRole('region', { name: /^Lesson/ })).toContainText('Done')
})
test('a first visit on a phone on its side is offered a song too', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 })
  await openFlat(page, './')
  const demo = page.getByRole('button', { name: 'Hear a demo' })
  await expect(demo).toBeInViewport({ ratio: 1 })
  expect(await demo.evaluate((b) => b.scrollWidth - b.clientWidth)).toBeLessThanOrEqual(0)
})
test('a phone writes every name of the demo song whole in the header', async ({ page }) => {
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 800 })
    await openFlat(page)
    expect(await page.locator('.top .part-name').evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1).map((e) => e.textContent)), String(width)).toEqual([])
  }
})
