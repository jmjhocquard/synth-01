import { expect, it, vi } from 'vitest'

vi.stubGlobal('navigator', { userAgent: '' })
const { host } = await import('../../src/audio/host.ts')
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
