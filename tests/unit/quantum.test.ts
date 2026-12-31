import { beforeAll, describe, expect, it } from 'vitest'
import type { FromKernel, ToKernel } from '../../src/audio/protocol.ts'
import { DEMOS } from '../../src/content/demos.ts'
import { OUTPUTS } from '../../src/spec/instrument.ts'

/** The processor as the browser's audio thread runs it, with that thread's few globals put in place. */
interface Processor { port: { onmessage: ((e: { data: ToKernel }) => void) | null; sent: FromKernel[] }; process(i: Float32Array[][], o: Float32Array[][]): boolean }
let make: () => Processor
beforeAll(async () => {
  let kind!: new (o: unknown) => Processor
  Object.assign(globalThis, {
    sampleRate: 48000,
    AudioWorkletProcessor: class { port = { onmessage: null, sent: [] as FromKernel[], postMessage(m: FromKernel) { this.sent.push(m) } } },
    registerProcessor: (_: string, k: typeof kind) => { kind = k },
  })
  await import('../../src/audio/worklet.ts')
  make = () => new kind({ processorOptions: { score: DEMOS[0].build() } })
})
const TOTAL = 12800
/** What comes out when the browser asks for `sizes` frames, over and over. */
function play(...sizes: number[]) {
  const p = make(), out = [0, 1, 2].map(() => new Float32Array(TOTAL)), tell = (data: ToKernel) => p.port.onmessage!({ data })
  tell({ t: 'probe', output: OUTPUTS.findIndex((o) => o.id === 'oscA.out') })
  tell({ t: 'capture', on: true })
  tell({ t: 'play', from: 0, countIn: 0 })
  for (let at = 0, k = 0; at < TOTAL; k++) {
    const n = Math.min(sizes[k % sizes.length], TOTAL - at), main = [new Float32Array(n), new Float32Array(n)], probe = [new Float32Array(n)]
    expect(p.process([], [main, probe])).toBe(true)
    out[0].set(main[0], at); out[1].set(main[1], at); out[2].set(probe[0], at)
    at += n
  }
  tell({ t: 'capture', on: false })
  const tape = p.port.sent.flatMap((m) => (m.t === 'capture' ? [...m.l] : []))
  return { out, tape }
}

describe('whatever number of frames the browser asks for', () => {
  it('plays the same sound without a gap or a step', () => {
    const usual = play(128)
    expect(Math.max(...usual.out[0].map(Math.abs))).toBeGreaterThan(0.02)
    expect(Math.max(...usual.out[2].map(Math.abs))).toBeGreaterThan(0.02)
    for (const sizes of [[32], [256], [100], [441], [1], [7, 128, 33, 512]]) {
      const now = play(...sizes)
      now.out.forEach((x, k) => { expect(Buffer.compare(Buffer.from(x.buffer), Buffer.from(usual.out[k].buffer)), `${sizes.join()} frames, output ${k}`).toBe(0) })
    }
  })
  it('records the same sound', () => {
    const usual = play(128).tape
    expect(usual.length).toBe(TOTAL)
    for (const sizes of [[100], [441], [1]]) expect(play(...sizes).tape.slice(0, TOTAL)).toEqual(usual)
  })
})
