import { afterEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('navigator', { userAgent: '' })
const { host } = await import('../../src/audio/host.ts'), { TELE } = await import('../../src/audio/protocol.ts')
/** The parts of the host that the browser normally drives. */
const inner = host as unknown as { node: unknown; receive(m: unknown): void; close(): void }
const chunk = (last = false) => ({ t: 'capture', l: new Float32Array(100), r: new Float32Array(100), last })

it('a recording keeps what it has when the engine crashes, before or while it is stopped', async () => {
  for (const early of [true, false]) {
    const sent: unknown[] = []
    inner.node = { port: { postMessage: (m: unknown) => sent.push(m) } }
    host.startTape()
    inner.receive(chunk())
    inner.receive(chunk())
    let take = early ? null : host.stopTape()
    inner.close()
    // The next engine has never heard of this recording and would not answer.
    inner.node = { port: { postMessage: (m: unknown) => sent.push(m) } }
    take ??= host.stopTape()
    const got = await take
    expect(got.l).toHaveLength(2)
    expect(sent).toHaveLength(early ? 1 : 2)
  }
})
it('says when the engine goes away under a recording', () => {
  let cut = 0
  host.onTapeCut = () => { cut++ }
  inner.node = { port: { postMessage: () => {} } }
  host.startTape()
  inner.close()
  expect(cut).toBe(1)
  void host.stopTape()
  inner.close()
  expect(cut).toBe(1)
  host.onTapeCut = () => {}
})
it('a normal recording ends with the last piece the engine sends', async () => {
  inner.node = { port: { postMessage: () => {} } }
  host.startTape()
  inner.receive(chunk())
  const take = host.stopTape()
  inner.receive(chunk(true))
  expect((await take).l).toHaveLength(2)
})

describe('waiting until the browser lets sound out', () => {
  const context = (state: string) => Object.assign(new EventTarget(), { state })
  const put = (c: unknown) => { Object.assign((host as unknown as { life: object }).life, { ctx: c }) }
  afterEach(() => { put(null); vi.useRealTimers() })
  const ask = async (c: ReturnType<typeof context>, act: () => void) => { vi.useFakeTimers(); put(c); const got = host.heard(1500); act(); return got }
  it('is over at once when it runs, and pointless without a context', async () => { expect(await ask(context('running'), () => {})).toBe(true); put(null); expect(await host.heard()).toBe(false) })
  it('ends when the context starts to run', async () => { const c = context('suspended'); expect(await ask(c, () => { c.state = 'running'; c.dispatchEvent(new Event('statechange')) })).toBe(true) })
  it('ends when the context is closed', async () => { const c = context('suspended'); expect(await ask(c, () => { c.state = 'closed'; c.dispatchEvent(new Event('statechange')) })).toBe(false) })
  it('gives up after its time', async () => { expect(await ask(context('suspended'), () => vi.advanceTimersByTime(1500))).toBe(false) })
  it('believes the context when its event was missed', async () => { const c = context('suspended'); expect(await ask(c, () => { c.state = 'running'; vi.advanceTimersByTime(1500) })).toBe(true) })
})

it('a song that was just started is at its beginning, or in its count-in, and not where the last one stopped', () => {
  inner.node = { port: { postMessage: () => {} } }
  const report = (playing: number, pos: number) => { const buf = new Float32Array(host.tele.length); buf[TELE.playing] = playing; buf[TELE.pos] = pos; inner.receive({ t: 'tele', buf }) }
  report(1, 5)
  report(0, 5)
  expect(host.position(120)).toBe(5)
  host.send({ t: 'play', from: 0, countIn: 0 })
  expect(host.position(120)).toBe(0)
  // A last word from before.
  report(0, 5)
  expect(host.position(120)).toBe(0)
  report(1, 2)
  expect(host.position(120)).toBeCloseTo(2, 0)
  report(0, 3)
  expect(host.position(120)).toBe(3)
  host.send({ t: 'play', from: 0, countIn: 16 })
  expect(host.position(120)).toBe(-16)
  // Stopped before it ran.
  host.send({ t: 'stop' })
  expect(host.position(120)).toBe(3)
})
