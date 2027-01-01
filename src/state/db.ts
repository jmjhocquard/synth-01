import Dexie, { type Table } from 'dexie'
import type { SampleData } from '../dsp/voice.ts'
import { type Patch, type Project, ProjectError, type Stored, parsePatch, parseProject, patchJson, toFile } from '../project/schema.ts'

export interface ProjectRow { id: string; name: string; updated: number; data: Stored }
export interface PatchRow { id: string; name: string; updated: number; data: Patch }
export interface SampleRow { key: string; name: string; rate: number; root: number; data: ArrayBuffer }
interface Setting { key: string; value: unknown }

/** A preview stands beside the release on the same site. It keeps its own things, so that trying it changes nothing in the release. */
export const HOME = /\/mk2\//.test(globalThis.location?.pathname ?? '') ? 'synth-01-preview' : 'synth-01'

class Db extends Dexie {
  projects!: Table<ProjectRow, string>
  patches!: Table<PatchRow, string>
  samples!: Table<SampleRow, string>
  settings!: Table<Setting, string>
  constructor() {
    super(HOME)
    this.version(1).stores({ projects: 'id, updated', patches: 'id, updated', samples: 'key', settings: 'key' })
  }
}
export const db = new Db()

/** Stamp of the last version this tab read or wrote, per project. */
const seen = new Map<string, number>()
/** Each project as it was last written or read here. Projects are never changed in place, so the same one again has nothing new in it. */
const stored = new Map<string, Project>()
let lastStamp = 0
const stamp = () => (lastStamp = Math.max(Date.now(), lastStamp + 1))

/**
 * Saves, or forks when another tab saved the same project since we opened it. Returns the id used. What was not changed
 * here since the last time is not written again, as long as the project is still there.
 */
export async function saveProject(id: string | null, data: Project): Promise<{ id: string; name: string; forked: boolean }> {
  let done = () => {}, before: ProjectRow | undefined
  const r = await db.transaction('rw', db.projects, db.settings, async () => {
    const row = id ? await db.projects.get(id) : undefined
    if (row && stored.get(row.id) === data) {
      // It is still the one to open at the next start.
      await db.settings.put({ key: 'last', value: row.id })
      return { id: row.id, name: data.name, forked: false }
    }
    const forked = !!row && row.updated !== (seen.get(row.id) ?? row.updated)
    const use = !id || forked ? crypto.randomUUID() : id
    const updated = stamp()
    const next = forked ? { ...data, name: `${data.name} (this tab)`.slice(0, 80) } : data
    await db.projects.put({ id: use, name: next.name, updated, data: toFile(next) })
    await db.settings.put({ key: 'last', value: use })
    done = () => { seen.set(use, updated); stored.set(use, data) }
    before = forked ? undefined : row
    return { id: use, name: next.name, forked }
  })
  // Only now: a transaction can still fall through after its last write.
  done()
  // By itself: when there is no room for it, the project is saved all the same.
  if (before) void keepVersion(before).catch(() => {})
  return r
}
/** Earlier states of a project, oldest first, beside it in the settings, where version 2.3 leaves them alone. */
export interface Version { at: number; data: Stored }
export const VERSIONS = 'versions.'
const EVERY = 10 * 60e3, KEEP = 10, WEIGHT = 8e6
/** When each project was last given an earlier state, in this page. */
const aged = new Map<string, number>()
export const versionsOf = async (id: string): Promise<Version[]> => { const x = (await db.settings.get(VERSIONS + id))?.value; return Array.isArray(x) ? x : [] }
/**
 * Keeps what a save has just written over: the state at the start of a visit, and then one for every ten minutes of work. Of more than ten, one
 * goes that others stand close to, so that some of them stay old.
 */
async function keepVersion(row: ProjectRow): Promise<void> {
  if (Date.now() - (aged.get(row.id) ?? Number.NEGATIVE_INFINITY) < EVERY) return
  aged.set(row.id, Date.now())
  await db.transaction('rw', db.settings, async () => {
    const all = await versionsOf(row.id)
    if (all.some((v) => v.at === row.updated)) return
    all.push({ at: row.updated, data: row.data })
    while (all.length > KEEP) {
      let least = 1
      for (let i = 1; i < all.length - 3; i++) if (all[i + 1].at - all[i - 1].at < all[least + 1].at - all[least - 1].at) least = i
      all.splice(least, 1)
    }
    // Projects are kilobytes. One of megabytes must not fill the disk ten times over.
    for (let size = JSON.stringify(all).length; size > WEIGHT && all.length > 1;) size -= JSON.stringify(all.shift()).length
    await db.settings.put({ key: VERSIONS + row.id, value: all })
  })
}
const digest = async (x: string) => (crypto.subtle ? [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(x)))].join() : x)
/**
 * Takes in the projects of a backup one after another, each under a name of its own. False when the same one was here before the first of them,
 * whatever it is called. `raw`: as it stands in the file, where reading it may have changed the order.
 */
export async function incoming(): Promise<(p: Project, raw: Stored, updated: number) => Promise<boolean>> {
  const bare = ({ name: _, ...x }: Stored) => digest(JSON.stringify(x)), names: string[] = [], had = new Set<string>()
  for (const id of await db.projects.toCollection().primaryKeys()) {
    const r = await db.projects.get(id)
    if (r?.name) names.push(r.name)
    if (r?.data) had.add(await bare(r.data))
  }
  const own = namer(names)
  return async (p, raw, updated) => {
    if (had.has(await bare(toFile(p))) || had.has(await bare(raw))) return false
    const name = own(p.name)
    await db.projects.put({ id: crypto.randomUUID(), name, updated: updated || stamp(), data: { ...toFile(p), name } })
    return true
  }
}
/** Stores a second copy of a project under a name of its own. */
export async function duplicateProject(id: string): Promise<string | null> {
  const row = await db.projects.get(id)
  if (!row) return null
  const name = copyName(row.name, (await db.projects.toArray()).map((r) => r.name))
  await db.projects.put({ id: crypto.randomUUID(), name, updated: stamp(), data: { ...row.data, name } })
  return name
}
/** "Song copy", then "Song copy 2" and so on. A copy of a copy counts on instead of growing a tail. */
export function copyName(name: string, taken: readonly string[]): string {
  const base = name.replace(/ copy( \d+)?$/, '').slice(0, 68) || 'Untitled'
  for (let n = 1; ; n++) { const x = `${base} copy${n > 1 ? ` ${n}` : ''}`; if (!taken.includes(x)) return x }
}
/** "Late stage", then "Late stage 2": the library finds a sound by its name, so no two have the same. */
export const freshName = (name: string, taken: readonly string[]): string => namer(taken)(name)
/** Gives out names one after another, each of them once. It remembers how far it has counted, so that thousands of the same name take no time. */
export function namer(taken: Iterable<string>): (name: string) => string {
  const all = new Set(taken), next = new Map<string, number>()
  return (name) => {
    let x = name
    if (all.has(x)) {
      const base = name.replace(/ \d+$/, '').slice(0, 36)
      let n = next.get(base) ?? 2
      while (all.has(`${base} ${n}`)) n++
      next.set(base, n + 1)
      x = `${base} ${n}`
    }
    all.add(x)
    return x
  }
}
/**
 * Adds sounds to the ones on this device. Left out is one that was here before: the same under the very name, whatever words it was given since, or
 * the same with its words under the number it got when it came in earlier. Another of the same name gets a number.
 */
export async function addSounds(sounds: readonly Patch[], taken: readonly string[] = [], signal?: AbortSignal): Promise<number> {
  return db.transaction('rw', db.patches, async () => {
    const sound = (p: Patch) => JSON.stringify([p.quick, p.macros, Object.entries(p.params).sort(), p.cables.map((c) => [c.from, c.to, c.amount]), ...(p.sampling ? [p.sampling.pick, p.sampling.zones.map((z) => Object.entries(z).sort())] : p.sampleKey ? [p.sampleKey] : [])])
    const under = (p: Patch, name: string) => `=${name}\n${sound(p)}`, numbered = (p: Patch, name: string) => `~${name.replace(/ \d+$/, '').slice(0, 36)}\n${JSON.stringify([p.category, p.tags])}${sound(p)}`
    const have = new Set<string>(), names = [...taken]
    // Read as a file is, so that the two can be compared. A damaged one is like nothing that comes in.
    await db.patches.each((r) => { names.push(r.name); try { const p = parsePatch(JSON.parse(patchJson(r.data))), x = { ...r.data, ...p }; have.add(under(x, r.name)).add(numbered(x, r.name)) } catch { /* Damaged. */ } })
    const own = namer(names)
    let n = 0
    for (const s of sounds) {
      signal?.throwIfAborted()
      if (have.has(under(s, s.name)) || have.has(numbered(s, s.name))) continue
      const name = own(s.name.slice(0, 40) || 'Untitled')
      await db.patches.put({ id: crypto.randomUUID(), name, updated: stamp(), data: { ...s, name } })
      n++
    }
    return n
  })
}
/** Whether another tab of this app is open. Where browsers do not say, there may be one. */
async function company(): Promise<boolean> {
  const held = (await globalThis.navigator?.locks?.query().catch(() => null))?.held
  return !held || held.filter((l) => l.name === HOME).length > 1
}
/**
 * Deletes a project and any imported audio that no other project and no saved sound uses. `open` is the one on screen, which may not be saved yet.
 * Another tab may have the deleted project open and save it again, so the audio then stays.
 */
export async function deleteProject(id: string, open: Project): Promise<ProjectRow | null> {
  const shared = await company()
  let row: ProjectRow | undefined, samples: SampleRow[] = []
  const versions = await versionsOf(id)
  await db.transaction('rw', db.projects, db.samples, db.patches, db.settings, async () => {
    row = await db.projects.get(id)
    const mine = new Set(keys(row?.data))
    await db.projects.delete(id)
    await db.settings.delete(VERSIONS + id)
    if (!mine.size || shared) return
    await db.projects.each((r) => { for (const k of keys(r.data)) mine.delete(k) })
    await db.patches.each((r) => { if (r.data?.sampleKey) mine.delete(r.data.sampleKey) })
    await db.settings.where('key').startsWith(VERSIONS).each((r) => { for (const v of (r.value as Version[]) ?? []) for (const k of keys(v.data)) mine.delete(k) })
    for (const k of keys(open)) mine.delete(k)
    samples = (await db.samples.bulkGet([...mine])).filter((x) => !!x)
    await db.samples.bulkDelete([...mine])
  })
  for (const x of samples) removed.set(x.key, x)
  if (row) { deleted.set(row.id, row); if (versions.length) earlier.set(row.id, versions) }
  return row ?? null
}
/** The imported audio a project uses. What is stored may be damaged. */
const keys = (p?: Pick<Project, 'parts'>) => (p?.parts ?? []).flatMap((x) => [x.sampleKey, ...(x.snaps ?? []).map((s) => s.sampleKey)].flatMap((k) => k ?? []))
/** Projects deleted since the page was opened. They can still be brought back, so what they use is not free. */
export const deleted = new Map<string, ProjectRow>()
/** Their earlier states. */
const earlier = new Map<string, Version[]>()
/** Audio deleted since the page was opened. It is kept for all deleted projects together: two of them may share a sound, and only the second one to go takes it along. */
const removed = new Map<string, SampleRow>()
/** Puts a deleted project back, with its audio. When another tab has saved it again meanwhile, the newer one stays and the old one comes back as a project of its own. Returns its name. */
export const bringBack = (row: ProjectRow): Promise<string> => db.transaction('rw', db.projects, db.samples, db.settings, async () => {
  await db.samples.bulkPut(keys(row.data).flatMap((k) => removed.get(k) ?? []))
  if (!(await db.projects.get(row.id))) {
    await db.projects.put(row)
    if (earlier.has(row.id)) await db.settings.put({ key: VERSIONS + row.id, value: earlier.get(row.id) })
    return row.name
  }
  const name = freshName(row.name, (await db.projects.toArray()).map((r) => r.name))
  await db.projects.put({ ...row, id: crypto.randomUUID(), name, data: { ...row.data, name } })
  return name
}).then((name) => { deleted.delete(row.id); return name })
/** A name no project on this device has yet: "Untitled", then "Untitled 2". */
export const freeName = async (name: string) => freshName(name, (await db.projects.toArray()).map((r) => r.name))
/** Tells other tabs, for as long as this one is open, that it is. Audio nobody uses stays where it is: only the player deletes anything. */
export function present(): void {
  void globalThis.navigator?.locks?.request(HOME, { mode: 'shared' }, () => new Promise(() => {})).catch(() => {})
}
/**
 * A page that is being closed or reloaded is stopped before the database has answered. Work not stored yet is therefore written down in
 * one step, and put in its place when SYNTH-01 opens again. Every tab has its own note.
 */
const NOTE = `${HOME}.unsaved.`
let note = ''
/** False when the browser refuses, for instance because the project is too large. */
export function keepUnsaved(id: string | null, data: Project): boolean {
  const key = note || `${NOTE}${crypto.randomUUID()}`
  try {
    localStorage.setItem(key, JSON.stringify({ id, base: id ? seen.get(id) : undefined, data: toFile(data) }))
    note = key
    return true
  } catch { return false }
}
export function dropUnsaved() {
  if (!note) return
  try { localStorage.removeItem(note) } catch {}
  note = ''
}
/** Stores what was written down. A project that changed since then is left alone, and the unsaved one kept beside it. */
export async function restoreUnsaved(): Promise<void> {
  let keys: string[] = []
  try { keys = Object.keys(localStorage).filter((k) => k.startsWith(NOTE)) } catch {}
  for (const key of keys) {
    const text = localStorage.getItem(key)
    if (!text) continue
    try {
      const { id, base, data } = JSON.parse(text), project = parseProject(data)
      await db.transaction('rw', db.projects, db.settings, async () => {
        const row = typeof id === 'string' ? await db.projects.get(id) : undefined
        // The save under way was in time after all.
        if (row && JSON.stringify(row.data) === JSON.stringify(data)) return
        const other = !!row && row.updated !== base, use = row && !other ? row.id : crypto.randomUUID()
        const next = other ? { ...project, name: `${project.name} (unsaved)`.slice(0, 80) } : project
        await db.projects.put({ id: use, name: next.name, updated: stamp(), data: toFile(next) })
        await db.settings.put({ key: 'last', value: use })
      })
    } catch (e) {
      // Out of space or blocked: the note stays for the next start. One that cannot be read never will be.
      if (!(e instanceof SyntaxError || e instanceof ProjectError)) continue
    }
    localStorage.removeItem(key)
  }
}
export async function openStored(id: string): Promise<Project | null> {
  const row = await db.projects.get(id)
  if (!row) return null
  seen.set(id, row.updated)
  const project = parseProject(row.data)
  stored.set(id, project)
  return project
}
export async function lastProject(): Promise<{ id: string; project: Project } | null> {
  const id = (await db.settings.get('last'))?.value
  if (typeof id !== 'string') return null
  const project = await openStored(id)
  return project ? { id, project } : null
}
/** The project on the screen is new and not kept yet, so the one before it must not come back in its place. */
export const forgetLast = () => db.settings.delete('last')
export async function getSetting<T>(key: string): Promise<T | undefined> {
  return (await db.settings.get(key))?.value as T | undefined
}
export const putSetting = (key: string, value: unknown) => db.settings.put({ key, value })

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
/** Content-addressed, so loading the same file twice stores it once. */
export async function storeSample(name: string, s: SampleData): Promise<string> {
  const data = s.data.slice().buffer
  const key = crypto.subtle ? hex(await crypto.subtle.digest('SHA-256', data)) : crypto.randomUUID()
  await db.samples.put({ key, name, rate: s.rate, root: s.root, data })
  return key
}
export async function loadSample(key: string): Promise<SampleData | null> {
  const r = await db.samples.get(key)
  return r ? { data: new Float32Array(r.data), rate: r.rate, root: r.root } : null
}
