import { BLOCK } from '../dsp/math.ts'
import { Limiter } from '../dsp/fx.ts'
import { Rack } from '../dsp/rack.ts'
import { PARTS, type Score, songSteps } from '../dsp/score.ts'
import type { SampleData } from '../dsp/voice.ts'

export interface RenderJob {
  score: Score
  samples: (SampleData | null)[]
  rate: number
  /** Times the pattern repeats in pattern mode. */
  loops: number
  /** Render one part alone, or -1 for the mix. */
  solo: number
  /** Longest tail allowed after the last step, seconds. */
  tail: number
}
export const jobSteps = (j: Pick<RenderJob, 'score' | 'loops'>) =>
  j.score.mode === 'song' ? songSteps(j.score) : Math.max(...j.score.parts.map((p) => p.patterns[p.active]?.length ?? 0)) * j.loops
export const jobSeconds = (j: Pick<RenderJob, 'score' | 'loops'>) => (jobSteps(j) * 15) / j.score.tempo

/** Runs the same kernel as live playback, as fast as the machine allows. */
export function renderJob(j: RenderJob, progress: (f: number) => void = () => {}): { l: Float32Array; r: Float32Array } {
  const score: Score = {
    ...j.score, metronome: false, loopSong: false,
    parts: j.score.parts.map((p, i) => (j.solo < 0 ? p : { ...p, solo: i === j.solo, mute: i === j.solo ? false : p.mute })),
  }
  const rack = new Rack(j.rate, score)
  for (let i = 0; i < PARTS; i++) rack.setSample(i, j.samples[i] ?? null, true)
  const body = Math.round(jobSeconds(j) * j.rate)
  const max = body + Math.round(j.tail * j.rate)
  const cap = max + BLOCK * 8
  const l = new Float32Array(cap), r = new Float32Array(cap)
  // Drop the limiter's look-ahead so bar one lands on sample zero.
  let n = -Limiter.LOOKAHEAD, quiet = 0
  rack.endAt = jobSteps(j)
  rack.play(0)
  while (n < max) {
    rack.render()
    let pk = 0
    for (let k = 0; k < BLOCK; k++, n++) {
      if (n < 0) continue
      l[n] = rack.L[k]
      r[n] = rack.R[k]
      pk = Math.max(pk, Math.abs(l[n]), Math.abs(r[n]))
    }
    quiet = pk < 3e-5 ? quiet + BLOCK : 0
    if (n > body && quiet > j.rate * 0.6) break
    if ((n / BLOCK) % 512 === 0) progress(Math.min(1, n / max))
  }
  const end = Math.max(body, Math.min(n, max) - (quiet > j.rate * 0.5 ? Math.round(j.rate * 0.4) : 0))
  const fade = Math.min(Math.round(j.rate * 0.05), end - body)
  for (let k = 0; k < fade; k++) { const g = k / fade; l[end - 1 - k] *= g; r[end - 1 - k] *= g }
  progress(1)
  // Views, not copies: a long export at 96 kHz fills hundreds of megabytes.
  return { l: l.subarray(0, end), r: r.subarray(0, end) }
}
