/** Cutting a recording into slices without cutting it: where they begin, the zones they make, and the notes that play them in order. */
import type { Note } from '../dsp/score.ts'
import { FIRST_KEY, LEAST, MAX_ZONES, type Zone, nextId, tidy } from './zone.ts'

const HOP = 0.0025
/**
 * How suddenly the sound grows, every 2.5 ms: how far the level is above that of the 30 ms before, in the whole sound and in its upper part alone,
 * whichever says more. The upper part finds a cymbal over a bass; the whole finds a kick that has little above it.
 */
function growth(data: Float32Array, from: number, to: number, rate: number): { rise: Float32Array; hop: number } {
  const hop = Math.max(8, Math.round(rate * HOP)), n = Math.max(1, Math.ceil((to - from) / hop)), all = new Float32Array(n), high = new Float32Array(n)
  let last = data[from] ?? 0, top = 0
  for (let k = 0; k < n; k++) {
    let a = 0, h = 0
    const e = Math.min(to, from + (k + 1) * hop)
    for (let i = from + k * hop; i < e; i++) { const v = data[i], d = v - last; last = v; a += v * v; h += d * d }
    all[k] = Math.sqrt(a / hop); high[k] = Math.sqrt(h / hop)
    if (all[k] > top) top = all[k]
  }
  let peak = 0
  for (const v of high) if (v > peak) peak = v
  // What is 60 dB under the loudest counts as silence: noise between two sounds is no beginning.
  const back = 12, rise = new Float32Array(n), floor = top * 1e-3 + 1e-6, floorHigh = peak * 1e-3 + 1e-6
  const over = (x: Float32Array, k: number, least: number) => {
    let before = 0, m = 0
    for (let j = Math.max(0, k - back); j < k; j++) { before += x[j]; m++ }
    const now = Math.max(x[k], x[k + 1] ?? 0)
    // Quiet things need to grow more than loud ones to be heard as a beginning.
    return Math.log2((now + floor) / ((m ? before / m : 0) + floor)) * Math.min(1, Math.sqrt(now / (least * 100)))
  }
  for (let k = 0; k < n; k++) rise[k] = Math.max(0, over(all, k, floor), over(high, k, floorHigh))
  return { rise, hop }
}
/**
 * Where sounds begin between two frames, the first of them `from` itself. `sensitivity` from 0, only the plainest, to 1, every little one.
 * No two are nearer than 40 ms: an ear takes those for one. Nor is one nearer than `near` seconds to the first.
 */
export function beginnings(data: Float32Array, rate: number, from: number, to: number, sensitivity: number, most = MAX_ZONES, near = 0.04): number[] {
  const { rise, hop } = growth(data, from, to, rate), need = 3.2 * (1 - sensitivity) ** 1.6 + 0.28, apart = Math.round(0.04 * rate / hop), found: { at: number; by: number }[] = []
  for (let k = 0; k < rise.length; k++) {
    const v = rise[k]
    if (v < need) continue
    let best = true
    for (let j = Math.max(0, k - apart); best && j <= Math.min(rise.length - 1, k + apart); j++) if (rise[j] > v || (rise[j] === v && j < k)) best = false
    if (!best) continue
    // The growth is greatest some milliseconds after the beginning of a sound that swells as a drum skin does.
    let first = k
    while (first > 0 && k - first < 6 && rise[first - 1] > v * 0.2) first--
    found.push({ at: attack(data, Math.max(from, from + (first - 2) * hop), Math.min(to, from + (k + 2) * hop), hop, from), by: v })
  }
  // More than fit: the plainest stay.
  const kept = found.filter((x) => x.at - from > near * rate && to - x.at > 0.01 * rate).sort((a, b) => b.by - a.by).slice(0, most - 1).map((x) => x.at)
  return [from, ...new Set(kept)].sort((a, b) => a - b)
}
/** The very start of a sound that grows somewhere in these few milliseconds: just before the first frame that stands out from what was there. */
function attack(data: Float32Array, a: number, e: number, hop: number, from: number): number {
  let quiet = 0, loud = 0
  for (let i = Math.max(from, a - hop * 2); i < a; i++) quiet = Math.max(quiet, Math.abs(data[i]))
  for (let i = a; i < e; i++) loud = Math.max(loud, Math.abs(data[i]))
  const line = quiet + (loud - quiet) * 0.06
  let i = a
  while (i < e && Math.abs(data[i]) <= line) i++
  // Back to where that swing of the wave came out of what was there.
  for (let k = 0; k < hop && i > a && Math.abs(data[i - 1]) > quiet + line * 0.02 && (data[i - 1] < 0) === (data[i] < 0); k++) i--
  return i
}
export const equalParts = (from: number, to: number, n: number): number[] => {
  const m = Math.max(1, Math.min(MAX_ZONES, Math.floor((to - from) / LEAST), Math.round(n)))
  return Array.from({ length: m }, (_, i) => from + Math.round((i * (to - from)) / m))
}
/** One slice for each `steps` sixteenths at a tempo. The last one is what is left over; a crumb of less than a fifth is left with the one before it. */
export function tempoParts(from: number, to: number, rate: number, tempo: number, steps: number): { at: number[]; more: boolean } {
  const each = (steps * 15 * rate) / tempo, n = Math.max(1, Math.ceil((to - from) / each - 0.2))
  return { at: Array.from({ length: Math.min(n, MAX_ZONES) }, (_, i) => from + Math.round(i * each)), more: n > MAX_ZONES }
}

/** The first key of so many slices: C2, or lower where they would not fit above it. */
export const firstKey = (n: number) => Math.max(0, Math.min(FIRST_KEY, 128 - n))
/** Zones on a key each, in the order they stand in. On its own key each sounds as it was recorded. */
export const onKeys = (zones: readonly Zone[]): Zone[] => { const first = firstKey(zones.length); return zones.map((z, i) => ({ ...z, lo: first + i, hi: first + i, root: first + i })) }
/** Whether every zone has the key that `onKeys` would give it. */
export const areOnKeys = (zones: readonly Zone[]) => { const first = firstKey(zones.length); return zones.every((z, i) => z.lo === first + i && z.hi === z.lo) }

/** The slices between these places and `to`. A slice that began at the same place before keeps its name and settings; a new one takes the plain ones of `like`. */
export function cutAt(marks: readonly number[], to: number, like: Zone, old: readonly Zone[] = []): Zone[] {
  const at = [...new Set(marks)].sort((a, b) => a - b).filter((x, i, all) => (all[i + 1] ?? to) - x >= LEAST).slice(0, MAX_ZONES), taken = new Set<number>()
  let id = nextId(old)
  const list = at.map((from, i) => {
    const end = at[i + 1] ?? to, was = old.find((z) => z.key === like.key && z.from === from && !taken.has(z.id))
    if (was) taken.add(was.id)
    // A loop, fades and a name belong to the sound they were made for.
    const { loop: _loop, force: _force, ...plain } = like
    return was ? tidy({ ...was, to: end }) : { ...plain, id: id++, name: `Slice ${i + 1}`, from, to: end, fadeIn: 0, fadeOut: 0, whole: true }
  })
  return onKeys(list).map((z, i) => (/^Slice \d+$/.test(z.name) ? { ...z, name: `Slice ${i + 1}` } : z))
}
const renumber = (zones: Zone[], were: readonly Zone[]) => (areOnKeys(were) ? onKeys(zones) : zones).map((z, i) => (/^Slice \d+$/.test(z.name) ? { ...z, name: `Slice ${i + 1}` } : z))
/** Cuts the slice under a place in two. Null where that would leave less than a sound, outside all slices, or when there are as many as fit. */
export function addCut(zones: readonly Zone[], key: string, at: number): Zone[] | null {
  const i = zones.findIndex((z) => z.key === key && at - z.from >= LEAST && z.to - at >= LEAST)
  if (i < 0 || zones.length >= MAX_ZONES) return null
  const z = zones[i], { loop: _loop, ...rest } = z
  return renumber([...zones.slice(0, i), tidy({ ...rest, to: at, fadeOut: 0 }), tidy({ ...rest, id: nextId(zones), name: `Slice ${i + 2}`, from: at, fadeIn: 0 }), ...zones.slice(i + 1)], zones)
}
/** Takes the beginning of a slice away: it joins the one before it, or goes when there is none. The last slice stays. */
export function dropCut(zones: readonly Zone[], id: number): Zone[] {
  const i = zones.findIndex((z) => z.id === id)
  if (i < 0 || zones.length < 2) return [...zones]
  const z = zones[i], before = zones.findIndex((x) => x.key === z.key && x.to === z.from)
  return renumber(zones.map((x, k) => (k === before ? { ...x, to: z.to, fadeOut: z.fadeOut } : x)).filter((_, k) => k !== i), zones)
}
/** Moves the beginning of a slice, and with it the end of the one before when they touch. Neither gets shorter than a sound. */
export function moveCut(zones: readonly Zone[], id: number, at: number): Zone[] {
  const z = zones.find((x) => x.id === id)
  if (!z) return [...zones]
  const before = zones.find((x) => x.id !== id && x.key === z.key && x.to === z.from), to = Math.round(Math.max(before ? before.from + LEAST : 0, Math.min(z.to - LEAST, at)))
  return zones.map((x) => (x === z ? tidy({ ...x, from: to }) : x === before ? tidy({ ...x, to }) : x))
}

/**
 * Which key plays the same sound after the slices were changed, for every key that then plays another one. A slice that joined the one before it is
 * found there. Notes that are written follow this, or are counted by it.
 */
export function strayed(was: readonly Zone[], now: readonly Zone[]): Map<number, number> {
  const out = new Map<number, number>()
  for (let n = 0; n < 128; n++) {
    const old = was.find((z) => n >= z.lo && n <= z.hi)
    if (!old || now.some((z) => z.id === old.id && n >= z.lo && n <= z.hi)) continue
    const to = now.find((z) => z.id === old.id) ?? now.find((z) => z.key === old.key && old.from >= z.from && old.from < z.to)
    out.set(n, to ? Math.max(to.lo, Math.min(to.hi, to.root + n - old.root)) : n)
  }
  return out
}

/** Lengths a loop is likely to have, in sixteenths. A pattern holds 64. */
export const LOOPS = [4, 8, 12, 16, 24, 32, 48, 64] as const
/** How long a loop is in the music, guessed from the tempo it would then have: the one nearest to that of the project. One, two and four bars go before the others, which few loops have, unless one of those fits the project exactly. */
export function guessSteps(seconds: number, tempo: number): number {
  const off = (n: number) => { const far = Math.abs(Math.log2((n * 15) / seconds / tempo)); return far + (n === 16 || n === 32 || n === 64 || far < 0.01 ? 0 : 0.5) }
  return LOOPS.reduce((best, n) => (off(n) < off(best) ? n : best), LOOPS[0] as number)
}
/** One note for each slice, where the slice stands in the loop, so that they play it again at any tempo. */
export function phraseOf(zones: readonly Zone[], steps: number): Omit<Note, 'id'>[] {
  const all = [...zones].sort((a, b) => a.from - b.from), from = all[0]?.from ?? 0, len = Math.max(...all.map((z) => z.to)) - from
  const at = (f: number) => Math.min(steps - 0.01, Math.round(((f - from) / len) * steps * 1000) / 1000)
  return all.map((z, i) => ({ start: at(z.from), length: Math.max(0.05, Math.round(((all[i + 1] ? at(all[i + 1].from) : steps) - at(z.from)) * 1000) / 1000), pitch: z.root, velocity: 0.8, accent: false, probability: 1 }))
}
