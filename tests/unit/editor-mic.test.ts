import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/sampling/mic.worklet.ts?worker&url', () => ({ default: '' }))
const { MIC_LIMIT, Mic, SAYS, problemOf } = await import('../../src/sampling/mic.ts')
type Ways = import('../../src/sampling/mic.ts').Ways

/** A microphone of one track. The test speaks into it and pulls it out. */
class Track { onended: (() => void) | null = null; stopped = false; label = 'Test microphone'; stop() { this.stopped = true } getSettings() { return { deviceId: 'one', sampleRate: 48000 } } }
let track: Track, say: (d: Float32Array[]) => void, asked: MediaStreamConstraints[], open: number, gone: number, asks = 0
const stream = () => ({ getTracks: () => [track], getAudioTracks: () => [track] }) as unknown as MediaStream
const ways = (o: Partial<Ways> = {}): Ways => ({
  ask: async (c) => { asked.push(c); return stream() },
  listen: async (_, block) => { say = block; open++; return { rate: 48000, back: () => {}, rest: () => { asks++ }, end: () => { gone++ } } },
  ...o,
})
const block = (v: number, w = v) => [new Float32Array(2048).fill(v), new Float32Array(2048).fill(w)]
beforeEach(() => { track = new Track(); asked = []; open = gone = 0 })

describe('the microphone', () => {
  it('is not asked for until it is opened, and without what browsers do to voices', async () => {
    const m = new Mic(ways())
    expect([asked.length, m.opened]).toEqual([0, false])
    expect(await m.open()).toBeNull()
    expect(asked[0].audio).toMatchObject({ echoCancellation: false, noiseSuppression: false, autoGainControl: false })
    await m.open({ echo: true, noise: false, gain: true }, 'two')
    expect(asked[1].audio).toMatchObject({ echoCancellation: true, noiseSuppression: false, autoGainControl: true, deviceId: { exact: 'two' } })
  })
  it('shows a level before it records, and records only what comes after Record', async () => {
    const m = new Mic(ways())
    await m.open()
    say(block(0.5))
    expect([m.level(), m.level(), m.recording, m.stop()]).toEqual([0.5, 0, false, null])
    m.record()
    say(block(0.25)); say(block(-0.75))
    expect([m.level(), m.seconds]).toEqual([0.75, 4096 / 48000])
    const t = m.stop()!
    expect([t.rate, t.data.length, t.data[0].length, t.data[0][0], t.data[0][4095]]).toEqual([48000, 1, 4096, 0.25, -0.75])
    // It is still open, for the next take, which starts from nothing.
    m.record(); say(block(0.1, 0.2))
    expect(m.stop()!.data.map((d) => [d.length, Math.round(d[0] * 10)])).toEqual([[2048, 1], [2048, 2]])
    m.close()
    expect([track.stopped, gone, m.opened]).toEqual([true, 1, false])
  })
  it('waits for the last few milliseconds after Stop, but not for ever', async () => {
    const m = new Mic(ways())
    await m.open()
    m.record(); say(block(0.5))
    const p = m.finish()
    say([new Float32Array(700).fill(0.25), new Float32Array(700).fill(0.25)])
    const t = (await p)!
    expect([asks, t.data[0].length, t.data[0][2747]]).toEqual([1, 2748, 0.25])
    // Nothing more had come in.
    m.record(); say(block(0.5))
    const q = m.finish()
    say([new Float32Array(0), new Float32Array(0)])
    expect((await q)!.data[0]).toHaveLength(2048)
    // No answer at all: what had arrived is the take.
    m.record(); say(block(0.5))
    expect((await m.finish())!.data[0]).toHaveLength(2048)
    // Taken away while it waited: whoever closed it has the take, and nothing comes twice.
    const end = vi.fn()
    m.onEnd = end
    m.record(); say(block(0.5))
    const r = m.finish()
    m.end('hidden')
    expect([await r, end.mock.calls[0][1].data[0].length]).toEqual([null, 2048])
  })
  it('ends at its limit, when it is pulled out and when the page is hidden, keeps the take, and lets go', async () => {
    for (const why of ['limit', 'unplugged', 'hidden'] as const) {
      track = new Track()
      const m = new Mic(ways()), end = vi.fn()
      m.onEnd = end
      await m.open()
      m.record()
      if (why === 'limit') { const n = Math.ceil((MIC_LIMIT * 48000) / 2048); for (let i = 0; i < n; i++) { expect(end).not.toHaveBeenCalled(); say(block(0.1)) } } else { say(block(0.1)); if (why === 'unplugged') track.onended!(); else m.end('hidden') }
      expect(end).toHaveBeenCalledOnce()
      expect(end.mock.calls[0][0]).toBe(why)
      expect(end.mock.calls[0][1].data[0].length / 48000).toBeGreaterThan(why === 'limit' ? MIC_LIMIT - 0.1 : 0.04)
      expect([track.stopped, m.opened, m.recording]).toEqual([true, false, false])
    }
  })
  it('that is allowed too late, after it was closed, is let go at once', async () => {
    let give = (_: MediaStream) => {}
    const m = new Mic(ways({ ask: () => new Promise((r) => { give = r }) })), p = m.open()
    m.close()
    give(stream())
    expect(await p).toBe(false)
    expect([track.stopped, open, m.opened]).toEqual([true, 0, false])
  })
  it('says why it does not open, in words that help', async () => {
    for (const [name, why] of [['NotAllowedError', 'refused'], ['NotFoundError', 'missing'], ['OverconstrainedError', 'missing'], ['NotReadableError', 'busy'], ['NotSupportedError', 'unsupported'], ['InvalidStateError', 'failed']] as const) {
      expect(problemOf(new DOMException('', name))).toBe(why)
      expect(await new Mic(ways({ ask: () => Promise.reject(new DOMException('', name)) })).open()).toBe(why)
    }
    // The device answered, and then no sound could be taken from it: it is not kept.
    expect(await new Mic(ways({ listen: () => Promise.reject(new Error('no')) })).open()).toBe('failed')
    expect(track.stopped).toBe(true)
    expect(new Set(Object.values(SAYS)).size).toBe(5)
  })
})
