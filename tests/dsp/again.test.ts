import { describe, expect, it } from 'vitest'
import { renderJob } from '../../src/audio/render.ts'
import { Limiter } from '../../src/dsp/fx.ts'
import { BLOCK } from '../../src/dsp/math.ts'
import { Rack } from '../../src/dsp/rack.ts'
import { builtinSample } from '../../src/dsp/samples.ts'
import { newProject } from '../../src/project/schema.ts'
import { note } from './rigs.ts'

describe('a song after notes played by hand', () => {
  it.each([['nothing', []], ['one note', [60]], ['several', [60, 64, 67, 72]]])('sounds as its export does: %s', (_, hand) => {
    const rate = 24000, p = newProject(), s = builtinSample(0)
    p.parts[0].params = { ...p.parts[0].params, 'mixer.sampler': 0.8 }
    p.parts[0].patterns = [{ length: 16, lanes: [], notes: [0, 1, 2, 3.5, 5].map((at, i) => note(at, 2, 60 + i)) }]
    const live = new Rack(rate, p), go = (n: number) => { for (let i = 0; i < n; i++) live.render() }
    live.setSample(0, s)
    go(40)
    for (const n of hand) { live.liveOn(0, n, 0.5); go(100) }
    for (const n of hand) live.liveOff(0, n)
    live.panic()
    // Long enough for the filter against steady offsets, which rings on below hearing.
    go(8000)
    live.play(0)
    const x = renderJob({ score: p, samples: [s], rate, loops: 1, solo: -1, tail: 0.5 }), late = Limiter.LOOKAHEAD
    let most = 0
    for (let at = -late; at < rate * 1.2; at += BLOCK) { live.render(); for (let k = 0; k < BLOCK; k++) if (at + k >= 0) most = Math.max(most, Math.abs(live.L[k] - x.l[at + k]), Math.abs(live.R[k] - x.r[at + k])) }
    expect(most).toBeLessThan(1e-7)
  })
})
