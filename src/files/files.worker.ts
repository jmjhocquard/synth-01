/// <reference lib="webworker" />
import { FileProblem, type Why } from './problem.ts'
import { look, stretch } from './read.ts'
import type { Look, Stretch } from './shape.ts'
import { type Goal, write } from './write.ts'

export type Task =
  | { t: 'look'; file: Blob }
  | { t: 'read'; file: Blob; from: number; to: number }
  | { t: 'write'; channels: Float32Array[]; rate: number; goal: Goal }
export type Answer =
  | { t: 'progress'; f: number }
  | { t: 'look'; look: Look }
  | { t: 'read'; stretch: Stretch }
  | { t: 'write'; bytes: Uint8Array<ArrayBuffer> }
  | { t: 'problem'; why: Why; message: string }

const post = (a: Answer, tr: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(a, tr)
const progress = (f: number) => post({ t: 'progress', f })
async function run(m: Task): Promise<void> {
  if (m.t === 'look') return post({ t: 'look', look: await look(m.file) })
  if (m.t === 'read') { const s = await stretch(m.file, m.from, m.to, progress); return post({ t: 'read', stretch: s }, s.data.map((d) => d.buffer)) }
  const bytes = await write(m.channels, m.rate, m.goal, progress)
  post({ t: 'write', bytes }, [bytes.buffer])
}
self.onmessage = (e: MessageEvent<Task>) => {
  run(e.data).catch((x: unknown) => post(x instanceof FileProblem ? { t: 'problem', why: x.why, message: x.message } : { t: 'problem', why: 'refused', message: x instanceof RangeError ? 'There is not enough memory for that.' : 'That did not work.' }))
}
