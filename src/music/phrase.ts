import { type Note, type Pattern, space } from '../dsp/score.ts'
import { type ScaleId, degree } from './theory.ts'

/** Changes to a group of notes. All of them return new notes and leave the rest of the pattern alone. */
type Ids = ReadonlySet<number>
export const LONGEST = 64
/** The shortest note there is, and the closest to the end of a pattern one can begin. */
export const SHORTEST = 0.05
/** How far a group can move in time when `by` is asked for. It stops at the edges as a whole, on the grid it moves by. */
export function shiftRoom(starts: readonly number[], by: number, len: number): number {
  if (by <= 0) return Math.max(by, -Math.min(...starts))
  const room = Math.max(0, len - SHORTEST - Math.max(...starts)), unit = Math.min(by, 1)
  return by <= room ? by : Math.floor(room / unit) * unit
}
/** How far a group can move in pitch, so that its chords keep their shape at the ends of the range. */
export const pitchRoom = (pitches: readonly number[], by: number) => Math.max(-Math.min(...pitches), Math.min(127 - Math.max(...pitches), by))

export type Interval = 'semitone' | 'scale' | 'octave'
/** Moves a group up or down as a whole, or returns null when a note would leave the MIDI range. */
export function transposed(notes: readonly Note[], ids: Ids, by: number, unit: Interval, key: number, scale: ScaleId): Note[] | null {
  const to = (p: number) => (unit === 'scale' ? degree(p, by, key, scale) : p + by * (unit === 'octave' ? 12 : 1))
  if (notes.some((n) => ids.has(n.id) && (to(n.pitch) < 0 || to(n.pitch) > 127))) return null
  return notes.map((n) => (ids.has(n.id) ? { ...n, pitch: to(n.pitch) } : n))
}
/** Rounded, so that thirds of a step come back to where they started after a whole turn. */
const tidy = (v: number) => Math.round(v * 1e6) / 1e6
/** Moves a group in time. A whole pattern turns like a wheel; a selection stops at the edges. */
export function shifted(notes: readonly Note[], ids: Ids, by: number, len: number): Note[] {
  const inside = notes.filter((n) => n.start < len), own = inside.filter((n) => ids.has(n.id))
  if (!own.length) return [...notes]
  const starts = own.map((n) => n.start), wheel = own.length === inside.length
  const step = wheel ? by : shiftRoom(starts, by, len)
  return notes.map((n) => {
    if (!ids.has(n.id) || n.start >= len) return n
    const at = tidy(n.start + step)
    return { ...n, start: wheel ? tidy(((at % len) + len) % len) : at }
  })
}
/** Plays a group backwards inside the time it fills. */
export function reversed(notes: readonly Note[], ids: Ids, len: number): Note[] {
  const own = notes.filter((n) => ids.has(n.id) && n.start < len)
  if (!own.length) return [...notes]
  const lo = Math.floor(Math.min(...own.map((n) => n.start))), hi = Math.min(len, Math.max(lo + 1, Math.ceil(Math.max(...own.map((n) => n.start + n.length)) - 0.01)))
  return notes.map((n) => (own.includes(n) ? { ...n, start: tidy(Math.max(0, Math.min(len - SHORTEST, lo + hi - Math.min(hi, n.start + slot(n))))) } : n))
}
/** The whole grid space a note stands in, so that a short note keeps its place on the beat when time is turned round. */
const slot = (n: Note) => (n.length <= 0.26 ? 0.25 : space(n.length))
/**
 * Holds each note until the next one starts, and a little past it: voices in Legato mode then slide from one to the other.
 * Notes of a chord are held together. The last ones last until the end of the pattern.
 */
export function tied(notes: readonly Note[], ids: Ids, len: number): Note[] {
  const starts = [...new Set(notes.filter((n) => n.start < len).map((n) => n.start))].sort((a, b) => a - b)
  return notes.map((n) => {
    if (!ids.has(n.id) || n.start >= len) return n
    const next = starts.find((s) => s > n.start + 0.05)
    return { ...n, length: Math.min(LONGEST, next === undefined ? Math.max(SHORTEST, len - n.start) : next - n.start + 0.08) }
  })
}
/** Twice as long, with everything played again in the second half. Null when it would not fit. */
export function doubled(p: Pattern, max: number): Pattern | null {
  const own = p.notes.filter((n) => n.start < p.length)
  if (p.length * 2 > LONGEST || own.length * 2 > max) return null
  const top = p.notes.reduce((m, n) => Math.max(m, n.id), 0)
  return {
    length: p.length * 2,
    notes: [...own, ...own.map((n, i) => ({ ...n, id: top + 1 + i, start: n.start + p.length }))],
    lanes: p.lanes.map((l) => ({ ...l, values: Array.from({ length: LONGEST }, (_, i) => l.values[i < p.length * 2 ? i % p.length : i] ?? null) })),
  }
}
export interface Clip { notes: Omit<Note, 'id'>[]; span: number }
/** Copies notes counted from the beginning of the step the first one stands in. */
export function clip(notes: readonly Note[]): Clip | null {
  if (!notes.length) return null
  const lo = Math.floor(Math.min(...notes.map((n) => n.start)))
  return { notes: notes.map(({ id: _, ...n }) => ({ ...n, start: n.start - lo })), span: Math.max(1, Math.ceil(Math.max(...notes.map((n) => n.start + n.length)) - lo - 0.1)) }
}
/** The notes of a copy that fit when it is put down at a step. */
export const placed = (c: Clip, at: number, len: number) => c.notes.map((n) => ({ ...n, start: n.start + at })).filter((n) => n.start < len)
