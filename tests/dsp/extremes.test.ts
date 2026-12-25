import { describe, expect, it } from 'vitest'
import { renderJob } from '../../src/audio/render.ts'
import { builtinSample } from '../../src/dsp/samples.ts'
import { checkConnection } from '../../src/patch/rules.ts'
import { type Project, newProject } from '../../src/project/schema.ts'
import { INPUTS, OUTPUTS, PARAMS } from '../../src/spec/instrument.ts'

/** A repeatable random number source, so that a failure can be replayed by its number. */
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
}
/** A sound nobody would patch by hand: most controls at one end of their range, up to twelve cables wherever the rules allow them. */
function wild(seed: number): Project {
  const r = random(seed), p = newProject(), part = p.parts[0]
  for (const d of PARAMS) {
    const x = r()
    if (x < 0.35) part.params[d.id] = d.min
    else if (x < 0.7) part.params[d.id] = d.max
    if (d.options) part.params[d.id] = Math.round(d.min + r() * (d.max - d.min))
  }
  part.cables = []
  for (let i = 0; i < 40 && part.cables.length < 12; i++) {
    const from = OUTPUTS[Math.floor(r() * OUTPUTS.length)].id, to = INPUTS[Math.floor(r() * INPUTS.length)].id
    if (part.cables.some((c) => c.to === to) || !checkConnection(from, to, part.cables).ok) continue
    part.cables.push({ id: `c${i}`, from, to, amount: r() < 0.5 ? 1 : -1, color: 0 })
  }
  part.patterns[0] = { length: 16, lanes: [], notes: Array.from({ length: 6 }, (_, i) => ({ id: i + 1, start: i * 2, length: 1 + r() * 4, pitch: Math.floor(12 + r() * 100), velocity: r(), accent: r() < 0.5, probability: 1 })) }
  return p
}

describe('extreme settings together', () => {
  it.each(Array.from({ length: 60 }, (_, i) => i + 1))('random sound %i stays finite and under full scale', (seed) => {
    const p = wild(seed), { l, r } = renderJob({ score: p, samples: [builtinSample(p.parts[0].params['sampler.sample']), null, null, null], rate: 24000, loops: 1, solo: -1, tail: 1 })
    let peak = 0, sum = 0
    for (const x of [l, r]) for (const v of x) {
      if (!Number.isFinite(v)) throw new Error('not a number')
      peak = Math.max(peak, Math.abs(v))
      sum += v
    }
    expect(peak).toBeLessThanOrEqual(1)
    // A steady offset would push the loudspeaker to one side and use up level.
    expect(Math.abs(sum / (l.length * 2))).toBeLessThan(0.05)
  })
})
