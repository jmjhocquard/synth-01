import type { ClickSettings, PreviewJob } from '../dsp/monitor.ts'
import type { Touch } from '../dsp/part.ts'
import type { Cue } from '../dsp/rack.ts'
import type { Sound, Zones } from '../dsp/zones.ts'
import { MAX_PARTS, type Pattern, type Score } from '../dsp/score.ts'
import type { Cable } from '../patch/rules.ts'
import { OUTPUTS } from '../spec/instrument.ts'

/** A pattern, or the place it had in the last score sent. Eight parts with 32 patterns each would take the audio thread too long to unpack at every edit. */
export type Lean = Omit<Score, 'parts'> & { parts: (Omit<Score['parts'][number], 'patterns'> & { patterns: (Pattern | number)[] })[] }
/** What the audio thread has, by seat. */
export type Told = Map<number, readonly Pattern[]>
/** Leaves out every pattern the audio thread has already, and notes down what it will have. */
export function trim(score: Score, told: Told): Lean {
  const parts = score.parts.map((p, i) => {
    const slot = p.slot ?? i, had = told.get(slot) ?? []
    return { ...p, slot, patterns: p.patterns.map((q, k) => { const at = had[k] === q ? k : had.indexOf(q); return at < 0 ? q : at }) }
  })
  told.clear()
  for (const [i, p] of score.parts.entries()) told.set(p.slot ?? i, p.patterns)
  return { ...score, parts }
}
/** Puts them back, on the other side. */
export function fill(lean: Lean, last: Score): Score {
  const had = new Map(last.parts.map((p, i) => [p.slot ?? i, p.patterns]))
  return { ...lean, parts: lean.parts.map((p, i) => ({ ...p, patterns: p.patterns.map((q) => (typeof q === 'number' ? had.get(p.slot ?? i)![q] : q)) })) }
}

/** `part` in every message is a seat, not a place in the list. */
export type ToKernel =
  | { t: 'score'; score: Score; instant: boolean }
  | { t: 'arrange'; score: Lean }
  | { t: 'cue'; cue: Cue }
  | { t: 'cables'; part: number; cables: Cable[] }
  /** Another sound for one part. Keys held by hand end with the old one; notes of the song go on in the new. */
  /** `waits`: a sample for it follows. */
  | { t: 'swap'; part: number; params: Record<string, number>; cables: Cable[]; waits: boolean }
  | { t: 'param'; part: number; index: number; value: number }
  | { t: 'sample'; part: number; data: Float32Array | null; rate: number; root: number; slices?: readonly number[] }
  /** Recordings by number, for every seat and the preview alike. Those named in `drop` are not needed any more. Their memory comes along, it is not copied. */
  | { t: 'sounds'; add?: Sound[]; drop?: number[] }
  /** The zones of one instrument, which name recordings sent before. Small enough to be sent at every step of a drag. Null: it plays a sample again, or nothing. */
  | { t: 'zones'; part: number; zones: Zones | null }
  | { t: 'on'; part: number; note: number; vel: number; touch?: Touch }
  /** What the finger on a key does while it is down. */
  | { t: 'touch'; part: number; note: number; touch: Touch }
  /** Ends a key without its release. */
  | { t: 'cut'; part: number; note: number }
  | { t: 'follow'; lead: { tempo: number; speed: number } | null }
  | { t: 'off'; part: number; note: number }
  /** The note just recorded is sounding already, so the sequencer leaves it out at this one position. */
  | { t: 'skip'; part: number; pattern: number; id: number; at: number }
  | { t: 'bend'; part: number; value: number }
  | { t: 'wheel'; part: number; value: number }
  | { t: 'play'; from: number | null; countIn: number }
  | { t: 'stop' }
  | { t: 'panic' }
  | { t: 'click'; settings: ClickSettings }
  | { t: 'mute'; on: boolean }
  | { t: 'preview'; job: PreviewJob }
  | { t: 'previewSample'; id: number; data: Float32Array | null; rate: number; root: number; slices?: readonly number[] }
  | { t: 'previewZones'; id: number; zones: Zones }
  | { t: 'previewLevel'; level: number }
  | { t: 'previewStop' }
  | { t: 'focus'; part: number }
  | { t: 'probe'; output: number }
  | { t: 'capture'; on: boolean }
  | { t: 'recycle'; buf: Float32Array }

export type FromKernel =
  | { t: 'tele'; buf: Float32Array }
  | { t: 'capture'; l: Float32Array; r: Float32Array; last: boolean }
  | { t: 'ended' }
  | { t: 'previewed'; id: number }

/** Layout of the telemetry block. One flat array keeps the audio thread free of garbage. */
export const TELE = {
  pos: 0, playing: 1, clock: 2, peakL: 3, peakR: 4, reduction: 5, voices: 6, load: 7, scene: 8, countIn: 9,
  /** Voices of all parts and the preview, keys the engine takes for held, and the preview in progress. */
  allVoices: 10, held: 11, preview: 12,
  /** Where the newest voice of the instrument in focus reads: the `id` of its zone, and the frame of that recording at its own rate. Both -1 when no zone sounds. */
  zone: 13, frame: 14,
  /** One place for each instrument, in the order of the list. */
  parts: 15,
  jacks: 15 + MAX_PARTS,
  params: 15 + MAX_PARTS + OUTPUTS.length,
} as const
