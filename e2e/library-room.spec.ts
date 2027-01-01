import type { Page } from '@playwright/test'
import { expect, menu, openFlat, openSounds, test, view } from './app.ts'

/** The library, the menu, help and the keyboard: everything can be reached, seen and understood where it stands. */
const library = async (page: Page) => { await menu(page, 'Sound library'); await expect(page.locator('.dialog .browser')).toBeVisible() }
const notes = (page: Page) => page.locator('.dialog .sounds > li')
const whole = async (page: Page) => { const h = page.viewportSize()!.height; let n = 0; for (const li of (await notes(page).all()).slice(0, 12)) { const r = (await li.boundingBox())!; if (r.y >= 0 && r.y + r.height <= h) n++ } return n }

test('the nine places of the library are in order on a phone: a cap that brings them down as a bank upright, all in sight, and a column on its side', async ({ page }) => {
  for (const [width, height, least] of [[390, 664, 4], [844, 390, 2]] as const) {
    await page.setViewportSize({ width, height })
    await openFlat(page)
    await library(page)
    const row = page.getByRole('navigation', { name: 'Library', exact: true }), cap = row.getByRole('button', { name: /^Place: / })
    // Upright the nine come down from the cap of the open place; on its side they are a column already.
    if (await cap.count()) await cap.click()
    const all = row.locator('button:not(.place-now)')
    await expect(all).toHaveCount(9)
    // All at one moment: the window still slides in, and nine questions one after the other would each see it at another height.
    const at = await all.evaluateAll((list) => list.map((b) => { const r = b.getBoundingClientRect(); return [r.x, r.y] }))
    if (width > height) expect(Math.max(...at.map(([x]) => x)) - Math.min(...at.map(([x]) => x))).toBeLessThan(2)
    else expect(new Set(at.map(([, y]) => Math.round((y - at[0][1]) / 10))).size, 'rows').toBe(2)
    await page.locator('.dialog').evaluate((d) => Promise.all(d.getAnimations().map((a) => a.finished)))
    // Upright nothing has to be pushed to see where one can go.
    if (width < height) for (const b of await all.all()) await expect(b).toBeInViewport({ ratio: 1 })
    expect(await whole(page)).toBeGreaterThanOrEqual(least)
    await all.last().scrollIntoViewIfNeeded()
    await all.last().click()
    await expect(page.locator('.dialog')).toContainText('A bass from one wave')
    if (!(await cap.count())) await expect(row.getByRole('button', { name: 'Lessons' })).toBeInViewport({ ratio: 0.9 })
  }
})
test('an open filter leads back to the list, and says how many sounds are in it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 })
  await openFlat(page)
  await library(page)
  await page.locator('.dialog').getByRole('button', { name: /^Narrow/ }).click()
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
  await openSounds(page)
  await expect(page.locator('.side .sound b').first()).toBeVisible()
  expect(await page.locator('.side .sound b').evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent))).toEqual([])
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
  await view(page, 'Tone')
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
  const demo = page.getByRole('button', { name: /^Hear a demo( song)?$/i })
  await expect(demo).toBeInViewport({ ratio: 1 })
  expect(await demo.evaluate((b) => b.scrollWidth - b.clientWidth)).toBeLessThanOrEqual(0)
})
test('a phone writes every name of the demo song whole', async ({ page }) => {
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 800 })
    await openFlat(page)
    const all = page.locator('.voices .line-pick'), n = await all.count()
    expect(n).toBe(4)
    for (let i = 0; i < n; i++) {
      await all.nth(i).click()
      const name = page.locator('.sound-name b')
      // The name of each instrument is said with its letter, and that of its sound stands large under it.
      await expect(all.nth(i)).toHaveAccessibleName(/^Instrument [A-D] ?, .{3,}/)
      expect(await name.evaluate((e) => [e, e.parentElement!].filter((x) => x.scrollWidth > x.clientWidth + 1 || (x.scrollHeight > x.clientHeight + 1 && getComputedStyle(x).overflow !== 'visible')).map((x) => x.textContent)), `${width} ${i}`).toEqual([])
    }
  }
})
test('Escape shuts the list of sounds beside the instrument, and the focus goes back to the name of the sound', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openFlat(page)
  await openSounds(page)
  const side = page.getByRole('complementary', { name: 'Sounds' })
  await expect(side).toBeVisible()
  await side.locator('.sound').first().focus()
  await page.keyboard.press('Escape')
  await expect(side).toHaveCount(0)
  await expect(page.locator('.sound-name').first()).toBeFocused()
})
