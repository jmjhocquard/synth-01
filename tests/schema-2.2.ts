/**
 * How version 2.2.1 checks a project file, copied from it (src/project/schema.ts at f24070c) and never to be changed: what is written
 * down today either passes here, or is refused as made by a newer version. Nobody loses work by opening it in the old one.
 */
import * as z from 'zod/mini'
import { METERS, type MeterId, REPEATS } from '../src/dsp/score.ts'

const FORMAT = 'synth-01', VERSION = 2, MAX_PATTERNS = 8, MAX_NOTES = 512, QUICK = 4, PARTS = 4, MACROS = 4, REACH = 8, SNAPS = 8, PARAM_COUNT = 98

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
  length: int(1, 64), notes: z.array(note).check(z.maxLength(MAX_NOTES)), lanes: z.array(lane).check(z.maxLength(PARAM_COUNT)),
})
/** Ids of the controls kept at hand. Optional, so projects from before it still open, and version 1.0 simply ignores it. */
const quick = z.array(text(40)).check(z.maxLength(QUICK))
const macros = z.array(z.object({ name: text(24), value: num(0, 1), to: z.array(z.object({ param: text(40), from: num(0, 1), to: num(0, 1) })).check(z.maxLength(REACH)) })).check(z.length(MACROS))
const snap = z.object({ name: text(40), sound: text(40), params: z.record(z.string(), z.number()), cables: z.array(cable).check(z.maxLength(64)), sampleKey: z.nullable(text(80)), sampleName: z.nullable(text(200)) })
const part = z.object({
  name: text(40), params: z.record(z.string(), z.number()), cables: z.array(cable).check(z.maxLength(64)),
  patterns: z.array(pattern).check(z.minLength(1), z.maxLength(MAX_PATTERNS)), active: int(0, MAX_PATTERNS - 1),
  level: num(0, 1), pan: num(-1, 1), mute: z.boolean(), solo: z.boolean(),
  /** Key of a stored user sample. */
  sampleKey: z.nullable(text(80)), sampleName: z.nullable(text(200)),
  quick: z.optional(quick),
  /** From 2.1. Version 2.0 ignores them. */
  macros: z.optional(macros), xy: z.optional(z.tuple([text(40), text(40)])), snaps: z.optional(z.array(snap).check(z.maxLength(SNAPS))),
})
const project = z.object({
  format: z.literal(FORMAT), version: z.literal(VERSION), name: text(80), notes: text(2000),
  tempo: num(40, 240), swing: num(0.5, 0.75), seed: int(0, 2 ** 31 - 1), volume: num(0, 1),
  metronome: z.boolean(), mode: z.enum(['pattern', 'song']), loopSong: z.boolean(),
  /** Which version wrote it, from 2.1 on. */
  made: z.optional(text(20)),
  key: int(0, 11), scale: text(24), meter: z.optional(z.enum(Object.keys(METERS) as MeterId[])),
  scenes: z.array(z.object({ steps: int(1, 1024), patterns: z.array(int(-1, MAX_PATTERNS - 1)).check(z.length(PARTS)) })).check(z.maxLength(64)),
  parts: z.array(part).check(z.length(PARTS)),
})

export function openIn22(raw: { version?: unknown }): z.infer<typeof project> {
  if (typeof raw.version === 'number' && raw.version > VERSION) throw new Error('This project was made with a newer version of SYNTH-01.')
  const r = project.safeParse(raw)
  if (!r.success) throw new Error(`This project file is damaged (${r.error.issues[0]?.path.join('.') || 'root'}).`)
  return r.data
}
