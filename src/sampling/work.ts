/** Long work on recordings, in a worker that is started for one task and ends with it. */
import { LATE } from '../late.ts'
import type { Made } from './change.ts'
import { type Peaks, peaksOf } from './peaks.ts'
import type { Answer, Task } from './work.worker.ts'

/** Frames up to which the page works the picture out itself: that takes some milliseconds, and starting a worker takes longer. */
const SHORT = 2 ** 21
/** How long a task may go without a sign of life, in milliseconds. */
const PATIENCE = 60000

function run<K extends Task['t']>(task: Extract<Task, { t: K }>, transfer: Transferable[], progress?: (f: number) => void, signal?: AbortSignal): Promise<Extract<Answer, { t: K }>> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Stopped', 'AbortError'))
    const w = new Worker(new URL('./work.worker.ts', import.meta.url), { type: 'module' })
    let timer = 0
    const end = () => { clearTimeout(timer); w.terminate(); signal?.removeEventListener('abort', stop) }, stop = () => { end(); reject(new DOMException('Stopped', 'AbortError')) }
    const wait = () => { clearTimeout(timer); timer = window.setTimeout(() => { end(); reject(new Error('That took too long, so it was stopped.')) }, PATIENCE) }
    signal?.addEventListener('abort', stop)
    w.onmessage = (e: MessageEvent<Answer>) => {
      const a = e.data
      if (a.t === 'progress') { wait(); return progress?.(a.f) }
      end()
      if (a.t === 'problem') reject(new Error(a.message))
      else resolve(a as Extract<Answer, { t: K }>)
    }
    w.onerror = () => { end(); reject(new Error(LATE)) }
    wait()
    w.postMessage(task, transfer)
  })
}
export async function peaksFor(data: Float32Array, signal?: AbortSignal): Promise<Peaks> {
  if (data.length <= SHORT) return peaksOf(data)
  const own = data.slice()
  try { return (await run({ t: 'peaks', data: own }, [own.buffer], undefined, signal)).peaks } catch (e) {
    // Without its worker the page draws the picture itself. That holds it up for a moment, but a recording is never lost for want of a picture.
    if (signal?.aborted) throw e
    return peaksOf(data)
  }
}
/** Stretches part of a recording by `ratio`, 0.5 to 2, at its own pitch. */
export async function stretch(d: readonly Float32Array[], rate: number, from: number, to: number, ratio: number, progress: (f: number) => void, signal: AbortSignal): Promise<Made> {
  const own = d.map((x) => x.slice(from, to)), { data, at } = await run({ t: 'stretch', data: own, rate, ratio }, own.map((x) => x.buffer), progress, signal), n = to - from
  // Attacks have a place of their own in the new recording, and everything between them lies evenly.
  const known = [...at, [n, data[0].length]]
  return { data, to: (f) => { const x = Math.max(0, Math.min(n, f - from)), i = Math.max(0, known.findLastIndex((k) => k[0] <= x)), a = known[i], b = known[i + 1] ?? a; return a === b || b[0] === a[0] ? a[1] : a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]) } }
}
