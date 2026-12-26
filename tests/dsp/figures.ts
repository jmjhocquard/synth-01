/** Every phrase and rhythm with the sound it names, through the whole instrument. Split over files so they run side by side. */
import { expect, it } from 'vitest'
import { voice } from '../../src/content/demos.ts'
import { FIGURES } from '../../src/content/phrasebook.ts'
import { Rack } from '../../src/dsp/rack.ts'
import { builtinSample } from '../../src/dsp/samples.ts'
import type { Pattern } from '../../src/dsp/score.ts'
import { type Project, newProject } from '../../src/project/schema.ts'
import { RATE, db, peak, rms, run } from './util.ts'

export function played(sound: string, pattern: Pattern, more: Partial<Project> = {}, edit: (p: Project) => void = () => {}) {
  const p = { ...newProject(), ...more }
  p.parts[0] = voice(sound, 'x', 0.8, 0, [pattern])
  edit(p)
  const rack = new Rack(RATE, p), v = p.parts[0].params
  if (v['mixer.sampler'] > 0 || v['mixer.grains'] > 0) rack.setSample(0, builtinSample(v['sampler.sample']), true)
  rack.play()
  return run(rack, Math.min(12, (pattern.length * 15) / p.tempo))
}
export function figures(third: number) {
  it.each(FIGURES.filter((_, i) => i % 3 === third).map((f) => [f.id, f] as const))('%s with its own sound is heard and does not clip', (_, f) => {
    const { l, r } = played(f.sound, f.pattern, { tempo: f.tempo, swing: f.swing ?? 0.5 }), top = Math.max(peak(l), peak(r))
    // The limiter of the output holds everything at 0.891: what reaches that is too loud.
    expect(top).toBeLessThan(0.88)
    expect(top).toBeGreaterThan(0.08)
    expect(db(Math.max(rms(l), rms(r)))).toBeGreaterThan(-40)
  }, 30000)
}
