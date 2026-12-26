import Dexie, { type Table } from 'dexie'
import type { SampleData } from '../dsp/voice.ts'
import { type Patch, type Project, ProjectError, type Stored, parseProject, toFile } from '../project/schema.ts'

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
  return db.transaction('rw', db.projects, db.settings, async () => {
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
    seen.set(use, updated)
    stored.set(use, data)
    return { id: use, name: next.name, forked }
  })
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
export function freshName(name: string, taken: readonly string[]): string {
  if (!taken.includes(name)) return name
  const base = name.replace(/ \d+$/, '').slice(0, 36)
  for (let n = 2; ; n++) if (!taken.includes(`${base} ${n}`)) return `${base} ${n}`
}
/** Adds sounds to the ones on this device. One that is there already, by name and content, is left out; another of the same name gets a number. */
export async function addSounds(sounds: readonly Patch[], taken: readonly string[] = []): Promise<number> {
  return db.transaction('rw', db.patches, async () => {
    const rows = await db.patches.toArray(), names = [...taken, ...rows.map((r) => r.name)], print = (p: Patch) => JSON.stringify([Object.entries(p.params).sort(), p.cables.map((c) => [c.from, c.to, c.amount]), ...(p.sampling ? [p.sampling.pick, p.sampling.zones.map((z) => Object.entries(z).sort())] : p.sampleKey ? [p.sampleKey] : [])])
    const own = (p: Patch, name: string) => `${name.replace(/ \d+$/, '').slice(0, 36)}${print(p)}`
    // Also under the number it was given when it came in before.
    const have = new Set(rows.map((r) => own(r.data, r.name)))
    let n = 0
    for (const s of sounds) {
      if (have.has(own(s, s.name))) continue
      const name = freshName(s.name.slice(0, 40) || 'Untitled', names)
      names.push(name)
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
 * Another tab may have the deleted project open and save it again, so the audio then stays until tidySamples finds this tab alone.
 */
export async function deleteProject(id: string, open: Project): Promise<ProjectRow | null> {
  const shared = await company()
  let row: ProjectRow | undefined, samples: SampleRow[] = []
  await db.transaction('rw', db.projects, db.samples, db.patches, async () => {
    row = await db.projects.get(id)
    const mine = new Set(keys(row?.data))
    await db.projects.delete(id)
    if (!mine.size || shared) return
    await db.projects.each((r) => { for (const k of keys(r.data)) mine.delete(k) })
    await db.patches.each((r) => { if (r.data?.sampleKey) mine.delete(r.data.sampleKey) })
    for (const k of keys(open)) mine.delete(k)
    samples = (await db.samples.bulkGet([...mine])).filter((x) => !!x)
    await db.samples.bulkDelete([...mine])
  })
  for (const x of samples) removed.set(x.key, x)
  return row ?? null
}
/** The imported audio a project uses. What is stored may be damaged. */
const keys = (p?: Pick<Project, 'parts'>) => (p?.parts ?? []).flatMap((x) => [x.sampleKey, ...(x.snaps ?? []).map((s) => s.sampleKey)].flatMap((k) => k ?? []))
/** Audio deleted since the page was opened. It is kept for all deleted projects together: two of them may share a sound, and only the second one to go takes it along. */
const removed = new Map<string, SampleRow>()
/** Puts a deleted project back, with its audio. When another tab has saved it again meanwhile, the newer one stays and the old one comes back as a project of its own. Returns its name. */
export const bringBack = (row: ProjectRow): Promise<string> => db.transaction('rw', db.projects, db.samples, async () => {
  await db.samples.bulkPut(keys(row.data).flatMap((k) => removed.get(k) ?? []))
  if (!(await db.projects.get(row.id))) { await db.projects.put(row); return row.name }
  const name = freshName(row.name, (await db.projects.toArray()).map((r) => r.name))
  await db.projects.put({ ...row, id: crypto.randomUUID(), name, data: { ...row.data, name } })
  return name
})
/** A name no project on this device has yet: "Untitled", then "Untitled 2". */
export const freeName = async (name: string) => freshName(name, (await db.projects.toArray()).map((r) => r.name))
/**
 * Deletes imported audio that no stored project or sound uses, for instance after it was replaced. Runs at start-up, and only when
 * no other tab is open, because another tab may still bring a sound back with Undo.
 */
export async function tidySamples(): Promise<void> {
  const locks = globalThis.navigator?.locks
  if (!locks) return
  await locks.request(HOME, { ifAvailable: true }, async (alone) => {
    if (alone) await db.transaction('rw', db.projects, db.samples, db.patches, async () => {
      const used = new Set<string>()
      await db.projects.each((r) => { for (const x of r.data?.parts ?? []) for (const k of [x.sampleKey, ...(x.snaps ?? []).map((s) => s.sampleKey)]) if (k) used.add(k) })
      await db.patches.each((r) => { if (r.data?.sampleKey) used.add(r.data.sampleKey) })
      const spare = (await db.samples.toCollection().primaryKeys()).filter((k) => !used.has(k))
      if (spare.length) await db.samples.bulkDelete(spare)
    })
  }).catch(() => {})
  // Held for as long as this tab is open.
  void locks.request(HOME, { mode: 'shared' }, () => new Promise(() => {})).catch(() => {})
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
