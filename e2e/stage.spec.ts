import { cam, expect, instruments, lookAt, lookInside, ready3d, shutView, test, turnOn, view } from './app.ts'
import { DECK } from '../src/spec/plan.ts'

test('the 3D instrument loads, answers the pointer and changes view', async ({ page }) => {
  // More than three hundred moves of the pointer, each drawn. Without a graphics card on a busy machine that can take over a minute.
  test.slow()
  await page.goto('./#demo')
  await ready3d(page)
  await expect(page.locator('.flat-note')).toHaveCount(0)
  const box = (await page.locator('.stage-gl canvas').boundingBox())!, seen = new Set<string>()
  for (let y = 0.15; y < 0.7; y += 0.04) for (let x = 0.2; x < 0.8; x += 0.025) {
    await page.mouse.move(box.x + box.width * x, box.y + box.height * y)
    const t = await page.locator('.readout').allTextContents()
    if (t[0]) seen.add(t[0])
  }
  expect(seen.size).toBeGreaterThan(15)
  await lookInside(page)
  await expect(page.locator('.stats')).toContainText('draw calls')
  await page.getByRole('button', { name: 'Close it up' }).click()
  await view(page, 'Cables')
  await page.getByRole('button', { name: 'Panel', exact: true }).click()
  await ready3d(page)
})

test('the camera goes to a module and to the back by name', async ({ page }) => {
  test.slow()
  await page.goto('./#demo')
  await ready3d(page)
  const box = (await page.locator('.stage-gl canvas').boundingBox())!
  /** Names what the pointer finds round the middle, up to the first one that is `enough`: without a graphics card every move takes a while. */
  const middle = async (enough?: RegExp) => {
    // Nudged, because only a moving pointer names what is under it.
    await page.mouse.move(box.x + box.width / 2 + 4, box.y + box.height / 2)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    const seen = new Set<string>()
    for (const y of [0.5, 0.35, 0.65, 0.42, 0.58]) for (let x = 0.3; x < 0.7; x += 0.04) {
      await page.mouse.move(box.x + box.width * x, box.y + box.height * y)
      for (const t of await page.locator('.readout').allTextContents()) seen.add(t.split(',')[0])
      if (enough && [...seen].some((t) => enough.test(t))) break
    }
    return [...seen].join('; ')
  }
  await lookAt(page, 'Reverb')
  await expect(async () => expect(await middle(/Reverb/)).toMatch(/Reverb/)).toPass({ timeout: 60000 })
  // Chosen while the case still closes, the module is not yet where it will be.
  await lookInside(page)
  await page.waitForTimeout(1500)
  await lookInside(page)
  await lookAt(page, 'Filter')
  await expect(async () => expect(await middle(/filter/)).toMatch(/Filter/)).toPass({ timeout: 60000 })
  // What the camera says stands for some seconds only, so it is looked for before its window has closed.
  await (await cam(page)).getByRole('combobox', { name: 'Look at' }).selectOption({ label: 'Back' })
  await expect(page.getByText('The sockets on the back belong to the design.')).toBeVisible()
  await shutView(page)
  await expect(async () => expect(await middle()).toBe('')).toPass({ timeout: 60000 })
  // From above the panel and the keys are both in reach; from the side the cheek hides them.
  await lookAt(page, 'From above')
  await expect(async () => expect(await middle(/Control|Arpeggiator|Drive|Phaser|Chorus|filter/)).not.toBe('')).toPass({ timeout: 60000 })
})

test('the picture rests once the camera has arrived', async ({ page }) => {
  test.slow()
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype, draw = gl.drawElements
    Object.assign(window, { drawn: 0 })
    gl.drawElements = function (...a) { (window as unknown as { drawn: number }).drawn++; draw.apply(this, a) }
  })
  await page.goto('./#demo')
  await ready3d(page)
  const drawn = () => page.evaluate(() => (window as unknown as { drawn: number }).drawn)
  // Reverb is small enough that the camera's nearest distance stops it short of its place.
  for (const label of ['Reverb', 'Back', 'Side', 'From above', 'Front', 'Keys', 'Whole instrument']) {
    const before = await drawn()
    await lookAt(page, label)
    await expect.poll(drawn).toBeGreaterThan(before)
    await expect(async () => { const n = await drawn(); await page.waitForTimeout(700); expect(await drawn(), label).toBe(n) }).toPass({ timeout: 25000 })
  }
})

test('a small window shows the 3D panel at Cables, with its jacks', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 })
  await page.goto('./#demo')
  await view(page, 'Cables')
  await page.getByRole('button', { name: 'Panel', exact: true }).click()
  await ready3d(page)
  const box = (await page.locator('.stage-gl canvas').boundingBox())!, seen = new Set<string>()
  await expect(async () => {
    for (let y = 0.2; y < 0.85; y += 0.05) for (let x = 0.1; x < 0.9; x += 0.04) {
      await page.mouse.move(box.x + box.width * x, box.y + box.height * y)
      for (const t of await page.locator('.readout').allTextContents()) seen.add(t)
    }
    expect([...seen].filter((t) => /\((input|output)\)/.test(t)).length).toBeGreaterThan(5)
  }).toPass({ timeout: 40000 })
})
test('the picture is never empty while the window changes size', async ({ page }) => {
  await page.goto('./#demo')
  await ready3d(page)
  const empty = await page.evaluate(async () => {
    const el = document.querySelector<HTMLElement>('.stage-gl')!, c = el.querySelector('canvas')!, small = document.createElement('canvas'), out: number[] = []
    small.width = small.height = 8
    const g = small.getContext('2d', { willReadFrequently: true })!
    const watch = new ResizeObserver(() => {
      g.clearRect(0, 0, 8, 8)
      g.drawImage(c, c.width * 0.4, c.height * 0.4, c.width * 0.2, c.height * 0.2, 0, 0, 8, 8)
      out.push(g.getImageData(4, 4, 1, 1).data[3])
    })
    watch.observe(el)
    el.style.right = 'auto'
    for (let i = 0; i < 6; i++) { el.style.width = `${600 - i * 9}px`; await new Promise((r) => requestAnimationFrame(() => setTimeout(r))) }
    watch.disconnect()
    el.style.width = el.style.right = ''
    return [out.length, out.filter((a) => a === 0).length]
  })
  expect(empty[0]).toBeGreaterThanOrEqual(6)
  expect(empty[1]).toBe(0)
})
test('in a small window the key 3D opens the instrument with a picture of real height, and Escape and Close 3D give the focus back', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 700 })
  await page.goto('./#demo')
  const key = page.locator('.to-3d'), over = page.getByRole('dialog').filter({ has: page.getByRole('button', { name: 'Close 3D' }) }), canvas = over.locator('.stage-gl canvas')
  for (const close of [() => page.keyboard.press('Escape'), () => over.getByRole('button', { name: 'Close 3D' }).click()]) {
    await key.focus()
    await page.keyboard.press('Enter')
    await expect(over).toBeVisible()
    await expect(over.locator('.cam')).toBeAttached({ timeout: 60000 })
    await expect(canvas).toBeVisible()
    const shown = (await canvas.boundingBox())!
    expect(shown.height).toBeGreaterThan(400)
    expect(shown.width).toBeGreaterThan(600)
    await expect(canvas).toBeInViewport({ ratio: 0.95 })
    // A canvas may only be read while its frame is being drawn, and a change of size draws one at once.
    await expect.poll(() => over.locator('.stage-gl').evaluate((el: HTMLElement) => new Promise<number>((done) => {
      const c = el.querySelector('canvas')!, small = document.createElement('canvas'), width = el.style.width, right = el.style.right
      small.width = small.height = 24
      const g = small.getContext('2d', { willReadFrequently: true })!
      let first = true
      const watch = new ResizeObserver(() => {
        if (first) { first = false; return }
        watch.disconnect()
        g.drawImage(c, c.width * 0.2, c.height * 0.2, c.width * 0.6, c.height * 0.6, 0, 0, 24, 24)
        const d = g.getImageData(0, 0, 24, 24).data, tones = new Set<number>()
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) tones.add((d[i] >> 3) * 1024 + (d[i + 1] >> 3) * 32 + (d[i + 2] >> 3))
        el.style.width = width; el.style.right = right
        done(tones.size)
      })
      watch.observe(el)
      requestAnimationFrame(() => setTimeout(() => { el.style.right = 'auto'; el.style.width = `${el.clientWidth - 3}px` }))
    })), { timeout: 30000 }).toBeGreaterThan(12)
    await close()
    await expect(over).toBeHidden()
    await expect(key).toBeFocused()
  }
})
test('time between slow moves of a knob does not count as a slow machine', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'the drawing calls are stubbed out in one browser only')
  // Draws cost nothing here, so only the app's own judgement decides about sharpness.
  await page.addInitScript(() => {
    const G = WebGL2RenderingContext.prototype
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'] as const) G[k] = () => {}
    // A frame asked for during a frame comes 16.7 ms later by its own clock, however busy the test machine is. Idle time is real.
    const real = window.requestAnimationFrame.bind(window), clock = new Map<FrameRequestCallback, number>()
    let running: FrameRequestCallback | null = null
    window.requestAnimationFrame = (f) => {
      const next = running === f
      return real((t) => {
        const was = clock.get(f) ?? 0, now = next ? was + 16.7 : Math.max(was + 16.7, t)
        clock.set(f, now)
        running = f
        f(now)
        running = null
      })
    }
    const ask = G.getParameter
    G.getParameter = function (x) { return x === 0x9246 ? 'Test GPU' : ask.call(this, x) }
  })
  await page.goto('./#demo')
  await ready3d(page)
  await page.waitForTimeout(1500)
  const canvas = page.locator('.stage-gl canvas'), sharp = () => canvas.evaluate((c) => (c as HTMLCanvasElement).width / c.clientWidth), box = (await canvas.boundingBox())!
  const before = await sharp()
  expect(before).toBeGreaterThan(1.4)
  let at: number[] | null = null
  for (let y = 0.15; y < 0.6 && !at; y += 0.02) for (let x = 0.2; x < 0.8 && !at; x += 0.015) {
    const p = [box.x + box.width * x, box.y + box.height * y]
    await page.mouse.move(p[0], p[1])
    if (/Fine tune/.test((await page.locator('.readout').allTextContents())[0] ?? '')) at = p
  }
  expect(at).not.toBeNull()
  await page.mouse.down()
  for (let i = 0; i < 40; i++) { await page.mouse.move(at![0], at![1] - i); await page.waitForTimeout(120) }
  await page.mouse.up()
  expect(await sharp()).toBeCloseTo(before, 1)
})
test('losing the graphics card shows the drawing, and 3D can be brought back', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      const c = (real as (...a: unknown[]) => unknown).call(this, kind, ...rest)
      if (kind.startsWith('webgl')) (window as unknown as { gl: unknown }).gl = c
      return c
    } as typeof real
  })
  await page.goto('./#demo')
  await ready3d(page)
  await page.evaluate(() => (window as unknown as { gl: WebGL2RenderingContext }).gl.getExtension('WEBGL_lose_context')!.loseContext())
  await expect(page.locator('.flat-note')).toBeVisible()
  await expect(page.locator('.stage-gl canvas')).toHaveCount(0)
  await page.getByRole('button', { name: 'Try 3D again' }).click()
  await ready3d(page)
  await expect(page.locator('.stage-gl canvas')).toHaveCount(1)
})

test('a browser that refuses WebGL for a moment still gets its 3D', async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext
    let n = 0
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      // The first look at the graphics card succeeds; the next two requests do not.
      if (kind === 'webgl2' && [2, 3].includes(++n)) return null
      return (real as (...a: unknown[]) => unknown).call(this, kind, ...rest)
    } as typeof real
  })
  await page.goto('./#demo')
  await ready3d(page)
})
test('from every close look there is a visible way back to the whole instrument, and Escape takes it', async ({ page }) => {
  test.slow()
  await page.goto('./#demo')
  await ready3d(page, 40000)
  const way = page.locator('.homeward'), back = way.getByRole('button', { name: /^(Whole instrument|Back to the panel)$/ })
  await expect(way).toHaveCount(0)
  await lookAt(page, 'Filter')
  await expect(way).toContainText('Filter')
  await back.click()
  await expect(way).toHaveCount(0)
  await lookAt(page, 'Keys')
  await expect(way).toContainText('Keys')
  await page.keyboard.press('Escape')
  await expect(way).toHaveCount(0)
  // Escape closes what lies on top first: here the large controls of a knob.
  await lookAt(page, 'Filter')
  await page.evaluate(() => dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch' })))
  await page.locator('.quick .dial-value').first().evaluate((e: HTMLElement) => e.click())
  await expect(page.locator('.adjust')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.adjust')).toHaveCount(0)
  await expect(way).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(way).toHaveCount(0)
  // The buttons and the wheel offer the same way back, and none of it touches the sound.
  const box = (await page.locator('.stage-gl canvas').boundingBox())!, sound = () => instruments(page).innerText(), was = await sound()
  await (await cam(page)).getByRole('button', { name: 'Zoom in' }).click()
  await page.getByRole('button', { name: 'View', exact: true }).click()
  await expect(way).toBeVisible()
  await back.click()
  await expect(way).toHaveCount(0)
  await page.mouse.move(box.x + 12, box.y + box.height - 12)
  await page.mouse.wheel(0, -400)
  await expect(way).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(way).toHaveCount(0)
  expect(await sound()).toBe(was)
})

test('the four instrument buttons of the 3D panel choose what is there, say what is not, and E to H break nothing', async ({ page }) => {
  test.slow()
  await page.goto('./')
  await ready3d(page)
  const row = page.locator('.voices .line-pick'), none = page.getByText(/There is no instrument [BCD] yet/).first()
  await expect(row).toHaveCount(1)
  /** Feels its way over the buttons at the right end of the deck until one does what is wanted. The picture grows when the bar above it goes, which can be in the middle of this, so it is measured before every press. */
  const press = async (done: () => Promise<boolean>) => {
    for (let y = 0.6; y < 0.7; y += 0.012) for (let x = 0.79; x > 0.66; x -= 0.01) {
      const box = (await page.locator('.stage-gl canvas').boundingBox())!
      await page.mouse.click(box.x + box.width * x, box.y + box.height * y)
      await page.waitForTimeout(120)
      if (await done()) return true
    }
    return false
  }
  await turnOn(page)
  // The front shows the panel alone; the deck with its buttons comes with the whole instrument.
  await lookAt(page, 'Whole instrument')
  await page.waitForTimeout(2000)
  expect(await press(() => none.isVisible())).toBe(true)
  await expect(row).toHaveCount(1)
  for (let i = 0; i < 4; i++) {
    await instruments(page).getByRole('button', { name: 'Add instrument', exact: true }).click()
    await page.locator('.voices .pop').getByRole('button', { name: 'Bass', exact: true }).click()
  }
  const open = page.locator('.line-pick[aria-pressed="true"] b')
  await expect(open).toContainText('E')
  await page.waitForTimeout(1000)
  expect(await press(async () => /[A-D]/.test((await open.textContent())!.replace('Instrument', '')))).toBe(true)
})

test('every kind of control on the 3D instrument works by hand', async ({ page }) => {
  test.slow()
  await page.goto('./#demo')
  await ready3d(page)
  await turnOn(page)
  await lookAt(page, 'From above')
  const gl = page.locator('.stage-gl canvas'), box = (await gl.boundingBox())!, { keys, steps, buttons, knobs, wheels } = DECK
  const cursor = async (x: number, y: number) => { await page.mouse.move(x, y); return gl.evaluate((c) => c.style.cursor) }
  // The keyboard says by its cursor where it begins and ends. From there every place on the deck is known in millimetres.
  let scale = 0, left = 0, front = 0
  await expect(async () => {
    const mid = box.x + box.width * 0.5
    let y = box.y + box.height - 4
    while (y > box.y + box.height / 2 && (await cursor(mid, y)) !== 'pointer') y -= 3
    const row = y - 30
    // From the middle outwards: beside the keys, past a stretch of bare plate, stand the keys of the transport.
    let a = mid, b = mid
    while (a > box.x + 4 && (await cursor(a - 3, row)) === 'pointer') a -= 3
    while (b < box.x + box.width - 4 && (await cursor(b + 3, row)) === 'pointer') b += 3
    const now = (b - a) / (22 * keys.whitePitch), still = Math.abs(now - scale) < 0.02 && Math.abs(a - left) < 4
    scale = now; left = a; front = y
    expect(still && scale > 0.3).toBe(true)
  }).toPass({ timeout: 90000 })
  const at = (p: { x: number; y: number }) => [left + (p.x - keys.x) * scale, front - (p.y - keys.y) * scale] as const
  const press = async (p: { x: number; y: number }, up = 0) => {
    await page.mouse.move(...at(p))
    await page.mouse.down()
    if (up) await page.mouse.move(at(p)[0], at(p)[1] - up, { steps: 4 })
    await page.waitForTimeout(150)
  }
  const named = <T extends { id: string }>(list: readonly T[], id: string) => list.find((b) => b.id === id)!
  const transport = page.getByRole('region', { name: 'Transport' }), undo = page.locator('.tools').getByRole('button', { name: 'Undo', exact: true })

  await press(named(buttons, 'play'))
  await page.mouse.up()
  await expect(transport.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await press(named(buttons, 'stop'))
  await page.mouse.up()
  await expect(transport.getByRole('button', { name: 'Play', exact: true })).toBeVisible()

  // The mod wheel stays where it is left, the bend springs back.
  const mod = page.getByRole('slider', { name: 'Mod wheel', exact: true }), bend = page.getByRole('slider', { name: /^(Pitch )?bend/i }).first()
  await press(named(wheels, 'mod'), 50)
  await page.mouse.up()
  await expect.poll(async () => Number(await mod.inputValue())).toBeGreaterThan(0.2)
  await press(named(wheels, 'bend'), 50)
  await expect.poll(async () => Math.abs(Number(await bend.inputValue()))).toBeGreaterThan(0.2)
  await page.mouse.up()
  await expect.poll(async () => Number(await bend.inputValue())).toBe(0)

  // Two knobs for the whole project, then a step: each is a step of Undo.
  const tempo = transport.getByRole('spinbutton', { name: 'Tempo' }), was = await tempo.inputValue()
  await expect(undo).toBeDisabled()
  await press(named(knobs, 'tempo'), 40)
  await page.mouse.up()
  await expect(tempo).not.toHaveValue(was)
  await undo.click()
  await expect(tempo).toHaveValue(was)
  await press(named(knobs, 'swing'), 40)
  await page.mouse.up()
  await expect(undo).toBeEnabled()
  await undo.click()
  await expect(undo).toBeDisabled()
  await press({ x: steps.x + 2 * steps.pitch, y: steps.y })
  await page.mouse.up()
  await expect(undo).toBeEnabled()
})
