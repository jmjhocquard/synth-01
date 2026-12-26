import type { Note, Pattern } from '../dsp/score.ts'
import { tied } from '../music/phrase.ts'

const PC: Record<string, number> = { c: 0, 'c#': 1, db: 1, d: 2, 'd#': 3, eb: 3, e: 4, f: 5, 'f#': 6, gb: 6, g: 7, 'g#': 8, ab: 8, a: 9, 'a#': 10, bb: 10, b: 11 }
const pitch = (s: string) => {
  const m = /^([a-g][#b]?)(-?\d)$/.exec(s)
  if (!m) throw new Error(`Bad note ${s}`)
  return PC[m[1]] + 12 * (Number(m[2]) + 1)
}
/**
 * One token per event: `step:note+note/length@velocity`, with `!` for an accent and `?70` for
 * probability and `*3` for three strikes in the note's length. Times are sixteenths; `|` advances the origin by one bar.
 */
export function line(src: string, length = 64, velocity = 0.72): Pattern {
  const notes: Note[] = []
  let bar = 0
  for (const t of src.split(/\s+/).filter(Boolean)) {
    if (t === '|') { bar += 16; continue }
    const m = /^([\d.]+):([a-g#b\d+-]+)(?:\/([\d.]+))?(?:@([\d.]+))?(!)?(?:\?(\d+))?(?:\*([2-8]))?$/.exec(t)
    if (!m) throw new Error(`Bad token ${t}`)
    for (const n of m[2].split('+')) notes.push({
      id: notes.length + 1, start: bar + Number(m[1]), length: Number(m[3] ?? 1), pitch: pitch(n), velocity: Number(m[4] ?? velocity), accent: !!m[5], probability: Number(m[6] ?? 100) / 100, ...(m[7] ? { repeat: Number(m[7]) } : {}),
    })
  }
  return { length, notes, lanes: [] }
}
export const lane = (p: Pattern, param: string, from: number, to: number): Pattern => ({
  ...p, lanes: [...p.lanes, { param, smooth: true, values: Array.from({ length: 64 }, (_, i) => (i < p.length ? from + ((to - from) * i) / (p.length - 1) : null)) }],
})
/** Grid drums: one row per hit, `x` normal, `X` strong, `o` soft, `r` now and then, `2` to `8` a roll of that many, `-` rest, spaces ignored. */
const KIT: Record<string, number> = { kick: 60, rim: 61, snare: 62, clap: 63, low: 64, mid: 65, hat: 66, high: 67, shaker: 68, crash: 69, open: 70, bell: 71 }
export function drums(rows: Record<string, string>, length = 16, pitches = KIT): Pattern {
  const notes: Note[] = []
  for (const [k, row] of Object.entries(rows)) [...row.replace(/\s/g, '')].forEach((c, i) => {
    if (c === '-' || i >= length) return
    notes.push({ id: notes.length + 1, start: i, length: 0.9, pitch: pitches[k], velocity: c === 'X' ? 0.95 : c === 'x' ? 0.74 : c === 'r' ? 0.4 : c === 'o' ? 0.42 : 0.55, accent: false, probability: c === 'r' ? 0.45 : 1, ...(/[2-8]/.test(c) ? { repeat: Number(c) } : {}) })
  })
  return { length, notes, lanes: [] }
}
/** A sound made from oscillators or noise plays one drum at whatever pitch is written. */
export const hits = (rows: Record<string, string>, length = 16) => drums(rows, length, Object.fromEntries(Object.keys(rows).map((k) => [k, pitch(k)])))
/** The same bar written on one root after another: `r` stands for the root and `R` for the octave above it. */
export const roots = (list: string, bar: string) => list.split(' ').map((r) => bar.replace(/r/g, r).replace(/R/g, r.replace(/\d/, (d) => String(Number(d) + 1)))).join(' | ')
/** Chord tones 1 to 4 of each bar, one every `every` steps, in eighth notes unless told otherwise. The first of every `weight` notes is louder. */
export const spelled = (chords: string, order: string, every = 2, weight = 4) => chords.split(' | ').map((c) => [...order].map((n, i) => `${i * every}:${c.split(' ')[Number(n) - 1]}/0.9@${i % weight ? 0.48 : 0.7}`).join(' ')).join(' | ')
/** Every note is held into the next, which makes a legato sound slide or slur. */
export const slurred = (p: Pattern): Pattern => ({ ...p, notes: tied(p.notes, new Set(p.notes.map((n) => n.id)), p.length) })
