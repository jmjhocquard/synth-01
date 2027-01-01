/**
 * Everything on this device in one file, and its way back. A ZIP with `backup.json`, which lists what is in it, a project file for each project,
 * which also opens by itself, and the recordings as in any project file. Bringing it back only ever adds: nothing that is here is replaced.
 */
import type { Watch } from '../files/files.ts'
import { cleanMarks } from '../files/marks.ts'
import { FileProblem } from '../files/problem.ts'
import { Packer, unzip } from '../files/zip.ts'
import { MAX_FILE, type Patch, type Project, ProjectError, parseProject } from '../project/schema.ts'
import { type Trouble, absent, bringRecordings, fillRecording, readSound, safe, whole } from './bundle.ts'
import { addSounds, db, incoming } from './db.ts'
import { type Recording, recordings } from './recordings.ts'

const FORMAT = 'synth-01-backup'
/** What a sound takes once it is stored, about, in bytes. */
const SOUND = 4000
interface About { format: string; version: number; made: string; projects: { file: string; updated: number }[]; sounds: unknown[]; recordings: Partial<Recording>[] }
export interface Backup { data: Blob; name: string; missing: string[]; /** Projects and sounds that could not be read here. */ damaged: string[]; projects: number; sounds: number; recordings: number }

export async function backupFile({ progress, signal }: Watch = {}): Promise<Backup> {
  const out = new Packer(), missing: string[] = [], damaged: string[] = [], text = (x: unknown) => new TextEncoder().encode(JSON.stringify(x)), made = new Date()
  const ids = await db.projects.orderBy('updated').primaryKeys(), sounds = await db.patches.toArray(), list = await recordings.list.toArray(), old = await db.samples.toCollection().primaryKeys()
  const about: About = { format: FORMAT, version: 1, made: made.toISOString(), projects: [], sounds: sounds.flatMap((r) => { try { return [whole(r.data)] } catch { damaged.push(r.name || 'A sound'); return [] } }), recordings: list.map(({ key, name, added, tags, star, marks }) => ({ key, name, added, tags, star, ...(marks ? { marks } : {}) })) }
  let done = 0
  const all = ids.length + list.length + old.length, step = () => { signal?.throwIfAborted(); progress?.(++done / all) }
  // One after another, so that a large library never stands in memory as a whole.
  for (const [i, id] of ids.entries()) {
    const r = await db.projects.get(id)
    if (r && !r.data) damaged.push(r.name || 'A project')
    else if (r) { const file = `projects/${String(i + 1).padStart(4, '0')} ${safe(r.name || 'Untitled')}.synth01.json`; out.add({ name: file, bytes: text(r.data) }); about.projects.push({ file, updated: r.updated }) }
    step()
  }
  for (const r of list) { if (!(await fillRecording(out, { key: r.key, name: r.name, old: false }))) missing.push(r.name); step() }
  for (const key of old) { await fillRecording(out, { key, name: (await db.samples.get(key))?.name ?? 'Sample', old: true }); step() }
  out.add({ name: 'backup.json', bytes: text(about) })
  return { data: out.blob(), name: `synth-01-backup-${made.toISOString().slice(0, 10)}.zip`, missing, damaged, projects: about.projects.length, sounds: about.sounds.length, recordings: list.length }
}

export interface Restored { projects: number; sounds: number; recordings: number; /** Projects and sounds that were here already. */ here: number; /** What could not be read. */ bad: number; trouble: Trouble[] }
/** Brings a backup back. Null when the file is something else. */
export async function restoreBackup(file: Blob, presets: readonly string[], watch: Watch = {}): Promise<Restored | null> {
  const list = await unzip(file, MAX_FILE), main = list.find((e) => /^(?:[^/]+\/)?backup\.json$/.test(e.name) && !e.name.startsWith('__MACOSX/'))
  if (!main) return null
  let raw: Partial<About>
  try { raw = JSON.parse(new TextDecoder().decode(await main.bytes())) } catch (e) { throw e instanceof FileProblem ? e : new ProjectError('This backup is damaged.') }
  if (raw?.format !== FORMAT) throw new ProjectError('This backup is damaged.')
  if (typeof raw.version === 'number' && raw.version > 1) throw new ProjectError('This backup was made by a newer version of SYNTH-01. Load the page again to get the latest one.')
  const base = main.name.slice(0, -'backup.json'.length), many = <T>(x: T[] | undefined): T[] => (Array.isArray(x) ? x : [])
  const inside = list.flatMap((e) => { const m = e.name.startsWith(base) && /^(recordings|imported)\/(?:([^/]*)\.)?([0-9a-f]{64})\.wav$/.exec(e.name.slice(base.length)); return m ? [{ key: m[3], name: m[2] || 'Recording', old: m[1] === 'imported' }] : [] })
  // Projects and sounds pack to about a tenth. What swells far beyond that, on opening or once what it leaves out is filled in, was made to fill the disk.
  let stored = 0
  const spend = (size: number) => { stored += size; if (stored > 64e6 && stored > file.size * 50) throw new FileProblem('large', 'There is too much in this file.') }
  const named = new Set(many(raw.projects).map((p) => `${base}${p?.file}`))
  for (const e of list) if (named.has(e.name)) spend(e.size)
  spend(many(raw.sounds).length * SOUND)
  stored = 0
  const need = await absent(inside), trouble = await bringRecordings(file, list, base, need, watch)
  // Names, words and stars of what has just come in. A recording that was here keeps its own.
  const fresh = new Set(need.map((w) => w.key))
  let came = 0
  for (const r of many(raw.recordings)) {
    if (typeof r?.key !== 'string' || !fresh.has(r.key)) continue
    const marks = cleanMarks(r.marks)
    came += await recordings.list.update(r.key, {
      star: r.star === true, tags: many(r.tags).filter((t) => typeof t === 'string').map((t) => t.slice(0, 40)).slice(0, 12), ...(marks ? { marks } : {}),
      ...(typeof r.name === 'string' && r.name.trim() ? { name: r.name.replace(/\p{Cc}/gu, ' ').trim().slice(0, 80) } : {}), ...(typeof r.added === 'number' && r.added > 0 && r.added < 1e14 ? { added: r.added } : {}),
    })
  }
  const out: Restored = { projects: 0, sounds: 0, recordings: came, here: 0, bad: 0, trouble }
  // Each file in it counts once, however often the list names it: a small file must not fill the disk.
  const take = await incoming(), left = new Map(list.map((x) => [x.name, x]))
  for (const p of many(raw.projects)) {
    watch.signal?.throwIfAborted()
    const at = `${base}${p?.file}`, e = left.get(at)
    left.delete(at)
    let project: Project | undefined
    try {
      if (!e) throw new ProjectError('')
      const data = JSON.parse(new TextDecoder().decode(await e.bytes()))
      project = parseProject(data)
      if (await take(project, data, typeof p.updated === 'number' && p.updated > 0 && p.updated < 1e14 ? p.updated : 0)) out.projects++; else out.here++
    } catch (x) {
      // No room is not the same as a damaged project.
      if (!(x instanceof ProjectError || x instanceof SyntaxError || x instanceof FileProblem)) throw new FileProblem('large', `The browser stored ${out.projects} projects and then refused. Free some space and open the backup again: what is here already is not added twice.`)
      out.bad++
    }
    if (project) spend(JSON.stringify(project).length)
  }
  const sounds: Patch[] = many(raw.sounds).flatMap((x) => { watch.signal?.throwIfAborted(); try { return [readSound(x)] } catch { out.bad++; return [] } })
  out.sounds = sounds.length ? await addSounds(sounds, presets, watch.signal) : 0
  out.here += sounds.length - out.sounds
  return out
}
