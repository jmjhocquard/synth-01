/**
 * Takes the loading picture and the README screenshots from the built app. Run `pnpm preview` first, then `node scripts/shoot.mjs <folder>`.
 * Writes PNGs; the README uses them as WebP. See check-3d.mjs for the real GPU under WSL.
 */
import { mkdirSync } from 'node:fs'
import { SITE, chrome } from './lib-browser.mjs'

const out = process.argv[2]
if (!out) throw new Error('Name a folder for the pictures.')
mkdirSync(out, { recursive: true })
const browser = await chrome()
const open = async (width, height, scale, more = {}) => {
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, ...more })).newPage()
  await page.goto(SITE)
  await page.locator('.cam').waitFor({ timeout: 60000 })
  await page.waitForTimeout(1200)
  return page
}
const go = async (page, name) => { await page.getByRole('navigation', { name: 'Views' }).getByRole('button', { name, exact: true }).click(); await page.waitForTimeout(2200) }
const save = (page, name) => page.screenshot({ path: `${out}/${name}.png` })
/** Plays a chord on the letter keys while the picture is taken, so meters and display show real sound. */
const sounding = async (page, name) => {
  for (const k of ['a', 'd', 'g']) await page.keyboard.down(k)
  await page.waitForTimeout(700)
  await save(page, name)
  for (const k of ['a', 'd', 'g']) await page.keyboard.up(k)
}
try {
  const page = await open(1440, 900, 1.5)
  // The loading picture: the opening view alone, on nothing.
  const bare = await page.addStyleTag({ content: '* { background: transparent !important } .cam, .readout, .top, .side, .playbar { visibility: hidden !important }' })
  await page.locator('.stage-gl canvas').screenshot({ path: `${out}/poster.png`, omitBackground: true })
  await bare.evaluate((e) => e.remove())
  await sounding(page, 'instrument')
  await go(page, 'Patch Lab')
  await save(page, 'patch-lab')
  await go(page, 'Studio')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.waitForTimeout(2600)
  await save(page, 'studio')
  await go(page, 'Inside')
  await save(page, 'inside')
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await go(page, 'Instrument')
  const box = await page.locator('.stage-gl canvas').boundingBox()
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.42)
  for (let i = 0; i < 11; i++) { await page.mouse.wheel(0, -240); await page.waitForTimeout(60) }
  await page.waitForTimeout(900)
  await page.mouse.move(5, 300)
  await save(page, 'close-up')
  await page.getByRole('button', { name: 'Settings and MIDI' }).click()
  await page.getByRole('switch', { name: /^Use the flat drawing/ }).click()
  await page.keyboard.press('Escape')
  await page.waitForTimeout(900)
  await sounding(page, 'flat-panel')
  const phone = { isMobile: true, hasTouch: true }
  const tall = await open(390, 844, 2, phone)
  await save(tall, 'phone')
  await go(tall, 'Studio')
  await save(tall, 'phone-studio')
  await save(await open(844, 390, 2, phone), 'phone-sideways')
  await save(await open(1024, 1366, 1, phone), 'tablet')
} finally {
  await browser.close()
}
