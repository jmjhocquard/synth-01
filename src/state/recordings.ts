/**
 * The recordings on this device: imported files, takes and what was cut from them. They have a database of their own. Version 2.2 deletes at
 * every start what none of its projects uses, and must not find these when someone goes back to it.
 */
import Dexie, { type Table } from 'dexie'
import { type Kept, kept, pack, unpack } from '../files/exact.ts'
import type { Marks } from '../files/marks.ts'
import { readPlain } from '../files/pcm.ts'
import { FileProblem } from '../files/problem.ts'
import { HOME, VERSIONS, type Version, db, deleted } from './db.ts'

export { SHAPE, shapeOf } from '../files/shape.ts'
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
  /** What its file said of the note it was recorded at and of a loop. */
  marks?: Marks
}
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

const clean = (name: string) => name.replace(/\p{Cc}/gu, ' ').trim().slice(0, 80) || 'Recording'
const refused = (e: unknown): never => {
  const names = `${(e as Error)?.name} ${(e as { inner?: Error })?.inner?.name}`
  if (/quota/i.test(names)) throw new FileProblem('large', 'This browser has no room left for recordings. Delete some, or free space on the device.')
  if (/open|missingapi|invalidstate|security|databaseclosed|unknown/i.test(names)) throw new FileProblem('refused', 'This browser is blocking storage, so recordings cannot be kept here.')
  throw e
}
/** Stores a recording that is ready. The same sound again is found, not stored twice: `known` says so. */
export async function putRecording(k: Kept, name: string, tags: string[] = [], marks?: Marks): Promise<{ recording: Recording; known: boolean }> {
  const { bytes, ...about } = k, recording: Recording = { ...about, name: clean(name), added: Date.now(), size: bytes.length, tags, star: false, ...(marks ? { marks } : {}) }
  return recordings.transaction('rw', recordings.list, recordings.sound, async () => {
    const was = await recordings.list.get(k.key)
    // A recording that is here keeps the name, tags and star it was given.
    if (was && (await recordings.sound.where('key').equals(k.key).count())) return { recording: was, known: true }
    await recordings.sound.put({ key: k.key, bytes: bytes.buffer })
    await recordings.list.put(was ?? recording)
    return { recording: was ?? recording, known: false }
  }).catch(refused)
}
/** Keeps a sound, and works on the page to do it. Whole files are better made ready in the worker, with `takeStretch` or `packSound`. */
export const addRecording = async (data: readonly Float32Array[], rate: number, name: string, tags?: string[]) => putRecording(await pack(data, rate), name, tags)
/** Takes in a recording from a project file. What it is called there is not believed: its key is worked out from its sound. */
export const takeIn = async (bytes: Uint8Array<ArrayBuffer>, name: string) => putRecording(await unpack(bytes), name)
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
export interface Users { projects: string[]; sounds: string[] }
/** Everything stored on this device that uses recordings, by key, read once for all of them. `open` is the project on the screen, whose stored state may be behind it, and is left out. */
export async function users(open: string | null = null): Promise<Map<string, Users>> {
  const all = new Map<string, Users>(), add = (x: unknown, name: string, where: keyof Users) => {
    for (const k of keysIn(x)) { let u = all.get(k); if (!u) all.set(k, u = { projects: [], sounds: [] }); u[where].push(name) }
  }
  await db.projects.each((r) => { if (r.id !== open) add(r.data, r.name, 'projects') })
  for (const r of deleted.values()) if (r.id !== open) add(r.data, `${r.name} (deleted)`, 'projects')
  await db.patches.each((r) => add(r.data, r.name, 'sounds'))
  await db.settings.where('key').startsWith(VERSIONS).each((r) => { for (const v of (r.value as Version[]) ?? []) add(v.data, `${v.data?.name} (earlier version)`, 'projects') })
  for (const [k, u] of all) all.set(k, { projects: [...new Set(u.projects)], sounds: u.sounds })
  return all
}
/** The projects and sounds on this device that use a recording. */
export const usersOf = async (key: string): Promise<Users> => (await users()).get(key) ?? { projects: [], sounds: [] }
/** Deletes recordings. Whoever calls it has shown what uses them; nothing here deletes on its own. */
export const removeRecordings = (keys: readonly string[]) => recordings.transaction('rw', recordings.list, recordings.sound, async () => {
  await recordings.list.bulkDelete([...keys])
  await recordings.sound.bulkDelete([...keys])
})
