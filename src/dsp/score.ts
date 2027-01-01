import type { Cable } from '../patch/rules.ts'

/** Plain data the kernel plays. Structured-clone friendly; positions are in sixteenth steps. */
export interface Note {
  id: number
  start: number
  length: number
  pitch: number
  velocity: number
  accent: boolean
  probability: number
  /** Strikes inside the note, for rolls. Absent means one. */
  repeat?: number
}
/** Most strikes one note can hold. */
export const REPEATS = 8
/**
 * The grid space a note stands in: the smallest number of 1/32 notes or of 1/16 triplets that holds it. Notes are drawn a little
 * shorter than their space, and tied ones reach a little (0.08) into the next.
 */
export const space = (length: number) => { const l = length - 0.085; return Math.max(0.5, Math.min(Math.ceil(l * 2) / 2, Math.ceil(l * 1.5) / 1.5)) }
/** Steps between the strikes of a note: they divide the grid space it fills, so a roll stays in time however short its strikes are. */
export const strikeGap = (n: Pick<Note, 'length' | 'repeat'>) => space(n.length) / (n.repeat ?? 1)
export interface Lane {
  /** Parameter id. */
  param: string
  /** Control travel 0..1 per step, null where the lane is silent. */
  values: (number | null)[]
  smooth: boolean
}
export interface Pattern {
  name?: string
  length: number
  notes: Note[]
  lanes: Lane[]
}
export interface PartScore {
  /** Its seat in the engine, and what chance is drawn from. It stays with the instrument when the order changes. Absent means its place in the list. */
  slot?: number
  params: Record<string, number>
  cables: Cable[]
  patterns: Pattern[]
  /** Pattern looping in pattern mode. */
  active: number
  level: number
  pan: number
  mute: boolean
  solo: boolean
}
export interface Scene {
  steps: number
  /** Pattern per part, -1 to rest. */
  patterns: number[]
}
/** Length of a bar and of a beat in sixteenths. Six, nine and twelve eighths are felt in groups of three. */
export const METERS = {
  '2/4': { bar: 8, beat: 4 }, '3/4': { bar: 12, beat: 4 }, '4/4': { bar: 16, beat: 4 }, '5/4': { bar: 20, beat: 4 },
  '6/8': { bar: 12, beat: 6 }, '7/8': { bar: 14, beat: 2 }, '9/8': { bar: 18, beat: 6 }, '12/8': { bar: 24, beat: 6 },
} as const
export type MeterId = keyof typeof METERS
export const barSteps = (s: Pick<Score, 'meter'>) => METERS[s.meter ?? '4/4'].bar
/** Octaves by which everything with a pitch is moved for the tuning of the project. */
export const concert = (s: Pick<Score, 'a4'>) => (s.a4 ? Math.log2(s.a4 / 440) : 0)
export interface Score {
  tempo: number
  swing: number
  seed: number
  volume: number
  /** Counting only: patterns keep their own lengths. Absent means 4/4. */
  meter?: MeterId
  /** DRIVE works at twice the rate and folds far less back. Absent in projects from before 2.4, whose sound may not change. */
  fine?: boolean
  /** Hertz of the A above middle C. Absent means 440. */
  a4?: number
  mode: 'pattern' | 'song'
  loopSong: boolean
  scenes: Scene[]
  parts: PartScore[]
}

/** Most instruments in one project. Eight with chords fit on a modest computer; see docs/ARCHITECTURE.md. */
export const MAX_PARTS = 8
/** Instruments are called by their place in the list. */
export const LETTERS = 'ABCDEFGH'
export const slotOf = (s: { readonly parts: readonly { readonly slot?: number }[] }, i: number) => s.parts[i]?.slot ?? i
export const songSteps = (s: Pick<Score, 'scenes'>) => s.scenes.reduce((n, x) => n + x.steps, 0)
/** Swing 0.5 is straight; 0.66 is triplet feel. Warps a position inside its pattern. */
export function swung(step: number, swing: number): number {
  const s = (swing - 0.5) * 2
  const pair = Math.floor(step / 2) * 2, t = step - pair
  return pair + (t < 1 ? t * (1 + s) : 1 + s + (t - 1) * (1 - s))
}
/**
 * Where a note begins when its pattern of `len` steps is played with swing. In a pattern with an odd number of steps the last one has no partner to take
 * its time from, and swing would put what stands late in it past the end, where no pass plays it. Such notes stay just inside, in their order.
 */
export function placed(start: number, len: number, swing: number): number {
  const at = swung(start, swing)
  return at < len ? at : len - (len - start) / 64
}
/** The other way: where on the straight grid a swung position lies. */
export function unswung(at: number, swing: number): number {
  const s = (swing - 0.5) * 2
  const pair = Math.floor(at / 2) * 2, t = at - pair
  return pair + (t < 1 + s ? t / (1 + s) : 1 + (t - 1 - s) / (1 - s))
}
