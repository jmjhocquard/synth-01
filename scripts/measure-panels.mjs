/**
 * How smoothly the panels follow the hand: drags the line beside the instrument, and the instrument's own bar, for two seconds each, and reports the frames.
 * Build and run `pnpm preview` first. For a real graphics card in WSL, see check-3d.mjs.
 */
import { SITE, chrome, gpu, open } from './lib-browser.mjs'

const browser = await chrome()
try {
  const page = await open(browser)
  console.log(SITE, await gpu(page))
  const views = page.getByRole('navigation', { name: 'Views' })
  await page.getByRole('button', { name: 'Panels', exact: true }).click()
  await page.getByLabel('Show a bar on every panel').check()
  await page.keyboard.press('Escape')
  for (const [view, line] of [['Perform', 'Width of Instrument'], ['Shape', null], ['Studio', null]]) {
    await views.getByRole('button', { name: view, exact: true }).click()
    await page.waitForTimeout(1200)
    const at = line ? page.getByRole('separator', { name: line }) : page.getByRole('separator').first()
    if (!(await at.count())) continue
    const b = await at.boundingBox(), across = b.height > b.width, x = b.x + b.width / 2, y = b.y + b.height / 2 + 40 * across
    await page.evaluate(() => { const g = (window.gaps = []); let last = performance.now(); const f = (t) => { g.push(t - last); last = t; if (window.gaps === g) requestAnimationFrame(f) }; requestAnimationFrame(f) })
    await page.mouse.move(x, y)
    await page.mouse.down()
    const t0 = Date.now()
    while (Date.now() - t0 < 2000) { const d = -90 * Math.sin((Date.now() - t0) / 250) ** 2; await page.mouse.move(across ? x + d : x, across ? y : y + d) }
    await page.mouse.up()
    const g = (await page.evaluate(() => { const g = window.gaps; window.gaps = null; return g })).slice(2).sort((a, b) => a - b), of = (q) => g[Math.floor(g.length * q)].toFixed(1)
    console.log(`${view}, dragging ${line ?? 'the first line'}: ${g.length} frames, median ${of(0.5)} ms, 95% under ${of(0.95)} ms, worst ${g.at(-1).toFixed(0)} ms`)
  }
} finally { await browser.close() }
