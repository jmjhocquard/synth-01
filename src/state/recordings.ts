/**
 * The recordings on this device: imported files, takes and what was cut from them. They have a database of their own. Version 2.2 deletes at
 * every start what none of its projects uses, and must not find these when someone goes back to it.
 */
import Dexie, { type Table } from 'dexie'
import { keep, kept, nameOfSound } from '../files/exact.ts'
import { readPlain } from '../files/pcm.ts'
import { FileProblem } from '../files/problem.ts'
import { HOME, db } from './db.ts'

/** What is known of a recording without loading its sound. */
export interface Recording {
  /** The hash of its sound. */
  key: string
  name: string
  added: number
  rate: number
  channels: number
  frames: number
  /** Bytes it takes here. */
  size: number
  tags: string[]
  star: boolean
  /** Lowest and highest value of each of 256 stretches, from -127 to 127, to draw it small. */
  shape: Int8Array<ArrayBuffer>
}
export const SHAPE = 256
class Db extends Dexie {
  list!: Table<Recording, string>
  /** Apart from the list, so that showing the list loads no sound. */
  sound!: Table<{ key: string; bytes: ArrayBuffer }, string>
  constructor() {
    super(`${HOME}-recordings`)
    this.version(1).stores({ list: 'key, added', sound: 'key' })
  }
}
export const recordings = new Db()

export function shapeOf(channels: readonly Float32Array[]): Int8Array<ArrayBuffer> {
  const n = channels[0]?.length ?? 0, out = new Int8Array(SHAPE * 2)
  for (let k = 0; k < SHAPE; k++) {
    const from = Math.floor((k * n) / SHAPE), to = Math.min(n, Math.max(from + 1, Math.floor(((k + 1) * n) / SHAPE)))
    let lo = 1, hi = -1
    for (const d of channels) for (let i = from; i < to; i++) { if (d[i] < lo) lo = d[i]; if (d[i] > hi) hi = d[i] }
    if (hi >= lo) { out[k * 2] = Math.round(Math.max(-1, Math.min(1, lo)) * 127); out[k * 2 + 1] = Math.round(Math.max(-1, Math.min(1, hi)) * 127) }
  }
  return out
}
const clean = (name: string) => name.replace(/\p{Cc}/gu, ' ').trim().slice(0, 80) || 'Recording'
const full = (e: unknown): never => {
  if (/quota/i.test(`${(e as Error)?.name} ${(e as { inner?: Error })?.inner?.name}`)) throw new FileProblem('large', 'This browser has no room left for recordings. Delete some, or free space on the device.')
  throw e
}
async function put(bytes: Uint8Array<ArrayBuffer>, key: string, sound: { data: readonly Float32Array[]; rate: number }, more: { name: string; tags?: string[] }): Promise<{ recording: Recording; known: boolean }> {
  const recording: Recording = { key, name: clean(more.name), added: Date.now(), rate: sound.rate, channels: sound.data.length, frames: sound.data[0].length, size: bytes.length, tags: more.tags ?? [], star: false, shape: shapeOf(sound.data) }
  return recordings.transaction('rw', recordings.list, recordings.sound, async () => {
    const was = await recordings.list.get(key)
    // A recording that is here keeps the name, tags and star it was given.
    if (was && (await recordings.sound.where('key').equals(key).count())) return { recording: was, known: true }
    await recordings.sound.put({ key, bytes: bytes.buffer })
    await recordings.list.put(was ?? recording)
    return { recording: was ?? recording, known: false }
  }).catch(full)
}
/** Keeps a sound. The same one again is found, not stored twice: `known` says so. */
export async function addRecording(data: readonly Float32Array[], rate: number, name: string, tags?: string[]) {
  const bytes = keep(data, rate)
  return put(bytes, await nameOfSound(bytes), { data, rate }, { name, tags })
}
/** Takes in a recording from a project file. What it is called there is not believed: its key is worked out from its sound. */
export async function takeIn(bytes: Uint8Array<ArrayBuffer>, name: string) {
  const file = new Blob([bytes]), p = await kept(file)
  return put(bytes, await nameOfSound(bytes), { data: await readPlain(file, p, 0, p.frames), rate: p.rate }, { name })
}
/** The bytes as they are kept, for a project file. */
export const bytesOf = async (key: string) => { const r = await recordings.sound.get(key); return r ? new Uint8Array(r.bytes) : null }
export async function soundOf(key: string): Promise<{ data: Float32Array[]; rate: number } | null> {
  const b = await bytesOf(key)
  if (!b) return null
  const file = new Blob([b]), p = await kept(file)
  return { data: await readPlain(file, p, 0, p.frames), rate: p.rate }
}
export const allRecordings = () => recordings.list.orderBy('added').reverse().toArray()
export async function change(key: string, to: Partial<Pick<Recording, 'name' | 'tags' | 'star'>>): Promise<void> {
  await recordings.list.update(key, { ...to, ...(to.name === undefined ? {} : { name: clean(to.name) }), ...(to.tags ? { tags: [...new Set(to.tags.map((t) => t.trim().slice(0, 40)).filter(Boolean))].slice(0, 12) } : {}) })
}
/** Every key a stored thing speaks of, wherever it stands in it. */
export function keysIn(x: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(x)) for (const y of x) keysIn(y, out)
  else if (x && typeof x === 'object') for (const y of Object.values(x)) keysIn(y, out)
  else if (typeof x === 'string' && /^[0-9a-f]{64}$/.test(x)) out.add(x)
  return out
}
/** The projects and sounds on this device that use a recording. */
export async function usersOf(key: string): Promise<{ projects: string[]; sounds: string[] }> {
  const projects: string[] = [], sounds: string[] = []
  await db.projects.each((r) => { if (keysIn(r.data).has(key)) projects.push(r.name) })
  await db.patches.each((r) => { if (keysIn(r.data).has(key)) sounds.push(r.name) })
  return { projects, sounds }
}
/** Deletes recordings. Whoever calls it has shown what uses them; nothing here deletes on its own. */
export const removeRecordings = (keys: readonly string[]) => recordings.transaction('rw', recordings.list, recordings.sound, async () => {
  await recordings.list.bulkDelete([...keys])
  await recordings.sound.bulkDelete([...keys])
})
