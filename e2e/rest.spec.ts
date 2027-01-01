import type { Page } from '@playwright/test'
import { expect, instruments, lead, menu, openFlat, test, turnOn } from './app.ts'

/** What no other file looks at: rows of .claude/release/rui-matrix.md that had pictures only. */
const box = (page: Page) => page.getByRole('dialog')

test('a silent export says why, saves nothing by itself, and can be saved all the same', async ({ page }) => {
  await openFlat(page)
  for (const mute of await instruments(page).getByRole('button', { name: /^Mute/ }).all()) await mute.click()
  await menu(page, 'Export and record')
  let saved = 0
  page.on('download', () => { saved++ })
  await box(page).getByRole('button', { name: /^Export/ }).last().click()
  const said = box(page).getByRole('alert')
  await expect(said).toContainText('would be silent', { timeout: 60000 })
  await expect(said.getByRole('listitem')).not.toHaveCount(0)
  expect(saved).toBe(0)
  const file = page.waitForEvent('download', { timeout: 60000 })
  await said.getByRole('button', { name: 'Export silence anyway' }).click()
  expect((await file).suggestedFilename()).toMatch(/\.(wav|flac|mp3)$/)
})
test('the sound check says that the speakers are muted, and lets the sound through', async ({ page }) => {
  await openFlat(page)
  await turnOn(page)
  await page.keyboard.press('Shift+M')
  await menu(page, 'I hear nothing')
  await expect(box(page)).toContainText('The speakers are muted.')
  await box(page).getByRole('button', { name: 'Let the sound through' }).click()
  await expect(box(page)).not.toContainText('The speakers are muted.')
  await page.keyboard.press('Escape')
  await expect(page.locator('.mute')).toHaveAttribute('aria-pressed', 'false')
})
test('Help has a table of keys for everywhere, a knob, the rows, the roll and the automation', async ({ page }) => {
  await openFlat(page)
  await menu(page, 'How to play')
  for (const [name, key] of [['Everywhere', /Space/], ['On a knob', /Shift/], ['Rows', /Enter|Space/], ['Piano roll', /Delete/], ['Automation', /Delete|arrow/i]] as const) {
    const table = box(page).getByRole('heading', { name, exact: true }).locator('xpath=ancestor::*[.//table][1]').getByRole('table')
    await table.scrollIntoViewIfNeeded()
    await expect(table).toBeVisible()
    expect(await table.getByRole('row').count(), name).toBeGreaterThan(2)
    await expect(table).toContainText(key)
  }
})
test('Samples say how much room there is, and how loud listening is stays as it was set', async ({ page }) => {
  await openFlat(page)
  await menu(page, 'Samples')
  // A quarter of a second of a tone. Without a sample there is no room to speak of.
  const n = 11025, b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22)
  b.writeUInt32LE(44100, 24); b.writeUInt32LE(88200, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 16) * 16000), 44 + i * 2)
  await page.locator('input[type=file][aria-label="Import audio"]').last().setInputFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: b })
  await box(page).getByText('Space and volume').click({ timeout: 30000 })
  await expect(box(page).locator('.rec-foot')).toContainText(/1 sample takes .*Everything stays on this device\./)
  const loud = box(page).getByRole('slider', { name: 'Volume of listening' })
  await loud.press('Home')
  await expect(loud).toHaveAttribute('aria-valuetext', '10%')
  await page.keyboard.press('Escape')
  await menu(page, 'Samples')
  await box(page).getByText('Space and volume').click()
  await expect(loud).toHaveAttribute('aria-valuetext', '10%')
})
test('a recording of what is heard shows its time over every place, and Stop and save ends it', async ({ page }) => {
  await openFlat(page)
  await turnOn(page)
  await menu(page, 'Export and record')
  await box(page).locator('#tape').click()
  await page.keyboard.press('Escape')
  const taping = page.locator('.taping')
  await expect(taping).toBeVisible()
  await lead(page, 'Filter')
  await expect(taping.locator('.taped')).toHaveText(/0:0[1-9]/, { timeout: 15000 })
  const file = page.waitForEvent('download')
  await taping.getByRole('button', { name: 'Stop and save' }).click()
  expect((await file).suggestedFilename()).toMatch(/\.(wav|flac|mp3)$/)
  await expect(taping).toHaveCount(0)
})

test('a label in the look of the instrument says what a control does, and the control keeps its name and its words', async ({ page }) => {
  await openFlat(page)
  const star = page.locator('.who-keep .icon').first(), label = page.locator('.label-tip'), words = (await star.getAttribute('title'))!
  const name = await star.evaluate((e) => e.ariaLabel || e.textContent)
  expect(words).toBeTruthy()
  expect(name).toBeTruthy()
  await star.hover()
  await expect(label).toBeVisible()
  await expect(label).toHaveText(words)
  // The browser's own box cannot come up beside it, and nobody loses the name of the control meanwhile.
  await expect(star).not.toHaveAttribute('title')
  await expect(star).toHaveAccessibleName(name!)
  await page.mouse.move(2, page.viewportSize()!.height - 2)
  await expect(label).toBeHidden()
  await expect(star).toHaveAttribute('title', words)
  // No control has its name from the title alone: it would be nameless while the pointer is on it.
  expect(await page.locator('button[title], a[title], input[title], select[title]').evaluateAll((all) => all.filter((e) => e.checkVisibility() && !e.ariaLabel && !e.hasAttribute('aria-labelledby') && !e.textContent?.trim() && !(e as HTMLInputElement).labels?.length).map((e) => e.outerHTML.slice(0, 120)))).toEqual([])
})
