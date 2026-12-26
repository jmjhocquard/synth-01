/// <reference lib="webworker" />
import { builtinSample } from '../dsp/samples.ts'
import type { SampleData } from '../dsp/voice.ts'
import { type RenderJob, renderJob } from './render.ts'
import { type WavFormat, encodeWav } from './wav.ts'

export type Job =
  | { id: number; t: 'sample'; index: number }
  | { id: number; t: 'wav'; job: RenderJob; bits: WavFormat }
  | { id: number; t: 'encode'; l: Float32Array[]; r: Float32Array[]; rate: number; bits: WavFormat }
export type Reply =
  | { id: number; t: 'sample'; sample: SampleData | null }
  | { id: number; t: 'wav'; bytes: Uint8Array<ArrayBuffer>; seconds: number; peak: number; held: number }
  | { id: number; t: 'progress'; f: number }
  | { id: number; t: 'error'; message: string }

const post = (m: Reply, tr: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, tr)
const join = (xs: Float32Array[]) => {
  const o = new Float32Array(xs.reduce((n, x) => n + x.length, 0))
  let at = 0
  for (const x of xs.splice(0)) { o.set(x, at); at += x.length }
  return o
}
const wav = (id: number, l: Float32Array, r: Float32Array, rate: number, bits: WavFormat, held = 1) => {
  let peak = 0
  for (let i = 0; i < l.length; i++) peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]))
  const bytes = encodeWav([l, r], rate, bits)
  post({ id, t: 'wav', bytes, seconds: l.length / rate, peak, held }, [bytes.buffer])
}
self.onmessage = (e: MessageEvent<Job>) => {
  const m = e.data
  try {
    if (m.t === 'sample') post({ id: m.id, t: 'sample', sample: builtinSample(m.index) })
    else if (m.t === 'encode') wav(m.id, join(m.l), join(m.r), m.rate, m.bits)
    else {
      const { l, r, held } = renderJob(m.job, (f) => post({ id: m.id, t: 'progress', f }))
      wav(m.id, l, r, m.job.rate, m.bits, held)
    }
  } catch (err) {
    post({ id: m.id, t: 'error', message: err instanceof Error ? err.message : String(err) })
  }
}
