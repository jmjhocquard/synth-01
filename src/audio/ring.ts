/** How long recordings that play to their end go on after the last step. No browser in here, so the export and its dialog count the same. */
import { USER_SAMPLE } from '../dsp/samples.ts'
import { type PartScore, type Pattern, type Score, songSteps } from '../dsp/score.ts'
import type { Zone } from '../sampling/zone.ts'
import { mustParam } from '../spec/instrument.ts'
import { fromNorm } from '../spec/values.ts'

/** What an instrument plays, with the rate of each recording. */
export type Ringing = Pick<Zone, 'from' | 'to' | 'lo' | 'hi' | 'root' | 'tune' | 'whole' | 'loop'> & { rate: number }
/** Seconds an export may have. */
export const LONGEST_JOB = 900
const TUNE = mustParam('sampler.tune')

/** The latest end of any of them, in seconds after the music. `zones` is asked by place in the list, and answers nothing for one that is not wanted. */
export function ringOf(s: Pick<Score, 'mode' | 'scenes' | 'tempo'> & { parts: readonly PartScore[] }, loops: number, zones: (i: number) => readonly Ringing[] | undefined): number {
  const song = s.mode === 'song', once = Math.max(0, ...s.parts.map((p) => p.patterns[p.active]?.length ?? 0)), total = song ? songSteps(s) : once * loops, step = 15 / s.tempo
  let most = 0
  s.parts.forEach((p, i) => {
    const mine = p.params['sampler.sample'] === USER_SAMPLE ? zones(i)?.filter((z) => z.whole) : undefined
    if (!mine?.length) return
    const round = p.params['sampler.mode'] === 1 || p.params['sampler.mode'] === 2
    const ends = (pat: Pattern | undefined, from: number, steps: number) => {
      if (!pat || !(pat.length > 0)) return
      const lane = pat.lanes.find((l) => l.param === TUNE.id)?.values.filter((v) => v !== null) ?? [], tune = Math.min(p.params[TUNE.id] ?? 0, ...lane.map((v) => fromNorm(TUNE, v)))
      for (const n of pat.notes) {
        if (n.start >= pat.length || n.start >= steps) continue
        const last = from + n.start + Math.floor((steps - n.start - 1e-9) / pat.length) * pat.length
        for (const z of mine) if (n.pitch >= z.lo && n.pitch <= z.hi) {
          const long = (z.to - z.from) / (z.rate * 2 ** ((n.pitch - z.root + z.tune / 100 + tune) / 12))
          // A loop lets go with the key, and may have to come round once more first.
          most = Math.max(most, (last - total) * step + (z.loop || round ? 2 * long + n.length * step : long))
        }
      }
    }
    let at = 0
    if (!song) ends(p.patterns[p.active], 0, total)
    else for (const x of s.scenes) { ends(p.patterns[x.patterns[i] ?? -1], at, x.steps); at += x.steps }
  })
  return most
}
