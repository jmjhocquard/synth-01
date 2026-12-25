import * as z from 'zod/mini'
import { type Cable, cleanCables } from '../patch/rules.ts'
import type { PartScore, Pattern, Score } from '../dsp/score.ts'
import { PARTS, REPEATS } from '../dsp/score.ts'
import { PARAMS, paramById } from '../spec/instrument.ts'
import { sanitize } from '../spec/values.ts'

export const FORMAT = 'synth-01'
export const VERSION = 2
export const MAX_PATTERNS = 8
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
  length: int(1, 64), notes: z.array(note).check(z.maxLength(MAX_NOTES)), lanes: z.array(lane).check(z.maxLength(PARAMS.length)),
})
/** Ids of the controls kept at hand. Optional, so projects from before it still open, and version 1.0 simply ignores it. */
const quick = z.array(text(40)).check(z.maxLength(QUICK))
const part = z.object({
  name: text(40), params: z.record(z.string(), z.number()), cables: z.array(cable).check(z.maxLength(64)),
  patterns: z.array(pattern).check(z.minLength(1), z.maxLength(MAX_PATTERNS)), active: int(0, MAX_PATTERNS - 1),
  level: num(0, 1), pan: num(-1, 1), mute: z.boolean(), solo: z.boolean(),
  /** Key of a stored user sample. */
  sampleKey: z.nullable(text(80)), sampleName: z.nullable(text(200)),
  quick: z.optional(quick),
})
const project = z.object({
  format: z.literal(FORMAT), version: z.literal(VERSION), name: text(80), notes: text(2000),
  tempo: num(40, 240), swing: num(0.5, 0.75), seed: int(0, 2 ** 31 - 1), volume: num(0, 1),
  metronome: z.boolean(), mode: z.enum(['pattern', 'song']), loopSong: z.boolean(),
  key: int(0, 11), scale: text(24),
  scenes: z.array(z.object({ steps: int(1, 1024), patterns: z.array(int(-1, MAX_PATTERNS - 1)).check(z.length(PARTS)) })).check(z.maxLength(64)),
  parts: z.array(part).check(z.length(PARTS)),
})
const patchFile = z.object({
  format: z.literal(`${FORMAT}-patch`), version: z.int(), name: text(80), params: z.record(z.string(), z.number()), cables: z.array(cable).check(z.maxLength(64)),
  quick: z.optional(quick),
})

export interface ProjectPart extends PartScore {
  name: string
  sampleKey: string | null
  sampleName: string | null
  quick?: string[]
}
export interface Project extends Score {
  format: typeof FORMAT
  version: typeof VERSION
  name: string
  notes: string
  key: number
  scale: string
  parts: ProjectPart[]
}
export interface Patch {
  name: string
  params: Record<string, number>
  cables: Cable[]
  quick?: string[]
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
const newPart = (i: number): ProjectPart => ({
  name: `Part ${'ABCD'[i]}`, params: defaultParams(), cables: [], patterns: [emptyPattern()], active: 0,
  level: 0.8, pan: 0, mute: false, solo: false, sampleKey: null, sampleName: null,
})
export const newProject = (name = 'Untitled'): Project => ({
  format: FORMAT, version: VERSION, name, notes: '', tempo: 112, swing: 0.5, seed: 1, volume: 0.8, metronome: false,
  mode: 'pattern', loopSong: true, key: 0, scale: 'minor', scenes: [], parts: Array.from({ length: PARTS }, (_, i) => newPart(i)),
})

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
  const d = r.data as Project
  return {
    ...d,
    parts: d.parts.map((x) => ({
      ...x, params: cleanParams(x.params), quick: cleanQuick(x.quick), cables: cleanCables(x.cables), active: Math.min(x.active, x.patterns.length - 1),
      patterns: x.patterns.map((q) => ({ ...q, notes: numbered(q.notes), lanes: q.lanes.filter((l) => paramById.has(l.param)) })),
    })),
  }
}
export function parsePatch(raw: unknown): Patch {
  const r = patchFile.safeParse(raw)
  if (!r.success) throw new ProjectError('This is not a SYNTH-01 patch file.')
  return { name: r.data.name, params: cleanParams(r.data.params), cables: cleanCables(r.data.cables), quick: cleanQuick(r.data.quick) }
}
export const patchJson = (p: Patch) => JSON.stringify({ format: `${FORMAT}-patch`, version: VERSION, ...p }, null, 1)
