/** Audio files in and out, for the page. Everything heavy happens in a worker that is started for one task and ends with it, so nothing is loaded before it is needed and a task can always be stopped. */
import type { Answer, Task } from './files.worker.ts'
import { FileProblem } from './problem.ts'
import { type Look, type Stretch, fold, nameOf } from './shape.ts'
import type { Format, Goal } from './write.ts'

export { FileProblem }
export type { Format, Goal, Look, Stretch }
export interface Watch { progress?: (f: number) => void; signal?: AbortSignal }
/** How long a task may go without a sign of life, in milliseconds. Browsers can leave a request without any answer. */
const PATIENCE = 30000
/** Largest file the page decodes as a whole, where the worker cannot. */
const WHOLE = 60 * 1024 * 1024
const late = () => new FileProblem('late', 'That took too long, so it was stopped.')
const stopped = () => new DOMException('Stopped', 'AbortError')

function run<K extends Task['t']>(task: Extract<Task, { t: K }>, { progress, signal }: Watch = {}, transfer: Transferable[] = []): Promise<Extract<Answer, { t: K }>> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(stopped())
    const w = new Worker(new URL('./files.worker.ts', import.meta.url), { type: 'module' })
    let timer = 0
    const end = () => { clearTimeout(timer); w.terminate(); signal?.removeEventListener('abort', stop) }, stop = () => { end(); reject(stopped()) }
    const wait = () => { clearTimeout(timer); timer = window.setTimeout(() => { end(); reject(late()) }, PATIENCE) }
    signal?.addEventListener('abort', stop)
    w.onmessage = (e: MessageEvent<Answer>) => {
      const a = e.data
      if (a.t === 'progress') { wait(); return progress?.(a.f) }
      end()
      if (a.t === 'problem') reject(new FileProblem(a.why, a.message))
      else resolve(a as Extract<Answer, { t: K }>)
    }
    w.onerror = () => { end(); reject(new FileProblem('refused', 'The part of SYNTH-01 that reads and writes audio files could not be loaded.')) }
    wait()
    w.postMessage(task, transfer)
  })
}
export const lookInto = async (file: Blob, watch?: Watch): Promise<Look> => (await run({ t: 'look', file }, watch)).look
/** The sound of a file between two moments, in seconds. */
export async function readStretch(file: Blob, l: Look, from: number, to: number, watch?: Watch): Promise<Stretch> {
  // Opus starts with a few silent milliseconds that belong to the codec. WebKit's decoder for workers leaves them in, the page's takes them out.
  if (l.direct && !(l.codec === 'opus' && file.size <= WHOLE)) return (await run({ t: 'read', file, from, to }, watch)).stretch
  // Others play a kind of file and still have no decoder that a worker can use.
  if (file.size > WHOLE) throw new FileProblem('large', `This browser can only read ${nameOf(l.container)} files up to 60 MB.`)
  const a = await decodeWhole(await file.arrayBuffer(), l), at = Math.round(from * a.sampleRate), n = Math.min(a.length, Math.round(to * a.sampleRate))
  if (n <= at) throw new FileProblem('empty', 'There is no sound in that stretch of the file.')
  return { data: fold(Array.from({ length: a.numberOfChannels }, (_, c) => a.getChannelData(c).slice(at, n))), rate: a.sampleRate, missing: 0 }
}
function decodeWhole(bytes: ArrayBuffer, l: Look): Promise<AudioBuffer> {
  let timer = 0
  const limit = new Promise<never>((_, no) => { timer = window.setTimeout(() => no(late()), PATIENCE) })
  const kind = l.codec === 'unknown' ? nameOf(l.container) : `${nameOf(l.container)} (${l.codec})`
  const read = new OfflineAudioContext(1, 1, l.rate).decodeAudioData(bytes).catch(() => { throw new FileProblem('browser', `This browser cannot read ${kind} files. Save it as WAV, FLAC or MP3.`) })
  return Promise.race([read, limit]).finally(() => clearTimeout(timer))
}
/** Writes sound into a file. The arrays are handed over and are empty afterwards. */
export const writeFile = async (channels: Float32Array<ArrayBuffer>[], rate: number, goal: Goal, watch?: Watch) => (await run({ t: 'write', channels, rate, goal }, watch, channels.map((c) => c.buffer))).bytes
