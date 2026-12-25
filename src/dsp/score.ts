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
  length: number
  notes: Note[]
  lanes: Lane[]
}
export interface PartScore {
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
export interface Score {
  tempo: number
  swing: number
  seed: number
  volume: number
  metronome: boolean
  mode: 'pattern' | 'song'
  loopSong: boolean
  scenes: Scene[]
  parts: PartScore[]
}

export const PARTS = 4
export const songSteps = (s: Pick<Score, 'scenes'>) => s.scenes.reduce((n, x) => n + x.steps, 0)
/** Swing 0.5 is straight; 0.66 is triplet feel. Warps a position inside its pattern. */
export function swung(step: number, swing: number): number {
  const s = (swing - 0.5) * 2
  const pair = Math.floor(step / 2) * 2, t = step - pair
  return pair + (t < 1 ? t * (1 + s) : 1 + s + (t - 1) * (1 - s))
}
/** The other way: where on the straight grid a swung position lies. */
export function unswung(at: number, swing: number): number {
  const s = (swing - 0.5) * 2
  const pair = Math.floor(at / 2) * 2, t = at - pair
  return pair + (t < 1 + s ? t / (1 + s) : 1 + (t - 1 - s) / (1 - s))
}
