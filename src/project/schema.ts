import * as z from 'zod/mini'
import { type Cable, cleanCables } from '../patch/rules.ts'
import type { PartScore, Pattern, Score } from '../dsp/score.ts'
import { type Macro, MACROS, REACH, SNAPS, type Snap, cleanMacros } from '../music/live.ts'
import { MAX_PARTS, METERS, type MeterId, REPEATS, slotOf } from '../dsp/score.ts'
import { type Sampling, samplingShape, tidyAll } from '../sampling/zone.ts'
import { PARAMS, paramById } from '../spec/instrument.ts'
import { sanitize } from '../spec/values.ts'

export const FORMAT = 'synth-01'
/** 3 since 2.3: up to eight instruments, any number of them, up to 32 patterns, and zones of recordings. A project that needs none of that is still written as 2. */
export const VERSION = 3
/** What 2.0 to 2.2 can read: four instruments exactly, and eight patterns each. */
const BEFORE = { version: 2, parts: 4, patterns: 8 } as const
export const MAX_PATTERNS = 32
export const MAX_NOTES = 512
export const QUICK = 4

const num = (lo: number, hi: number) => z.number().check(z.gte(lo), z.lte(hi))
const int = (lo: number, hi: number) => z.int().check(z.gte(lo), z.lte(hi))
const text = (n: number) => z.string().check(z.maxLength(n))

const cable = z.object({ id: text(40), from: text(40), to: text(40), amount: num(-1, 1), color: int(0, 7) })
const note = z.object({
  id: int(0, 2 ** 31 - 1), start: num(0, 64), length: num(0.05, 64), pitch: int(0, 127),
  velocity: num(0, 1), accent: z.boolean(), probability: num(0, 1),
  /** Optional, so files without it still open. Version 1.0 plays such a note once. */
  repeat: z.optional(int(1, REPEATS)),
})
const lane = z.object({ param: text(40), values: z.array(z.nullable(num(0, 1))).check(z.maxLength(64)), smooth: z.boolean() })
const pattern = z.object({
  /** From 2.3. Versions before it ignore the name and play the pattern. */
  name: z.optional(text(40)),
  length: int(1, 64), notes: z.array(note).check(z.maxLength(MAX_NOTES)), lanes: z.array(lane).check(z.maxLength(PARAMS.length)),
})
/** Ids of the controls kept at hand. Optional, so projects from before it still open, and version 1.0 simply ignores it. */
const quick = z.array(text(40)).check(z.maxLength(QUICK))
const macros = z.array(z.object({ name: text(24), value: num(0, 1), to: z.array(z.object({ param: text(40), from: num(0, 1), to: num(0, 1) })).check(z.maxLength(REACH)) })).check(z.length(MACROS))
const snap = z.object({ name: text(40), sound: text(40), params: z.record(z.string(), z.number()), cables: z.array(cable).check(z.maxLength(64)), sampleKey: z.nullable(text(80)), sampleName: z.nullable(text(200)), sampling: z.optional(samplingShape) })
const part = z.object({
  /** From 2.3. */
  slot: z.optional(int(0, MAX_PARTS - 1)), label: z.optional(text(40)),
  name: text(40), params: z.record(z.string(), z.number()), cables: z.array(cable).check(z.maxLength(64)),
  patterns: z.array(pattern).check(z.minLength(1), z.maxLength(MAX_PATTERNS)), active: int(0, MAX_PATTERNS - 1),
  level: num(0, 1), pan: num(-1, 1), mute: z.boolean(), solo: z.boolean(),
  /** Key of an audio file imported before 2.3. */
  sampleKey: z.nullable(text(80)), sampleName: z.nullable(text(200)),
  /** From 2.3. Plays instead of `sampleKey` while the Sample control says User. */
  sampling: z.optional(samplingShape),
  quick: z.optional(quick),
  /** From 2.1. Version 2.0 ignores them. */
  macros: z.optional(macros), xy: z.optional(z.tuple([text(40), text(40)])), snaps: z.optional(z.array(snap).check(z.maxLength(SNAPS))),
})
/** Lowest and highest tuning, a semitone to either side of 440 Hz. */
export const A4 = [415, 466] as const
const project = z.object({
  format: z.literal(FORMAT), version: z.literal(VERSION), name: text(80), notes: text(2000),
  tempo: num(40, 240), swing: num(0.5, 0.75), seed: int(0, 2 ** 31 - 1), volume: num(0, 1),
  metronome: z.boolean(), mode: z.enum(['pattern', 'song']), loopSong: z.boolean(),
  /** Which version wrote it, from 2.1 on. */
  made: z.optional(text(20)),
  /** From 2.4: see `Score.fine`. Earlier versions ignore it. */
  fine: z.optional(z.boolean()),
  /** From 2.4: see `Score.a4`. Earlier versions ignore it and play at 440 Hz. */
  a4: z.optional(num(A4[0], A4[1])),
  key: int(0, 11), scale: text(24), meter: z.optional(z.enum(Object.keys(METERS) as MeterId[])),
  scenes: z.array(z.object({ steps: int(1, 1024), patterns: z.array(int(-1, MAX_PATTERNS - 1)).check(z.minLength(1), z.maxLength(MAX_PARTS)) })).check(z.maxLength(64)),
  parts: z.array(part).check(z.minLength(1), z.maxLength(MAX_PARTS)),
})
const patchFile = z.object({
  format: z.literal(`${FORMAT}-patch`), version: z.int(), name: text(80), params: z.record(z.string(), z.number()), cables: z.array(cable).check(z.maxLength(64)),
  quick: z.optional(quick), macros: z.optional(macros), category: z.optional(text(40)), sampling: z.optional(samplingShape), tags: z.optional(z.array(text(40)).check(z.maxLength(12))),
})
/** Several sounds in one file, for a backup or to give away. */
const soundsFile = z.object({ format: z.literal(`${FORMAT}-sounds`), version: z.int(), sounds: z.array(z.unknown()).check(z.minLength(1), z.maxLength(2000)) })

export interface ProjectPart extends PartScore {
  /** The name of its sound. */
  name: string
  /** What the player calls the instrument, where that is something else. */
  label?: string
  sampleKey: string | null
  sampleName: string | null
  sampling?: Sampling
  quick?: string[]
  macros?: Macro[]
  /** What the pad moves, across and up: a control, or `macro:0` to `macro:3`. */
  xy?: [string, string]
  snaps?: Snap[]
}
export interface Project extends Score {
  format: typeof FORMAT
  version: typeof VERSION
  name: string
  notes: string
  /** Unused since 2.1, where the metronome is a setting of the device. Version 2.0 cannot open a file without it. */
  metronome: boolean
  made?: string
  key: number
  scale: string
  parts: ProjectPart[]
}
export interface Patch {
  name: string
  params: Record<string, number>
  cables: Cable[]
  quick?: string[]
  macros?: Macro[]
  /** Its place in the library, for sounds of one's own. */
  category?: string
  tags?: readonly string[]
  /** The imported audio it plays. Only means something on this device, so files leave it out. */
  sampleKey?: string | null
  sampleName?: string | null
  /** The zones it plays. In a file they come with their recordings, or not at all. */
  sampling?: Sampling
}

export const defaultParams = (): Record<string, number> => Object.fromEntries(PARAMS.map((p) => [p.id, p.def]))
export const cleanParams = (raw: Record<string, number>): Record<string, number> => {
  const out = defaultParams()
  for (const [k, v] of Object.entries(raw)) {
    const p = paramById.get(k)
    if (p) out[k] = sanitize(p, v)
  }
  return out
}
export const emptyPattern = (length = 16) => ({ length, notes: [], lanes: [] })
/** An instrument with the plainest sound there is and one empty pattern. */
export const newPart = (slot: number, name = 'Plain sound'): ProjectPart => ({
  slot, name, params: defaultParams(), cables: [], patterns: [emptyPattern()], active: 0,
  level: 0.8, pan: 0, mute: false, solo: false, sampleKey: null, sampleName: null,
})
export const newProject = (name = 'Untitled'): Project => ({
  format: FORMAT, version: VERSION, name, made: '2.1', fine: true, notes: '', tempo: 112, swing: 0.5, seed: 1, volume: 0.8, metronome: false,
  mode: 'pattern', loopSong: true, key: 0, scale: 'minor', scenes: [], parts: [newPart(0)],
})
/** Gives every instrument a seat of its own, written down, so that it keeps it when the order changes. */
export function seated<T extends Pick<Project, 'parts'>>(p: T): T {
  const all = p.parts.map((_, i) => slotOf(p, i)), ok = new Set(all).size === all.length
  return ok && p.parts.every((x) => x.slot !== undefined) ? p : { ...p, parts: p.parts.map((x, i) => ({ ...x, slot: ok ? all[i] : i })) }
}
/** A project as it is written down. What fits into the format of 2.2 is written in it: fewer than four instruments get empty ones beside them, and `count` says how many are real. */
export type Stored = Omit<Project, 'version'> & { version: number; count?: number }
export function toFile(p: Project): Stored {
  const n = p.parts.length
  // 2.2 would leave zones out without a word and play something else.
  if (n > BEFORE.parts || p.parts.some((x) => x.patterns.length > BEFORE.patterns || x.sampling || x.snaps?.some((s) => s.sampling))) return p
  if (n === BEFORE.parts) return { ...p, version: BEFORE.version }
  const more = Array.from({ length: BEFORE.parts - n }, (_, i) => { const { slot: _slot, ...x } = newPart(0, `Part ${'ABCD'[n + i]}`); return x })
  return { ...p, version: BEFORE.version, count: n, parts: [...p.parts, ...more], scenes: p.scenes.map((s) => ({ ...s, patterns: [...s.patterns, ...more.map(() => -1)] })) }
}
/** The largest project there can be, eight instruments with every pattern and lane full, takes about 60 MB. */
export const MAX_FILE = 64 * 1024 * 1024
/** The text of a project file: with line breaks for people as long as that is not a matter of megabytes. */
export function written(p: Project): string {
  const f = toFile(p), wide = JSON.stringify(f, null, 1)
  return wide.length > 8e6 ? JSON.stringify(f) : wide
}

/** Keeps the ids that exist, once each. Fewer than four means the sound picks its own again. */
export const cleanQuick = (ids?: readonly string[]) => {
  const ok = [...new Set(ids ?? [])].filter((id) => paramById.has(id))
  return ok.length === QUICK ? ok : undefined
}
/** Four controls worth having at hand for a sound that names none: they all do something audible in it. */
export function quickFor(p: Pick<Patch, 'params' | 'quick'>): string[] {
  const named = cleanQuick(p.quick)
  if (named) return named
  const v = p.params, on = (id: string) => v[id] > 0.5
  const want = [
    v['filter.cutoff'] < 16000 || v['filter.env'] ? 'filter.cutoff' : '', on('arp.on') ? 'arp.rate' : '', Math.abs(v['filter.env'] ?? 0) > 0.05 ? 'filter.env' : 'filter.res',
    v['env2.attack'] > 0.05 ? 'env2.attack' : 'env2.release', on('delay.on') ? 'delay.mix' : '', on('reverb.on') ? 'reverb.mix' : '', on('chorus.on') ? 'chorus.mix' : '', on('drive.on') ? 'drive.amount' : '',
    'filter.res', 'filter.drive', 'env2.decay', 'filter.cutoff',
  ]
  return [...new Set(want.filter(Boolean))].slice(0, QUICK)
}

type Json = Record<string, unknown>
/** Version 1 files predate per-cable amounts and stored swing as 0..1. */
const migrations: Record<number, (p: Json) => Json> = {
  1: (p) => ({
    ...p, version: 2, swing: 0.5 + 0.25 * Number(p.swing ?? 0), notes: p.notes ?? '', loopSong: p.loopSong ?? true, metronome: p.metronome ?? false,
    parts: (p.parts as Json[]).map((x) => ({
      sampleKey: null, sampleName: null, ...x, cables: (x.cables as Json[]).map((c) => ({ amount: 1, ...c })),
    })),
  }),
  2: (p) => {
    const parts = p.parts as Json[], n = p.count as number, bare = (x: Json) => (x.patterns as Json[]).every((q) => !(q.notes as unknown[]).length && !(q.lanes as unknown[]).length)
    if (parts.length !== BEFORE.parts || parts.some((x) => (x.patterns as unknown[]).length > BEFORE.patterns)) throw new Error('size')
    const real = Number.isInteger(n) && n > 0 && n < parts.length && parts.slice(n).every(bare) ? n : parts.length
    return { ...p, version: 3, parts: parts.slice(0, real), scenes: (p.scenes as Json[]).map((s) => ({ ...s, patterns: (s.patterns as unknown[]).length === parts.length ? (s.patterns as unknown[]).slice(0, real) : null })) }
  },
}

export class ProjectError extends Error {}

/** Gives notes fresh numbers if two share one, or if the numbers have nearly run out. */
const numbered = (notes: Pattern['notes']) =>
  new Set(notes.map((n) => n.id)).size === notes.length && notes.every((n) => n.id < 2 ** 30) ? notes : notes.map((n, i) => ({ ...n, id: i + 1 }))

/** Notes a hair too short, which rounding could write into a project before 2.0, are lengthened to the least there is. */
function mended(p: Json): Json {
  const list = (x: unknown) => (Array.isArray(x) ? (x as Json[]) : null)
  const short = (n: Json) => n && typeof n === 'object' && typeof n.length === 'number' && n.length > 0 && n.length < 0.05
  const parts = list(p.parts)
  if (!parts?.some((x) => list(x?.patterns)?.some((q) => list(q?.notes)?.some(short)))) return p
  return { ...p, parts: parts.map((x) => ({ ...x, patterns: list(x?.patterns)?.map((q) => ({ ...q, notes: list(q?.notes)?.map((n) => (short(n) ? { ...n, length: 0.05 } : n)) ?? q?.notes })) ?? x?.patterns })) }
}
export function parseProject(raw: unknown): Project {
  let p = raw as Json
  if (!p || typeof p !== 'object' || p.format !== FORMAT) throw new ProjectError('This is not a SYNTH-01 project file.')
  if (typeof p.version === 'number' && p.version > VERSION) throw new ProjectError('This project was made with a newer version of SYNTH-01.')
  for (let i = 0; i < 10 && p.version !== VERSION; i++) {
    const m = migrations[p.version as number]
    if (!m) throw new ProjectError('This project version is not recognised.')
    try {
      p = m(p)
    } catch {
      throw new ProjectError('This project file is damaged.')
    }
  }
  const r = project.safeParse(mended(p))
  if (!r.success) {
    const i = r.error.issues[0]
    throw new ProjectError(`This project file is damaged (${i?.path.join('.') || 'root'}).`)
  }
  const d = seated(r.data as Project)
  if (d.scenes.some((s) => s.patterns.length !== d.parts.length)) throw new ProjectError('This project file is damaged (scenes).')
  // Lanes hold places on a knob's travel. The arpeggiator's order had five positions before 2.1 and has seven now.
  const lane = (l: Pattern['lanes'][number]) => (d.made || l.param !== 'arp.mode' ? l : { ...l, values: l.values.map((v) => (v === null ? null : (Math.round(v * 4)) / 6)) })
  return {
    ...d, made: d.made ?? '2.1',
    parts: d.parts.map((x) => ({
      ...x, params: cleanParams(x.params), quick: cleanQuick(x.quick), ...(x.macros ? { macros: cleanMacros(x.macros) } : {}), ...(x.xy ? { xy: x.xy.every((id) => /^macro:[0-3]$/.test(id) || paramById.has(id)) ? x.xy : undefined } : {}), ...(x.snaps ? { snaps: x.snaps.map((s) => ({ ...s, params: cleanParams(s.params), cables: cleanCables(s.cables), ...(s.sampling ? { sampling: tidyAll(s.sampling) } : {}) })) } : {}), ...(x.sampling ? { sampling: tidyAll(x.sampling) } : {}), cables: cleanCables(x.cables), active: Math.min(x.active, x.patterns.length - 1),
      patterns: x.patterns.map((q) => ({ ...q, notes: numbered(q.notes), lanes: q.lanes.filter((l) => paramById.has(l.param)).map(lane) })),
    })),
  }
}
export function parsePatch(raw: unknown): Patch {
  const r = patchFile.safeParse(raw)
  if (!r.success) throw new ProjectError('This is not a SYNTH-01 patch file.')
  return { name: r.data.name, params: cleanParams(r.data.params), cables: cleanCables(r.data.cables), quick: cleanQuick(r.data.quick), ...(r.data.macros ? { macros: cleanMacros(r.data.macros) } : {}), ...(r.data.category ? { category: r.data.category } : {}), ...(r.data.sampling ? { sampling: tidyAll(r.data.sampling) } : {}), ...(r.data.tags?.length ? { tags: r.data.tags } : {}) }
}
/** The format of single sounds has not changed since 2.0. */
const SOUND = 2
const patchFields = ({ sampleKey: _key, sampleName: _name, sampling: _zones, ...p }: Patch) => ({ format: `${FORMAT}-patch`, version: SOUND, ...p })
export const patchJson = (p: Patch) => JSON.stringify(patchFields(p), null, 1)
export const soundsJson = (all: readonly Patch[]) => JSON.stringify({ format: `${FORMAT}-sounds`, version: SOUND, sounds: all.map(patchFields) }, null, 1)
/** The sounds of a file, and how many of them could not be read. */
export function parseSounds(raw: unknown): { sounds: Patch[]; bad: number } {
  const r = soundsFile.safeParse(raw)
  if (!r.success) throw new ProjectError('This is not a SYNTH-01 file of sounds.')
  const sounds = r.data.sounds.flatMap((x) => { try { return [parsePatch(x)] } catch { return [] } })
  if (!sounds.length) throw new ProjectError('None of the sounds in this file could be read.')
  return { sounds, bad: r.data.sounds.length - sounds.length }
}
