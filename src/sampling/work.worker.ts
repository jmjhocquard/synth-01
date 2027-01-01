/// <reference lib="webworker" />
import { type Peaks, peaksOf } from './peaks.ts'
import { stretched } from './stretch.ts'

export type Task = { t: 'peaks'; data: Float32Array } | { t: 'stretch'; data: Float32Array[]; rate: number; ratio: number }
export type Answer =
  | { t: 'progress'; f: number }
  | { t: 'peaks'; peaks: Peaks }
  | { t: 'stretch'; data: Float32Array<ArrayBuffer>[]; at: number[][] }
  | { t: 'problem'; message: string }

const post = (a: Answer, tr: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(a, tr)
self.onmessage = (e: MessageEvent<Task>) => {
  const m = e.data
  try {
    if (m.t === 'peaks') { const peaks = peaksOf(m.data); post({ t: 'peaks', peaks }, peaks.levels.flatMap((l) => [l.lo.buffer, l.hi.buffer])); return }
    // Ten times a second is often enough to be looked at. The page draws the editor again for each, and a slow one would do nothing else.
    let last = 0
    const r = stretched(m.data, m.rate, m.ratio, (f) => { const now = performance.now(); if (now - last >= 100) { last = now; post({ t: 'progress', f }) } })
    post({ t: 'stretch', ...r }, r.data.map((d) => d.buffer))
  } catch (x) { post({ t: 'problem', message: x instanceof RangeError ? 'There is not enough memory for that. Choose a shorter stretch.' : 'That did not work.' }) }
}
