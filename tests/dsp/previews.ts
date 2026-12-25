/** Every sound that comes with the instrument, previewed from beginning to end. Split over two files so they run side by side. */
import { expect, it } from 'vitest'
import { phraseFor } from '../../src/content/phrases.ts'
import { PRESETS } from '../../src/content/presets.ts'
import { BLOCK } from '../../src/dsp/math.ts'
import { PREVIEW, Preview } from '../../src/dsp/monitor.ts'
import { builtinSample } from '../../src/dsp/samples.ts'
import { RATE, peak } from './util.ts'

export function previews(half: number, as: 'phrase' | 'note' | 'chord' = 'phrase') {
  it.each(PRESETS.filter((_, i) => i % 2 === half).map((p) => [p.id, p] as const))(`%s as a ${as} is heard, stays in bounds and ends in silence`, (_, p) => {
    const v = new Preview(RATE), sample = p.params['mixer.sampler'] > 0 || p.params['mixer.grains'] > 0, l = new Float32Array(BLOCK), r = new Float32Array(BLOCK)
    v.start({ id: 1, params: p.params, cables: p.cables, level: 0.7, sample, ...phraseFor(p, as) })
    if (sample) v.setSample(1, builtinSample(p.params['sampler.sample']))
    const block = () => { l.fill(0); r.fill(0); v.render(l, r, 0.9); return Math.max(peak(l), peak(r)) }
    let top = 0, n = 0
    while (v.id) { top = Math.max(top, block()); if (++n * BLOCK > (PREVIEW.phrase + PREVIEW.ring + PREVIEW.fade + 0.2) * RATE) break }
    expect(v.id, 'has ended').toBe(0)
    expect(top).toBeGreaterThan(0.05)
    expect(top).toBeLessThan(1.4)
    for (let i = 0; i < 40; i++) block()
    top = 0
    for (let i = 0; i < 300; i++) top = Math.max(top, block())
    expect(top).toBeLessThan(1e-5)
    expect(v.part.voiceCount).toBe(0)
  }, 30000)
}
