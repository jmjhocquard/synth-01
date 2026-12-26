/** Audio files in and out, for the page. Everything heavy happens in a worker that is started for one task and ends with it, so nothing is loaded before it is needed and a task can always be stopped. */
import type { Kept } from './exact.ts'
import { decoded, limits } from './limits.ts'
import { FileProblem } from './problem.ts'
import { type Look, Peaks, type Stretch, fold, nameOf } from './shape.ts'
import type { Answer, Task, Unpacked } from './tasks.ts'
import type { Format, Goal } from './write.ts'

export { FileProblem }
export type { Format, Goal, Kept, Look, Stretch, Unpacked }
export interface Watch { progress?: (f: number) => void; signal?: AbortSignal }
/** How long a task may go without a sign of life, in milliseconds. Browsers can leave a request without any answer. */
const PATIENCE = 30000
/** Largest file the page decodes as a whole, where the worker cannot. */
const WHOLE = 60 * 1024 * 1024
const late = () => new FileProblem('late', 'That took too long, so it was stopped.')
const stopped = () => new DOMException('Stopped', 'AbortError')

type Piece = Extract<Answer, { t: 'piece' }>
function run<K extends Task['t']>(task: Extract<Task, { t: K }>, { progress, signal }: Watch = {}, transfer: Transferable[] = [], piece?: (p: Piece) => void): Promise<Extract<Answer, { t: K }>> {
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
      if (a.t === 'piece') { wait(); return piece?.(a) }
      end()
      if (a.t === 'problem') reject(new FileProblem(a.why, a.message))
      else resolve(a as Extract<Answer, { t: K }>)
    }
    w.onerror = () => { end(); reject(new FileProblem('refused', 'The part of SYNTH-01 that reads and writes audio files could not be loaded.')) }
    wait()
    w.postMessage(task, transfer)
  })
}
export async function lookInto(file: Blob, watch?: Watch): Promise<Look> {
  // Asked here and not in the worker: WebKit leaves the question what is in an empty file without any answer.
  if (!file.size) throw new FileProblem('empty', 'That file is empty.')
  return (await run({ t: 'look', file }, watch)).look
}
/** Whether a worker can read it a stretch at a time. Otherwise the page has to decode the whole of it. */
const inPieces = (file: Blob, l: Look) =>
  // Opus starts with a few silent milliseconds that belong to the codec. WebKit's decoder for workers leaves them in, the page's takes them out.
  l.direct && !(l.codec === 'opus' && file.size <= WHOLE && decoded(l) <= limits().memory)
/** The sound of a file between two moments, in seconds. */
export async function readStretch(file: Blob, l: Look, from: number, to: number, watch?: Watch): Promise<Stretch> {
  if (inPieces(file, l)) return (await run({ t: 'read', file, from, to }, watch)).stretch
  const a = await whole(file, l, watch), at = Math.round(from * a.sampleRate), n = Math.min(a.length, Math.round(to * a.sampleRate))
  if (n <= at) throw new FileProblem('empty', 'There is no sound in that stretch of the file.')
  return { data: fold(channels(a).map((d) => d.slice(at, n))), rate: a.sampleRate, missing: 0 }
}
/** The same as a recording that can be stored. All of the work is done off the page. */
export async function takeStretch(file: Blob, l: Look, from: number, to: number, watch?: Watch): Promise<{ kept: Kept; missing: number }> {
  if (inPieces(file, l)) return run({ t: 'take', file, from, to }, watch)
  const s = await readStretch(file, l, from, to, watch)
  return { kept: await packSound(s.data, s.rate, watch), missing: s.missing }
}
/** Makes a recording that can be stored of sound that is there. The arrays are handed over and are empty afterwards. */
export const packSound = async (data: Float32Array<ArrayBuffer>[], rate: number, watch?: Watch, any = false) => (await run({ t: 'pack', channels: data, rate, any }, watch, data.map((d) => d.buffer))).kept
/**
 * Draws a file from its beginning to its end, however long it is, and hands over the picture while it grows: lowest and highest value of
 * `of` stretches from the one numbered `from` on. Gives the seconds that could be read.
 */
export async function drawFile(file: Blob, l: Look, bins: number, piece: (p: { from: number; peaks: Int8Array; of: number }) => void, watch?: Watch): Promise<number> {
  if (inPieces(file, l)) return (await run({ t: 'scan', file, bins }, watch, [], piece)).seconds
  const a = await whole(file, l, watch), all = channels(a), peaks = new Peaks(a.length, bins)
  for (let at = 0; at < a.length; at += a.sampleRate * 20) {
    if (watch?.signal?.aborted) throw stopped()
    peaks.add(all.map((d) => d.subarray(at, at + a.sampleRate * 20)), at)
    const x = peaks.take(at + a.sampleRate * 20 >= a.length)
    if (x) piece({ ...x, of: peaks.bins })
    await new Promise((r) => setTimeout(r))
  }
  return a.duration
}
/** Takes recordings out of a project file, by the names they have in it. One that is damaged says so, and the others come all the same. */
export const unpackFrom = async (file: Blob, names: string[], most: number, watch?: Watch) => (await run({ t: 'unpack', file, names, most }, watch)).all

const channels = (a: AudioBuffer) => Array.from({ length: a.numberOfChannels }, (_, c) => a.getChannelData(c))
/** The file that was decoded last, for a player who listens to it, draws it and then takes a stretch. */
let last: { file: Blob; sound: Promise<AudioBuffer> } | null = null
/** Lets go of it. */
export const forgetFile = () => { last = null }
async function whole(file: Blob, l: Look, watch?: Watch): Promise<AudioBuffer> {
  // Others play a kind of file and still have no decoder that a worker can use.
  if (file.size > WHOLE) throw new FileProblem('large', `This browser can only read ${nameOf(l.container)} files up to ${WHOLE / 1024 / 1024} MB.`)
  if (decoded(l) > limits().memory) throw new FileProblem('large', `This browser can only read ${nameOf(l.container)} files like this one up to ${Math.floor(limits().memory / (l.rate * l.channels * 4) / 60)} minutes. Cut it, or save it as WAV, FLAC or MP3.`)
  if (last?.file !== file) {
    const mine = { file, sound: file.arrayBuffer().then((b) => decodeWhole(b, l)) }
    last = mine
    mine.sound.catch(() => { if (last === mine) last = null })
  }
  const { signal } = watch ?? {}
  if (!signal) return last.sound
  if (signal.aborted) throw stopped()
  return new Promise((yes, no) => { signal.addEventListener('abort', () => no(stopped()), { once: true }); last!.sound.then(yes, no) })
}
function decodeWhole(bytes: ArrayBuffer, l: Look): Promise<AudioBuffer> {
  let timer = 0
  const limit = new Promise<never>((_, no) => { timer = window.setTimeout(() => no(late()), PATIENCE) })
  const kind = l.codec === 'unknown' ? nameOf(l.container) : `${nameOf(l.container)} (${l.codec})`
  const read = new OfflineAudioContext(1, 1, Math.min(96000, Math.max(8000, l.rate))).decodeAudioData(bytes).catch(() => { throw new FileProblem('browser', `This browser cannot read ${kind} files. Save it as WAV, FLAC or MP3.`) })
  return Promise.race([read, limit]).finally(() => clearTimeout(timer))
}
/** Writes sound into a file. The arrays are handed over and are empty afterwards. */
export const writeFile = async (channels: Float32Array<ArrayBuffer>[], rate: number, goal: Goal, watch?: Watch) => (await run({ t: 'write', channels, rate, goal }, watch, channels.map((c) => c.buffer))).bytes
