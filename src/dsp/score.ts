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
}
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
