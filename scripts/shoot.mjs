/**
 * Takes the loading picture and the README screenshots from the built app. Run `pnpm preview` first, then `node scripts/shoot.mjs <folder>`.
 * Writes PNGs; the README uses them as WebP. See check-3d.mjs for the real GPU under WSL.
 */
import { mkdirSync } from 'node:fs'
import { SITE, chrome, gpu } from './lib-browser.mjs'

const out = process.argv[2]
if (!out) throw new Error('Name a folder for the pictures.')
mkdirSync(out, { recursive: true })
const browser = await chrome()
const open = async (width, height, scale, more = {}) => {
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, ...more })).newPage()
  await page.goto(SITE)
  await page.getByRole('button', { name: 'Turn on sound' }).click()
  await page.getByRole('button', { name: 'I hear it' }).click()
  await page.waitForTimeout(900)
  return page
}
const go = async (page, name) => { await page.getByRole('navigation', { name: 'Views' }).getByRole('button', { name, exact: true }).click(); await page.waitForTimeout(1200) }
const save = (page, name) => page.screenshot({ path: `${out}/${name}.png` })
/** Plays a chord on the letter keys while the picture is taken, so meters and display show real sound. */
const sounding = async (page, name) => {
  for (const k of ['a', 'd', 'g']) await page.keyboard.down(k)
  await page.waitForTimeout(700)
  await save(page, name)
  for (const k of ['a', 'd', 'g']) await page.keyboard.up(k)
}
const wide = async () => {
  const page = await open(1440, 900, 1.5)
  await page.locator('.cam').waitFor({ timeout: 60000 })
  await page.waitForTimeout(1500)
  console.log(await gpu(page))
  // The loading picture: the opening view alone, on nothing.
  const bare = await page.addStyleTag({ content: '* { background: transparent !important } .cam, .readout, .top, .side, .strip, .deck, .notices { visibility: hidden !important }' })
  await page.locator('.stage-gl canvas').screenshot({ path: `${out}/poster.png`, omitBackground: true })
  await bare.evaluate((e) => e.remove())
  await sounding(page, 'perform')
  await page.getByRole('button', { name: 'Look inside' }).click()
  await page.waitForTimeout(2500)
  await save(page, 'inside')
  await page.getByRole('button', { name: 'Look inside' }).click()
  await page.getByRole('combobox', { name: 'Look at' }).selectOption('filter')
  await page.waitForTimeout(2500)
  await page.mouse.move(5, 300)
  await save(page, 'close-up')
  await go(page, 'Shape')
  await sounding(page, 'shape')
  await go(page, 'Patch')
  await sounding(page, 'patch')
  await page.getByRole('button', { name: 'Panel', exact: true }).click()
  await page.waitForTimeout(2500)
  await save(page, 'patch-3d')
  await go(page, 'Sequence')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.waitForTimeout(2600)
  await save(page, 'sequence')
}
const phone = async () => {
  const page = await open(390, 844, 2, { isMobile: true, hasTouch: true })
  await save(page, 'phone')
  for (const name of ['Shape', 'Patch', 'Sequence']) { await go(page, name); await save(page, `phone-${name.toLowerCase()}`) }
  await save(await open(844, 390, 2, { isMobile: true, hasTouch: true }), 'phone-sideways')
}
try {
  await Promise.all([wide(), phone()])
} finally {
  await browser.close()
}
