import { BLOCK } from '../dsp/math.ts'
import { Limiter } from '../dsp/fx.ts'
import { Rack } from '../dsp/rack.ts'
import { type Score, slotOf, songSteps } from '../dsp/score.ts'
import type { SampleData } from '../dsp/voice.ts'
import type { ZoneSet } from '../dsp/zones.ts'
import { LONGEST_JOB, ringOf } from './ring.ts'

/** The place of one instrument in the list, or of several, which are then heard also when muted; -1 is the mix as it is heard. */
export type Which = number | readonly number[]
export interface RenderJob {
  score: Score
  /** What the sampler of each instrument plays: a sample, or zones with their recordings. */
  samples: (SampleData | ZoneSet | null)[]
  rate: number
  /** Times the pattern repeats in pattern mode. */
  loops: number
  /** Where it starts, in steps, as Play does from there: what was struck before is not heard. Absent means the first step. */
  from?: number
  solo: Which
  /** Without the limiter, for a file that can hold any level: then the instruments add up to the mix exactly. */
  open?: boolean
  /** Longest tail allowed after the last step, seconds. */
  tail: number
}
export const jobSteps = (j: Pick<RenderJob, 'score' | 'loops' | 'from'>) =>
  (j.score.mode === 'song' ? songSteps(j.score) : Math.max(...j.score.parts.map((p) => p.patterns[p.active]?.length ?? 0)) * j.loops) - (j.from ?? 0)
export const jobSeconds = (j: Pick<RenderJob, 'score' | 'loops' | 'from'>) => (jobSteps(j) * 15) / j.score.tempo

/** Seconds that echoes and reverb may ring on. */
const ECHOES = 12
/** The tail a job needs: that of its longest recording that plays to its end, as far as an export reaches, and echoes after it. Quiet ends it sooner. */
export function tailOf(j: RenderJob): number {
  const wanted = (i: number) => j.solo === -1 || i === j.solo || (j.solo as readonly number[]).includes?.(i)
  const ring = ringOf(j.score, j.loops, (i) => {
    const s = j.samples[i]
    if (!wanted(i) || !s || !('zones' in s)) return
    const rates = new Map(s.sounds.map((x) => [x.id, x.rate]))
    return s.zones.flatMap((z) => { const rate = rates.get(z.sound); return rate ? [{ ...z, rate }] : [] })
  })
  return Math.max(ECHOES, Math.min(LONGEST_JOB - jobSeconds(j), ring + ECHOES))
}

/** The memory of the recordings in a job, which can go to the worker without a copy. Built-in samples stay: the page keeps those. */
export const buffersOf = (j: RenderJob) => [...new Set(j.samples.flatMap((s) => (s && 'zones' in s ? s.sounds.flatMap((x) => x.levels.map((d) => d.buffer)) : [])))]

/** Runs the same kernel as live playback, as fast as the machine allows. */
export function renderJob(j: RenderJob, progress: (f: number) => void = () => {}): { l: Float32Array; r: Float32Array; held: number } {
  // The rest is left out altogether: nothing an instrument does depends on another one.
  const all = [...j.score.parts.keys()], mix = j.solo === -1, only = mix ? all : all.filter((i) => i === j.solo || (j.solo as readonly number[]).includes?.(i))
  const score: Score = {
    ...j.score, loopSong: false,
    parts: only.map((i) => ({ ...j.score.parts[i], slot: slotOf(j.score, i), ...(mix ? {} : { solo: false, mute: false }) })),
    scenes: j.score.scenes.map((s) => ({ ...s, patterns: only.map((i) => s.patterns[i]) })),
  }
  const rack = new Rack(j.rate, score)
  for (const i of only) rack.setSample(slotOf(j.score, i), j.samples[i] ?? null, true)
  if (j.open) rack.limiter = new Limiter(j.rate, 64)
  const body = Math.round(jobSeconds(j) * j.rate)
  const max = body + Math.round(j.tail * j.rate)
  const cap = max + BLOCK * 8
  const l = new Float32Array(cap), r = new Float32Array(cap)
  // Drop the limiter's look-ahead so bar one lands on sample zero.
  let n = -Limiter.LOOKAHEAD, quiet = 0
  const sung = only.map((i) => rack.parts[slotOf(j.score, i)])
  rack.endAt = (j.from ?? 0) + jobSteps(j)
  rack.play(j.from ?? 0)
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
    // Quiet is not the end while an echo is on its way: that is when every instrument sleeps.
    if (n > body && quiet > j.rate * 0.6 && sung.every((x) => x.asleep)) break
    if ((n / BLOCK) % 512 === 0) progress(Math.min(1, n / max))
  }
  const end = Math.max(body, Math.min(n, max, n - quiet + Math.round(j.rate * 0.2)))
  const fade = Math.min(Math.round(j.rate * 0.05), end - body)
  for (let k = 0; k < fade; k++) { const g = k / fade; l[end - 1 - k] *= g; r[end - 1 - k] *= g }
  progress(1)
  // Views, not copies: a long export at 96 kHz fills hundreds of megabytes.
  return { l: l.subarray(0, end), r: r.subarray(0, end), held: rack.limiter.reduction }
}
