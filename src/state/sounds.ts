/**
 * Which recordings the audio thread has, and how they get there: loaded, mixed to one channel, given their copies for high notes, and handed over
 * without a copy staying behind. Each is there once, however many zones and instruments play it, and goes when none does any more.
 */
import { host } from '../audio/host.ts'
import { copies } from '../dsp/copies.ts'
import type { Sound, ZoneSet, Zones } from '../dsp/zones.ts'
import { type Sampling, keysOf } from '../sampling/zone.ts'
import { recordings } from './recordings.ts'
import { mono, soundFor } from './sampling.ts'
import { notify } from './store.ts'

/** The seat of an instrument, or the preview. */
type User = number | 'preview'
interface Entry { here: boolean; done: Promise<boolean> }

/** A recording keeps its number for as long as the page is open, so a late message can never mean another one. */
const numbers = new Map<string, number>()
const numberOf = (key: string) => { let n = numbers.get(key); if (n === undefined) numbers.set(key, (n = numbers.size)); return n }
const there = new Map<string, Entry>()
const users = new Map<User, ReadonlySet<string>>()
/** Recordings that were looked for and are not on this device. `told`: the player knows. */
const gone = new Set<string>(), told = new Set<string>()
/** Only then is there an engine to send to. Everything is asked for again when it comes. */
let up = false

let worker: Worker | null = null, asked = 0
const waiting = new Map<number, (levels: Float32Array[] | null) => void>()
function stopWorker() {
  worker?.terminate()
  worker = null
  for (const f of [...waiting.values()]) f(null)
  waiting.clear()
}
/** Under this many frames the copies take a few milliseconds, less than the way to a worker and back. */
const SMALL = 65536
/** Null when the worker failed. The recording went with it then. */
function copiesOf(data: Float32Array): Promise<Float32Array[] | null> {
  if (data.length < SMALL || typeof Worker === 'undefined') return Promise.resolve(copies(data))
  return new Promise((resolve) => {
    try {
      if (!worker) {
        worker = new Worker(new URL('./copies.worker.ts', import.meta.url), { type: 'module' })
        worker.onmessage = (e: MessageEvent<{ id: number; levels: Float32Array[] }>) => { waiting.get(e.data.id)?.(e.data.levels); waiting.delete(e.data.id) }
        worker.onerror = stopWorker
      }
      const id = ++asked
      waiting.set(id, resolve)
      worker.postMessage({ id, data }, [data.buffer as ArrayBuffer])
    } catch { resolve(null) }
  })
}
async function load(key: string): Promise<Sound | null> {
  const get = async () => { const s = await soundFor(key); return s?.data[0]?.length ? { data: mono(s.data), rate: s.rate } : null }
  try {
    const s = await get()
    if (!s) return null
    const levels = (await copiesOf(s.data)) ?? copies((await get())!.data)
    return { id: numberOf(key), rate: s.rate, levels }
  } catch { return null }
}
/** One at a time: a decoded recording takes several times the room it has in the database. */
let line: Promise<unknown> = Promise.resolve()
const inLine = (key: string): Promise<Sound | null> => { const p = line.then(() => load(key)); line = p; return p }

function fetch(key: string): Entry {
  const had = there.get(key)
  if (had) return had
  const entry: Entry = { here: false, done: Promise.resolve(false) }
  there.set(key, entry)
  entry.done = inLine(key).then((s) => {
    // Nobody wants it any more.
    if (there.get(key) !== entry) return false
    if (!s) { there.delete(key); gone.add(key); return false }
    gone.delete(key)
    told.delete(key)
    host.send({ t: 'sounds', add: [s] }, s.levels.map((d) => d.buffer as ArrayBuffer))
    return (entry.here = true)
  })
  return entry
}
/** Takes out of the audio thread what nobody plays. A voice that still sounds keeps its recording until it is done. */
export function clean() {
  const used = new Set([...users.values()].flatMap((x) => [...x])), drop: number[] = []
  for (const [key, e] of there) if (!used.has(key)) { there.delete(key); if (e.here) drop.push(numberOf(key)) }
  if (drop.length) host.send({ t: 'sounds', drop })
}
/** This instrument plays no recordings any more. `clean` follows once everybody else has said what they play. */
export const release = (user: User) => void users.delete(user)
/** A new engine, which has nothing yet. What is on its way will reach it. */
export function newEngine() {
  up = true
  users.clear()
  gone.clear()
  for (const [key, e] of there) if (e.here) there.delete(key)
}
/** Another project: what is missing there is looked for and said again. */
export const tellAgain = () => { gone.clear(); told.clear() }

/** The zones as the audio thread takes them, without those whose recording is not there. */
const plain = (s: Sampling, has: (key: string) => boolean): Zones => ({ pick: s.pick, zones: s.zones.filter((x) => has(x.key)).map(({ key, name: _, ...x }) => ({ ...x, sound: numberOf(key) })) })
const absent = (s: Sampling) => s.zones.filter((x, i, all) => gone.has(x.key) && all.findIndex((y) => y.key === x.key) === i)
const listed = (names: readonly string[]) => (names.length < 4 ? names.join(', ') : `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`)
function tellMissing(s: Sampling) {
  const news = absent(s).filter((x) => !told.has(x.key))
  if (!news.length) return
  for (const x of news) told.add(x.key)
  const one = news.length === 1
  notify('error', `${listed(news.map((x) => x.name || 'A recording'))} ${one ? 'is' : 'are'} not stored in this browser, so the keys ${one ? 'it plays' : 'they play'} stay silent. Import the ${one ? 'file' : 'files'} again to hear ${one ? 'it' : 'them'}.`)
}
/**
 * Sends zones, and before them the recordings that are not there yet. When all are, `tell` is called before this returns. Otherwise zones that can
 * play already do so meanwhile, unless `whole` asks for all or nothing. `still` says whether they are wanted when the last recording has come.
 */
export async function giveZones(user: User, s: Sampling, tell: (z: Zones) => void, still: () => boolean, whole = false): Promise<void> {
  if (!up) return
  const keys = keysOf(s), here = (key: string) => there.get(key)?.here === true
  users.set(user, new Set(keys))
  // What was looked for in vain is not looked for again at every step of a drag. `onFound` tells when it has come.
  const coming = keys.filter((key) => !gone.has(key)).map(fetch), now = plain(s, here)
  if (coming.every((e) => e.here)) { tell(now); clean(); tellMissing(s); return }
  if (now.zones.length && !whole) tell(now)
  await Promise.all(coming.map((e) => e.done))
  if (!still()) return
  tell(plain(s, here))
  clean()
  tellMissing(s)
}

/** Loads under way for an export, so that two instruments with the same recording share it. */
const forJob = new Map<string, Promise<Sound | null>>()
/** Zones with their recordings, for an export. The worker takes them along, so they are loaded for it alone. */
export async function zonesForJob(s: Sampling): Promise<ZoneSet> {
  const keys = keysOf(s), all = await Promise.all(keys.map((key) => {
    let p = forJob.get(key)
    if (!p) { forJob.set(key, (p = inLine(key))); void p.finally(() => forJob.delete(key)) }
    return p
  }))
  const sounds = all.filter((x) => x !== null), lost = s.zones.filter((x, i, zs) => !all[keys.indexOf(x.key)] && zs.findIndex((y) => y.key === x.key) === i)
  if (lost.length) notify('info', `${listed(lost.map((x) => x.name || 'A recording'))} ${lost.length === 1 ? 'is' : 'are'} not stored in this browser and will be missing from the export.`)
  return { ...plain(s, (key) => !!all[keys.indexOf(key)]), sounds }
}

/** Called with the key of a recording that was missing and has just been stored. */
let found: (key: string) => void = () => {}
export const onFound = (f: (key: string) => void) => { found = f }
recordings.sound.hook('creating', (key, _row, transaction) => {
  if (gone.has(key)) transaction.on('complete', () => { gone.delete(key); told.delete(key); found(key) })
})
