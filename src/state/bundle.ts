/**
 * Project and sound files that carry their recordings: a ZIP with `project.json`, which also opens by itself, and one WAV for each recording
 * in the form it is kept in. Whoever sends such a file may have changed anything in it, so nothing it says about itself is believed: the hash
 * of every recording is worked out again, and only what the project asks for is taken in.
 */
import { USER_SAMPLE } from '../dsp/samples.ts'
import { asIs, kept, nameOfSound } from '../files/exact.ts'
import { type Watch, unpackFrom } from '../files/files.ts'
import { limits } from '../files/limits.ts'
import { FileProblem } from '../files/problem.ts'
import { type Entry, Packer, unzip } from '../files/zip.ts'
import { MAX_FILE, type Patch, type Project, ProjectError, parsePatch, parseProject, patchJson, written } from '../project/schema.ts'
import { LEAST, type Sampling, type Zone, tidy, wholeZone } from '../sampling/zone.ts'
import { db, storeSample } from './db.ts'
import { fileName } from './engine.ts'
import { type Recording, bytesOf, putRecording, recordings } from './recordings.ts'

/** Whatever can hold recordings: an instrument, a snapshot, a saved sound. */
type Holder = Pick<Patch, 'sampling' | 'sampleKey' | 'sampleName'>
export interface Wanted { key: string; name: string; /** Audio imported before 2.3, which has another kind of key and a place of its own. */ old: boolean }
interface Band { parts: readonly (Holder & { snaps?: readonly Holder[] })[] }
export const holders = (p: Band): Holder[] => p.parts.flatMap((x) => [x, ...(x.snaps ?? [])])
export function wanted(all: readonly Holder[]): Wanted[] {
  const out = new Map<string, Wanted>()
  for (const h of all) {
    for (const z of h.sampling?.zones ?? []) if (!out.has(z.key)) out.set(z.key, { key: z.key, name: z.name || 'Recording', old: false })
    if (h.sampleKey && !out.has(h.sampleKey)) out.set(h.sampleKey, { key: h.sampleKey, name: h.sampleName || 'Imported audio', old: true })
  }
  return [...out.values()]
}
/** Those that are not on this device. */
export async function absent(all: readonly Wanted[]): Promise<Wanted[]> {
  if (!all.length) return []
  const keys = all.map((w) => w.key), here = new Set<string>()
  // What cannot be looked up cannot be played either.
  for (const t of [() => recordings.sound.where('key').anyOf(keys).primaryKeys(), () => db.samples.where('key').anyOf(keys).primaryKeys()]) for (const k of await t().catch(() => [])) here.add(k)
  return all.filter((w) => !here.has(w.key))
}
/** The recordings of a project, or of any list of sounds, that are not on this device. */
export const lacking = (p: Band) => absent(wanted(holders(p)))

// ---- writing ----------------------------------------------------------------------

export interface Packed { data: Blob; name: string; /** Recordings that are not on this device and so not in the file. */ missing: string[] }
const JSON_TYPE = 'application/json'
/** A name that every system can give a file. */
export const safe = (s: string) => s.replace(/[\p{Cc}\\/:*?"<>|]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Recording'
/** Puts one recording into a file. False when it is not on this device. */
export async function fillRecording(out: Packer, w: Wanted): Promise<boolean> {
  const own = await bytesOf(w.key).catch(() => null), old = own || !w.old ? null : await db.samples.get(w.key).catch(() => null)
  if (own) out.add({ name: `recordings/${safe((await recordings.list.get(w.key))?.name ?? w.name)}.${w.key}.wav`, bytes: own })
  else if (old) out.add({ name: `imported/${safe(w.name)}.${w.key}.wav`, bytes: asIs(new Float32Array(old.data), old.rate) })
  return !!(own || old)
}
async function fill(first: string, text: string, all: readonly Wanted[], name: string, { progress, signal }: Watch = {}): Promise<Packed> {
  const out = new Packer(), missing: string[] = []
  out.add({ name: first, bytes: new TextEncoder().encode(text) })
  for (const [i, w] of all.entries()) {
    signal?.throwIfAborted()
    if (!(await fillRecording(out, w))) missing.push(w.name)
    progress?.((i + 1) / all.length)
  }
  return { data: out.blob(), name, missing }
}
/** A project as one file: plain JSON where it has no recordings of its own, else a ZIP with them. */
export async function projectFile(p: Project, watch?: Watch): Promise<Packed> {
  const all = wanted(holders(p)), base = `${fileName(p.name)}.synth01`
  return all.length ? fill('project.json', written(p), all, `${base}.zip`, watch) : { data: new Blob([written(p)], { type: JSON_TYPE }), name: `${base}.json`, missing: [] }
}
/** What a sound file says of the recordings a sound plays. One that plays a built-in sample leaves out those that rest. */
const own = (x: Patch): Holder => (x.params['sampler.sample'] !== USER_SAMPLE ? {} : { ...(x.sampling ? { sampling: x.sampling } : {}), ...(x.sampleKey ? { sampleKey: x.sampleKey, sampleName: x.sampleName ?? null } : {}) })
export const whole = (x: Patch) => ({ ...JSON.parse(patchJson(x)), ...own(x) })
export async function soundFile(x: Patch, watch?: Watch): Promise<Packed> {
  const all = wanted([own(x)]), base = `${fileName(x.name)}.patch`
  return all.length ? fill('sound.json', JSON.stringify(whole(x), null, 1), all, `${base}.zip`, watch) : { data: new Blob([patchJson(x)], { type: JSON_TYPE }), name: `${base}.json`, missing: [] }
}
/** Several sounds in one file. */
export async function soundsFile(list: readonly Patch[], watch?: Watch): Promise<Packed> {
  const all = wanted(list.map(own)), text = JSON.stringify({ format: 'synth-01-sounds', version: 2, sounds: list.map(whole) }, null, 1), base = 'synth-01-sounds'
  return all.length ? fill('sounds.json', text, all, `${base}.zip`, watch) : { data: new Blob([text], { type: JSON_TYPE }), name: `${base}.json`, missing: [] }
}

// ---- reading ----------------------------------------------------------------------

/** A recording that did not come in, and why. */
export interface Trouble { name: string; why: string }
export type Opened = { trouble: Trouble[] } & ({ kind: 'project'; project: Project } | { kind: 'sound'; sound: Patch } | { kind: 'sounds'; sounds: Patch[]; bad: number })
/** A project with every zone and snapshot full asks for fewer. */
export const MOST = 12000
/** Recordings unpacked by one worker, in bytes. The next lot waits until these are stored. */
const LOT = 48 * 1024 * 1024
const MB = (n: number) => `${Math.max(1, Math.round(n / 1024 / 1024))} MB`

/** A sound with the recordings it speaks of, which the format of sounds leaves out. */
export function readSound(raw: unknown): Patch {
  const p = parsePatch(raw), { sampleKey: key, sampleName: name } = raw as Record<string, unknown>
  return { ...p, ...(typeof key === 'string' && /^[0-9a-f]{64}$/.test(key) ? { sampleKey: key, sampleName: typeof name === 'string' ? name.slice(0, 200) : null } : {}) }
}
function readSounds(raw: unknown): { sounds: Patch[]; bad: number } {
  const list = (raw as { sounds?: unknown })?.sounds
  if (!Array.isArray(list) || !list.length || list.length > 2000) throw new ProjectError('This is not a SYNTH-01 file of sounds.')
  const sounds = list.flatMap((x) => { try { return [readSound(x)] } catch { return [] } })
  if (!sounds.length) throw new ProjectError('None of the sounds in this file could be read.')
  return { sounds, bad: list.length - sounds.length }
}
/** What a JSON file of any of the three kinds holds. */
export function readJson(raw: unknown): { kind: 'project'; project: Project } | { kind: 'sound'; sound: Patch } | { kind: 'sounds'; sounds: Patch[]; bad: number } {
  const format = (raw as { format?: unknown } | null)?.format
  if (format === 'synth-01-patch') return { kind: 'sound', sound: readSound(raw) }
  if (format === 'synth-01-sounds') return { kind: 'sounds', ...readSounds(raw) }
  return { kind: 'project', project: parseProject(raw) }
}
const heldBy = (x: ReturnType<typeof readJson>): Holder[] => (x.kind === 'project' ? holders(x.project) : x.kind === 'sound' ? [x.sound] : x.sounds)
/** Free space for this site, as far as the browser tells. */
export async function room(): Promise<number> {
  const e = await globalThis.navigator?.storage?.estimate?.().catch(() => null)
  return e?.quota ? Math.max(0, e.quota - (e.usage ?? 0)) : Number.POSITIVE_INFINITY
}
/** Opens a ZIP and puts its recordings where they belong, before anyone plays them. A recording that is damaged or not there is named, and the rest opens. */
export async function openBundle(file: Blob, watch: Watch = {}): Promise<Opened> {
  const list = await unzip(file, MAX_FILE)
  if (list.length > MOST) throw new FileProblem('large', 'There is too much in this file.')
  // Someone may have unpacked it and packed it again, with a folder around everything.
  const isMain = /^(?:[^/]+\/)?(project|sounds?)\.json$/, mains = list.filter((e) => isMain.test(e.name) && !e.name.startsWith('__MACOSX/')), [main] = mains
  if (!main) throw new ProjectError('There is no SYNTH-01 project in this ZIP file.')
  if (mains.length > 1) throw new ProjectError('This project file is damaged. It holds more than one project.')
  let raw: unknown
  try { raw = JSON.parse(new TextDecoder().decode(await main.bytes())) } catch (e) { throw e instanceof FileProblem ? e : new ProjectError('This project file is damaged.') }
  const read = readJson(raw), base = main.name.slice(0, main.name.lastIndexOf('/') + 1)
  return { ...read, trouble: await bringRecordings(file, list, base, await absent(wanted(heldBy(read))), watch) }
}
export async function bringRecordings(file: Blob, list: readonly Entry[], base: string, need: readonly Wanted[], { progress, signal }: Watch): Promise<Trouble[]> {
  const trouble: Trouble[] = [], most = limits().memory + 1024, there = new Map<string, { entry: Entry; name: string; old: boolean }>()
  for (const entry of list) {
    const m = entry.name.startsWith(base) && /^(recordings|imported)\/(?:([^/]*)\.)?([0-9a-f]{64})\.wav$/.exec(entry.name.slice(base.length))
    // Of two with one name the first counts, as it does when it is unpacked.
    if (m && !there.has(m[3])) there.set(m[3], { entry, name: m[2] ?? '', old: m[1] === 'imported' })
  }
  const go = need.flatMap((w) => {
    const x = there.get(w.key)
    if (x && x.entry.size <= most) return [{ ...w, ...x, called: x.name || w.name }]
    trouble.push({ name: w.name, why: x ? 'is too large for this device' : 'is not in the file' })
    return []
  })
  const total = go.reduce((n, x) => n + x.entry.size, 0), free = go.length ? await room() : 0
  if (go.length && total > free) throw new FileProblem('large', `The recordings in this file need ${MB(total)}, and this browser has room for ${MB(free)}. Free some space, then open it again.`)
  for (let i = 0; i < go.length;) {
    signal?.throwIfAborted()
    const lot = [go[i++]]
    for (let size = lot[0].entry.size; i < go.length && size + go[i].entry.size <= LOT; i++) { size += go[i].entry.size; lot.push(go[i]) }
    const before = i - lot.length, all = await unpackFrom(file, lot.map((x) => x.entry.name), most, { signal, progress: (f) => progress?.((before + f * lot.length) / go.length) })
    for (const [k, x] of lot.entries()) {
      const { kept: k2 } = all[k]
      try {
        if (!k2 || !(x.old ? await putOld(k2.bytes, x) : k2.key === x.key && (await putRecording(k2, x.called)))) trouble.push({ name: x.name || x.called, why: 'is damaged' })
      } catch (e) { trouble.push({ name: x.name || x.called, why: `could not be stored. ${e instanceof FileProblem ? e.message : 'The browser refused it.'}` }) }
    }
  }
  return trouble
}
/** Audio from before 2.3 goes back to its own place, where 2.2 finds it too. False when it is not what it says it is. */
async function putOld(bytes: Uint8Array<ArrayBuffer>, x: Wanted): Promise<boolean> {
  const p = await kept(new Blob([bytes]))
  if (!p.float || p.channels !== 1) return false
  const data = bytes.slice(44)
  return (await nameOfSound(data)) === x.key && !!(await storeSample(x.name.slice(0, 200), { data: new Float32Array(data.buffer), rate: p.rate, root: 0 }))
}
/** "Rain is not in the file. Door and Tin are damaged." */
export function tell(all: readonly Trouble[]): string {
  const by = new Map<string, string[]>()
  for (const t of all) by.set(t.why, [...(by.get(t.why) ?? []), t.name])
  return [...by].map(([why, names]) => { const s = listed(names); return `${s} ${names.length > 1 ? why.replace(/^is /, 'are ') : why}`.replace(/[^.]$/, '$&.') }).join(' ')
}
/** Names in a sentence, never more than a few of them. */
export function listed(names: readonly string[], most = 3): string {
  const few = names.length > most + 1 ? [...names.slice(0, most), `${names.length - most} others`] : [...names]
  return few.length < 2 ? (few[0] ?? '') : `${few.slice(0, -1).join(', ')} and ${few.at(-1)}`
}

// ---- finding what is missing --------------------------------------------------------

/** The key audio had before 2.3: the hash of its numbers in one channel. */
export const oldKey = (mono: Float32Array) => nameOfSound(new Uint8Array(mono.slice().buffer))
/** A project that plays another recording in place of one it lacks. Zones keep their keys and settings, and stay inside the new sound. */
export function replaced<T extends Pick<Project, 'parts'>>(p: T, from: string, to: Pick<Recording, 'key' | 'name' | 'frames'>): T {
  const zone = (z: Zone): Zone => {
    if (z.key !== from) return z
    const fits = z.from < to.frames - LEAST
    return tidy({ ...z, key: to.key, from: fits ? z.from : 0, to: fits ? Math.min(z.to, to.frames) : to.frames })
  }
  const swap = <H extends Holder>(h: H): H => {
    const sampling: Sampling | undefined = h.sampling?.zones.some((z) => z.key === from) ? { ...h.sampling, zones: h.sampling.zones.map(zone) } : h.sampling
    if (h.sampleKey !== from) return sampling === h.sampling ? h : { ...h, sampling }
    return { ...h, sampleKey: null, sampleName: null, sampling: sampling ?? { pick: 'turn', zones: [wholeZone(to)] } }
  }
  return { ...p, parts: p.parts.map((x) => { const y = swap(x), snaps = x.snaps?.map(swap); return snaps?.some((s, i) => s !== x.snaps![i]) ? { ...y, snaps } : y }) }
}
