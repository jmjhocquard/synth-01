/** What the worker for audio files can be asked to do. Apart from the worker itself, so that tests can do the same without one. */
import { type Kept, pack, refuseSilence, unpack } from './exact.ts'
import { readMarks } from './marks.ts'
import { FileProblem, type Why } from './problem.ts'
import { look, scan, stretch } from './read.ts'
import type { Look, Stretch } from './shape.ts'
import { type Goal, write } from './write.ts'
import { unzip } from './zip.ts'

export type Task =
  | { t: 'look'; file: Blob }
  | { t: 'read'; file: Blob; from: number; to: number }
  /** Reads a stretch and makes a recording of it. */
  | { t: 'take'; file: Blob; from: number; to: number }
  /** Makes a recording of sound that is there already. */
  | { t: 'pack'; channels: Float32Array[]; rate: number; /** Silence too: whoever keeps it knows. */ any?: boolean }
  | { t: 'scan'; file: Blob; bins: number }
  /** Takes recordings out of a project file, each on its own terms. */
  | { t: 'unpack'; file: Blob; names: string[]; most: number }
  | { t: 'write'; channels: Float32Array[]; rate: number; goal: Goal }
export interface Unpacked { name: string; kept?: Kept; problem?: string }
export type Answer =
  | { t: 'progress'; f: number }
  | { t: 'piece'; from: number; peaks: Int8Array<ArrayBuffer>; of: number }
  | { t: 'look'; look: Look }
  | { t: 'read'; stretch: Stretch }
  | { t: 'take'; kept: Kept; missing: number }
  | { t: 'pack'; kept: Kept }
  | { t: 'scan'; seconds: number }
  | { t: 'unpack'; all: Unpacked[] }
  | { t: 'write'; bytes: Uint8Array<ArrayBuffer> }
  | { t: 'problem'; why: Why; message: string }

const make = async (data: readonly Float32Array[], rate: number) => { refuseSilence(data); return pack(data, rate) }
async function run(m: Task, post: (a: Answer, tr?: Transferable[]) => void): Promise<void> {
  const progress = (f: number) => post({ t: 'progress', f })
  if (m.t === 'look') { const x = await look(m.file), marks = x.container === 'wav' ? await readMarks(m.file).catch(() => undefined) : undefined; post({ t: 'look', look: marks ? { ...x, marks } : x }) }
  else if (m.t === 'read') { const s = await stretch(m.file, m.from, m.to, progress); post({ t: 'read', stretch: s }, s.data.map((d) => d.buffer)) }
  else if (m.t === 'take') { const s = await stretch(m.file, m.from, m.to, progress), kept = await make(s.data, s.rate); post({ t: 'take', kept, missing: s.missing }, [kept.bytes.buffer]) }
  else if (m.t === 'pack') { const kept = await (m.any ? pack : make)(m.channels, m.rate); post({ t: 'pack', kept }, [kept.bytes.buffer]) }
  else if (m.t === 'scan') post({ t: 'scan', seconds: await scan(m.file, m.bins, (from, peaks, of) => post({ t: 'piece', from, peaks, of }, [peaks.buffer])) })
  else if (m.t === 'unpack') {
    const there = await unzip(m.file, m.most), all: Unpacked[] = []
    for (const name of m.names) {
      try { all.push({ name, kept: await unpack(await there.find((e) => e.name === name)!.bytes()) }) } catch (x) { all.push({ name, problem: x instanceof FileProblem ? x.message : 'It could not be read.' }) }
      progress(all.length / m.names.length)
    }
    post({ t: 'unpack', all }, all.flatMap((x) => (x.kept ? [x.kept.bytes.buffer] : [])))
  } else {
    const bytes = await write(m.channels, m.rate, m.goal, progress)
    post({ t: 'write', bytes }, [bytes.buffer])
  }
}
export const answer = (m: Task, post: (a: Answer, tr?: Transferable[]) => void) => run(m, post).catch((x: unknown) => {
  const name = (x as Error)?.name
  post(x instanceof FileProblem ? { t: 'problem', why: x.why, message: x.message }
    : name === 'NotReadableError' || name === 'NotFoundError' ? { t: 'problem', why: 'refused', message: 'The file cannot be reached any more. It may have been moved or changed. Choose it again.' }
      : { t: 'problem', why: 'refused', message: x instanceof RangeError ? 'There is not enough memory for that.' : 'That did not work.' })
})
