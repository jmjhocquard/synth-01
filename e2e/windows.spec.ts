import { AxeBuilder } from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, lookAt, lookInside, menu, openFlat, ready3d, settled, test } from './app.ts'
import { fakeMidi } from './midi-fake.ts'

const dialog = (page: Page) => page.getByRole('dialog')
const PAGES = ['Devices', 'Split and layer', 'Controllers', 'Clock and out', 'Monitor']
const faint = async (page: Page, where: string) => {
  await settled(page)
  return (await new AxeBuilder({ page }).include(where).withRules(['color-contrast']).analyze()).violations.flatMap((v) => v.nodes.slice(0, 4).map((n) => `${n.target.join(' ')}: ${n.any[0]?.message}`))
}

for (const [name, why, says, again] of [
  ['refused', "navigator.requestMIDIAccess = () => Promise.reject(new DOMException('no', 'NotAllowedError'))", 'refused access', true],
  ['failed', "navigator.requestMIDIAccess = () => Promise.reject(new DOMException('no', 'InvalidStateError'))", 'could not open the MIDI devices', true],
  ['missing', 'delete Navigator.prototype.requestMIDIAccess', 'has no Web MIDI', false],
] as const) test(`MIDI that is ${name} says so in plain words, with what to do`, async ({ page }) => {
  await page.addInitScript(why)
  await openFlat(page)
  await menu(page, 'MIDI')
  const connect = dialog(page).getByRole('button', { name: 'Connect MIDI' })
  // Without the function the window knows at once or after the first try, depending on the browser.
  if (await connect.isVisible()) await connect.click()
  await expect(dialog(page).getByRole('status').filter({ hasText: says })).toBeVisible()
  await expect(dialog(page).getByRole('button', { name: 'Try again' })).toHaveCount(again ? 1 : 0)
})
test('every device says where its notes go, and one that is pulled out stays listed with its settings', async ({ page }) => {
  const midi = await fakeMidi(page, { k: 'Test keys', p: 'Pads' })
  await openFlat(page)
  await menu(page, 'MIDI')
  await dialog(page).getByRole('button', { name: 'Connect MIDI' }).click()
  const at = (name: string) => page.locator('#midi-inputs li').filter({ hasText: name })
  await expect(at('Pads')).toContainText('Late stage piano')
  await dialog(page).getByLabel('Listen to').selectOption({ label: 'Test keys' })
  await expect(at('Pads')).toContainText('Not listened to')
  await dialog(page).getByRole('button', { name: 'Split and layer' }).click()
  await dialog(page).getByRole('button', { name: 'Split at C4' }).click()
  await expect(at('Test keys')).toContainText('C-1 to B3')
  await midi.send('k', 0xb0, 74, 33)
  await expect(at('Test keys')).toContainText('33')
  await midi.unplug('k')
  await expect(at('Test keys')).toContainText('Not plugged in')
})
for (const skin of ['signal', 'ivory', 'graphite', 'olive', 'cobalt']) test(`every window can be read in the finish ${skin}`, async ({ page }) => {
  test.slow()
  const midi = await fakeMidi(page, { k: 'Test keys' })
  await page.addInitScript((id) => localStorage.setItem('skin', id), skin)
  await openFlat(page)
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.waitForTimeout(300)
  expect(await faint(page, '.menu'), 'Menu').toEqual([])
  await page.keyboard.press('Escape')
  for (const name of ['Settings', 'How to play', 'Export and record', 'I hear nothing']) {
    await menu(page, name)
    await page.waitForTimeout(300)
    expect(await faint(page, '.dialog'), name).toEqual([])
    await page.keyboard.press('Escape')
  }
  await menu(page, 'MIDI')
  expect(await faint(page, '.dialog'), 'MIDI, off').toEqual([])
  await dialog(page).getByRole('button', { name: 'Connect MIDI' }).click()
  await midi.send('k', 0x90, 60, 100)
  await midi.send('k', 0x80, 60, 0)
  for (const name of PAGES) {
    await dialog(page).getByRole('button', { name, exact: true }).click()
    if (name === 'Split and layer') await dialog(page).getByRole('button', { name: 'Split at C4' }).click()
    if (name === 'Controllers') await dialog(page).getByRole('button', { name: 'Learn' }).click()
    await page.waitForTimeout(300)
    expect(await faint(page, '.dialog'), name).toEqual([])
  }
  // What is wrong is said in red: a device that is gone, and its clock with it. Then a question, and the keys on the whole screen.
  await dialog(page).getByRole('button', { name: 'Clock and out' }).click()
  await dialog(page).getByLabel('Follow the clock of').selectOption({ label: 'Test keys' })
  await midi.clock('k', 120, 4)
  await midi.unplug('k')
  await expect(dialog(page)).toContainText('The clock went missing')
  await expect(page.locator('#midi-inputs')).toContainText('Not plugged in')
  expect(await faint(page, '.dialog'), 'Clock lost').toEqual([])
  await dialog(page).getByRole('button', { name: 'Controllers' }).click()
  await dialog(page).getByRole('button', { name: 'Reset' }).click()
  await page.waitForTimeout(300)
  expect(await faint(page, '.ask'), 'Question').toEqual([])
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.locator('.octaves .range').first().click()
  await page.waitForTimeout(300)
  expect(await faint(page, '.all-keys'), 'All keys').toEqual([])
})
const SKINS = ['signal', 'ivory', 'graphite', 'olive', 'cobalt']
test('what the instrument says for a moment, and what is inside it, can be read in every finish', async ({ page }) => {
  test.slow()
  await page.goto('./#demo')
  await ready3d(page)
  await lookInside(page)
  await expect(page.locator('.side.inside')).toBeVisible()
  // What MIDI does is said in its own window since 2.5.0; the camera says something for a moment.
  await lookAt(page, 'Back')
  const said = page.locator('.notice').filter({ hasText: 'The sockets on the back' })
  await expect(said).toBeVisible()
  await said.hover()
  for (const skin of SKINS) {
    await page.evaluate((id) => { document.documentElement.dataset.skin = id }, skin)
    expect(await faint(page, '.notices'), skin).toEqual([])
  }
  for (const skin of SKINS) {
    await page.evaluate((id) => { document.documentElement.dataset.skin = id }, skin)
    expect(await faint(page, '.side.inside'), skin).toEqual([])
  }
})
test('what MIDI found can be read in every finish', async ({ page }) => {
  await fakeMidi(page, { k: 'Keys one', p: 'Pads two', d: 'Drums three' })
  await openFlat(page)
  await menu(page, 'MIDI')
  await dialog(page).getByRole('button', { name: 'Connect MIDI' }).click()
  await expect(dialog(page)).toContainText('MIDI is on, 3 devices')
  for (const skin of SKINS) {
    await page.evaluate((id) => { document.documentElement.dataset.skin = id }, skin)
    expect(await faint(page, '.dialog'), skin).toEqual([])
  }
})
