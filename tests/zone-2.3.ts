/** Zones of recordings as version 2.3.2 reads them, copied from it (src/sampling/zone.ts at 4c14cf1) and never to be changed. */
/**
 * What an instrument plays of its recordings. A zone is a stretch of one recording and the keys that play it, and every way of sampling is a
 * list of them: one zone over all keys, a slice on each key, a different sound on each key, or neighbours side by side. No browser and no
 * sound in here, so the page, the engine, the workers and the tests read the same.
 */
import * as z from 'zod/mini'
import { struck } from '../src/sampling/force.ts'

export interface Loop {
  /** Frames of the recording, inside the zone. */
  from: number
  to: number
  /** Crossfade over the seam, in seconds. */
  fade: number
  way: 'round' | 'back and forth'
}
export interface Zone {
  /** Its number in this instrument. It keeps it when the list changes. */
  id: number
  /** The recording, by the hash of its sound. */
  key: string
  name: string
  /** The stretch that plays, in frames of the recording at its own rate. `to` is the first frame after it. */
  from: number
  to: number
  /** The keys it answers to, as MIDI notes, both included. */
  lo: number
  hi: number
  /** How hard a key must be struck for it, from 0 to 1, both included. All of it where this is missing. */
  force?: readonly [number, number]
  /** The key on which it sounds as it was recorded, and a correction in cents. */
  root: number
  tune: number
  /** Decibels. */
  gain: number
  pan: number
  /** Seconds. */
  fadeIn: number
  fadeOut: number
  reverse: boolean
  /** Plays to its end, however short the key was held. */
  whole: boolean
  loop?: Loop
}
/** Which zone plays when several answer to the same key: each in turn, or one by chance. Never two at once. */
export type Choice = 'turn' | 'chance'
export interface Sampling { zones: Zone[]; pick: Choice }

export const MAX_ZONES = 128, MAX_FADE = 10, MAX_GAIN = 24, LONGEST = 2 ** 31 - 1
/** Fewer frames than this make a click and not a sound. */
export const LEAST = 16

const num = (lo: number, hi: number) => z.number().check(z.gte(lo), z.lte(hi)), int = (lo: number, hi: number) => z.int().check(z.gte(lo), z.lte(hi))
const zone = z.object({
  id: int(0, LONGEST), key: z.string().check(z.regex(/^[0-9a-f]{64}$/)), name: z.string().check(z.maxLength(80)), from: int(0, LONGEST), to: int(0, LONGEST),
  lo: int(0, 127), hi: int(0, 127), force: z.optional(z.tuple([num(0, 1), num(0, 1)])), root: int(0, 127), tune: num(-100, 100), gain: num(-MAX_GAIN, MAX_GAIN), pan: num(-1, 1),
  fadeIn: num(0, MAX_FADE), fadeOut: num(0, MAX_FADE), reverse: z.boolean(), whole: z.boolean(),
  loop: z.optional(z.object({ from: int(0, LONGEST), to: int(0, LONGEST), fade: num(0, MAX_FADE), way: z.enum(['round', 'back and forth']) })),
})
export const samplingShape = z.object({ zones: z.array(zone).check(z.minLength(1), z.maxLength(MAX_ZONES)), pick: z.enum(['turn', 'chance']) })

const order = (a: number, b: number): [number, number] => (a <= b ? [a, b] : [b, a])
/** Puts the numbers of a zone in an order that can be played: ends after their beginnings, a loop inside its stretch. */
export function tidy(x: Zone): Zone {
  const [a, b] = order(Math.max(0, Math.round(x.from)), Math.max(0, Math.round(x.to))), from = a, to = Math.max(b, a + LEAST), [lo, hi] = order(x.lo, x.hi), { loop, force, ...rest } = x
  const out: Zone = { ...rest, from, to, lo, hi }
  if (force) { const f = order(force[0], force[1]); if (f[0] > 0 || f[1] < 1) out.force = f }
  if (loop) {
    const [p, q] = order(Math.round(loop.from), Math.round(loop.to)), start = Math.min(Math.max(p, from), to - LEAST)
    out.loop = { ...loop, from: start, to: Math.min(Math.max(q, start + LEAST), to) }
  }
  return out
}
/** Zones from the database, which another version may have written, or nothing. */
export function cleanSampling(raw: unknown): Sampling | undefined {
  const r = samplingShape.safeParse(raw)
  return r.success ? tidyAll(r.data) : undefined
}
/** The engine reports the number of the zone that sounds as a 32-bit float, which holds whole numbers up to here. */
const COUNTED = 2 ** 24
/** Tidies all zones and gives each a number of its own. */
export function tidyAll(s: Sampling): Sampling {
  const ids = new Set<number>(), fresh = s.zones.every((x) => x.id < COUNTED && !ids.has(x.id) && ids.add(x.id))
  return { pick: s.pick, zones: s.zones.map((x, i) => tidy(fresh ? x : { ...x, id: i })) }
}
export const nextId = (zones: readonly { id: number }[]) => zones.reduce((n, x) => Math.max(n, x.id + 1), 0)

export interface Source { key: string; name: string; frames: number }
/** All of a recording, over the whole keyboard: a sampler as everyone knows it. */
export const wholeZone = (s: Source, more: Partial<Zone> = {}): Zone => tidy({
  id: 0, key: s.key, name: s.name.slice(0, 80), from: 0, to: s.frames, lo: 0, hi: 127, root: 60, tune: 0, gain: 0, pan: 0, fadeIn: 0, fadeOut: 0, reverse: false, whole: false, ...more,
})
/** The key the built-in kits begin with, and where slices and kits begin too. */
export const FIRST_KEY = 36
/** Different recordings on a key each, played to their ends: a drum kit. */
export const kitOf = (all: readonly Source[], first = FIRST_KEY): Sampling => ({
  pick: 'turn', zones: all.slice(0, Math.min(MAX_ZONES, 128 - first)).map((s, i) => wholeZone(s, { id: i, lo: first + i, hi: first + i, root: first + i, whole: true })),
})
/** The zones that answer to a key struck this hard, in the order of the list. */
export const answering = (zones: readonly Zone[], note: number, velocity: number) => zones.filter((x) => note >= x.lo && note <= x.hi && struck(x.force, velocity))
/**
 * How much of recordings fits, in frames at any rate, whether they have one channel or two.
 *
 * Measured in Node on 26 December 2026: the engine keeps 8 bytes for each frame, the recording and its copies, and loading takes up to 26 for a moment.
 * An export needs the 8 once more, in its worker. So with everything in use at once, 16 for each frame of the project and 18 more for each of the
 * longest recording: about 1.4 GB on a computer and 390 MB on a phone.
 * Chosen by arithmetic from there and not tried out on a device: iPhones end a page somewhere above 1 GB, and the rest of the instrument needs its part.
 */
export interface Room { one: number; project: number }
const MINUTE = 60 * 48000
export const COMPUTER: Room = { one: 10 * MINUTE, project: 20 * MINUTE }, PHONE: Room = { one: 3 * MINUTE, project: 5 * MINUTE }
/** How many frames another recording may have beside the `held` frames that the project plays already. 0 when nothing more fits. */
export const roomFor = (held: number, most: Room) => Math.max(0, Math.min(most.one, most.project - held))
/** Every recording that is needed, once each. */
export const keysOf = (s?: Sampling | null) => [...new Set(s?.zones.map((x) => x.key))]
