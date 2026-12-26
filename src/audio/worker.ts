/// <reference lib="webworker" />
import { builtinSample } from '../dsp/samples.ts'
import type { SampleData } from '../dsp/voice.ts'
import { crc } from '../files/zip.ts'
import { type End, finish, gainTo, loudest, scale, single } from './finish.ts'
import { type RenderJob, jobSeconds, renderJob } from './render.ts'

type Data = Float32Array<ArrayBuffer>[]
/** What to make of a rendering. */
export interface Shape {
  end: End
  /** Steps in front of the stretch that is wanted. They are rendered, so that everything is where it is in the song, and then cut off. */
  skip: number
  channels: 1 | 2
  /** The peak it is brought to, as a level, or null. */
  peak: number | null
  /** Put aside until others are ready too: Blobs, which the browser can keep on disk. */
  /** A loop is limited once it is closed, unless the file can hold any level. */
  limit: boolean
  aside?: boolean
}
/** What still changes when a sound is taken up again: its length, and its level, by so much or up to a peak. */
export interface Polish { frames: number; gain: number | null; peak: number | null; channels: 1 | 2 }
export interface Sound { rate: number; frames: number; peak: number; /** What it was multiplied by. */ gain: number; /** How far the limiter came down, as a gain; 1 when it had nothing to do. */ held: number }
export type Job =
  | { id: number; t: 'sample'; index: number }
  | { id: number; t: 'render'; job: RenderJob; shape: Shape }
  | { id: number; t: 'take'; l: Data; r: Data; rate: number }
  | ({ id: number; t: 'polish'; aside: Blob[] } & Polish)
  | { id: number; t: 'seal'; bytes: Uint8Array<ArrayBuffer>; type: string }
export type Reply =
  | { id: number; t: 'sample'; sample: SampleData | null }
  | { id: number; t: 'sound'; sound: Sound; data: Data }
  | { id: number; t: 'aside'; sound: Sound; aside: Blob[] }
  | { id: number; t: 'polished'; data: Data; gain: number }
  | { id: number; t: 'sealed'; blob: Blob; sum: number }
  | { id: number; t: 'progress'; f: number }
  | { id: number; t: 'error'; message: string }

const post = (m: Reply, tr: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, tr)
/** Brings the pieces of a recording together, letting go of each as it is taken. */
const join = (xs: Data) => {
  const o = new Float32Array(xs.reduce((n, x) => n + x.length, 0))
  let at = 0
  for (const x of xs.splice(0)) { o.set(x, at); at += x.length }
  return o
}
async function run(m: Job): Promise<void> {
  const { id } = m
  if (m.t === 'sample') return post({ id, t: 'sample', sample: builtinSample(m.index) })
  if (m.t === 'render') {
    const { job, shape } = m, { rate } = job, x = renderJob(job, (f) => post({ id, t: 'progress', f })), skip = Math.round(((shape.skip * 15) / job.score.tempo) * rate)
    const { data, ...facts } = finish(x.l as Data[0], x.r as Data[0], rate, { end: shape.end, skip, body: Math.round(jobSeconds(job) * rate) - skip, channels: shape.channels, limit: shape.limit, peak: shape.peak }, x.held)
    const sound = { ...facts, rate, frames: data[0].length }
    return shape.aside ? post({ id, t: 'aside', sound, aside: data.map((d) => new Blob([d])) }) : post({ id, t: 'sound', sound, data }, data.map((d) => d.buffer))
  }
  if (m.t === 'take') {
    const data = [join(m.l), join(m.r)]
    return post({ id, t: 'aside', sound: { rate: m.rate, frames: data[0].length, peak: loudest(data), gain: 1, held: 1 }, aside: data.map((d) => new Blob([d])) })
  }
  if (m.t === 'polish') {
    let data: Data = []
    // Silence behind a file that has to be as long as another one is read with it, not copied to it.
    for (const b of m.aside) data.push(new Float32Array(await new Blob([b, new Uint8Array(Math.max(0, m.frames * 4 - b.size))]).arrayBuffer()))
    if (m.channels === 1) data = single(data)
    const gain = m.gain ?? gainTo(m.peak === null ? 0 : loudest(data), m.peak)
    scale(data, gain)
    return post({ id, t: 'polished', data, gain }, data.map((d) => d.buffer))
  }
  return post({ id, t: 'sealed', blob: new Blob([m.bytes], { type: m.type }), sum: crc(m.bytes) })
}
self.onmessage = (e: MessageEvent<Job>) => {
  run(e.data).catch((x: unknown) => post({ id: e.data.id, t: 'error', message: x instanceof RangeError || (x as Error)?.name === 'NotReadableError' ? 'There is not enough memory for that. Choose a lower sample rate or a shorter stretch.' : x instanceof Error ? x.message : String(x) }))
}
