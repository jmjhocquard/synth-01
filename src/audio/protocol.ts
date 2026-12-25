import type { ClickSettings, PreviewJob } from '../dsp/monitor.ts'
import type { Cue } from '../dsp/rack.ts'
import type { Score } from '../dsp/score.ts'
import type { Cable } from '../patch/rules.ts'
import { PARTS } from '../dsp/score.ts'
import { OUTPUTS } from '../spec/instrument.ts'

export type ToKernel =
  | { t: 'score'; score: Score; instant: boolean }
  | { t: 'arrange'; score: Score }
  | { t: 'cue'; cue: Cue }
  | { t: 'cables'; part: number; cables: Cable[] }
  /** Another sound for one part. Keys held by hand end with the old one; notes of the song go on in the new. */
  /** `waits`: a sample for it follows. */
  | { t: 'swap'; part: number; params: Record<string, number>; cables: Cable[]; waits: boolean }
  | { t: 'param'; part: number; index: number; value: number }
  | { t: 'sample'; part: number; data: Float32Array | null; rate: number; root: number; slices?: readonly number[] }
  | { t: 'on'; part: number; note: number; vel: number }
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
  parts: 13,
  jacks: 13 + PARTS,
  params: 13 + PARTS + OUTPUTS.length,
} as const
