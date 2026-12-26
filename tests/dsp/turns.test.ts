import { describe, expect, it } from 'vitest'
import { PARAMS } from '../../src/spec/instrument.ts'
import { fromNorm, isStepped } from '../../src/spec/values.ts'
import { sceneFor } from './panel.ts'
import { PLAIN, rig, run } from './util.ts'

/** The sharpest corner in the sound, which is what a crackle is made of. */
const corner = (x: Float32Array) => { let m = 0; for (let i = 3; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - 3 * x[i - 1] + 3 * x[i - 2] - x[i - 3])); return m }
/** Noise, samples and grains are full of corners of their own. The time of the delay slides as on a tape, so its echoes race through several octaves. */
const ROUGH = /^(noise|sampler|grains)\.|^mixer\.(noise|sampler|grains)$|^delay\.time$/

describe('turning a knob under a held sine never crackles', () => {
  it.each(PARAMS.filter((p) => !isStepped(p) && !ROUGH.test(p.id)).map((p) => [p.id, p] as const))('%s', (id, p) => {
    const start = (v: number) => {
      const r = rig(undefined, { ...PLAIN, 'oscA.wave': 0, ...sceneFor(id).p, ...(id.startsWith('delay.') ? { 'delay.time': 0.1, 'delay.feedback': 0 } : {}), [id]: v })
      r.parts[0].noteOn(48, 0.8, 0)
      // Long enough for the echo of the attack to be over.
      run(r, id === 'delay.feedback' ? 4 : 0.35)
      return r
    }
    const still = Math.max(...[0, 0.5, 1].map((n) => corner(run(start(fromNorm(p, n)), 0.12).l)))
    // A hand moves a knob in small steps, about sixty a second: slowly up, quickly down.
    const r = start(p.min)
    let most = 0
    for (const n of [...Array.from({ length: 31 }, (_, i) => i / 30), 0.8, 0.6, 0.4, 0.2, 0]) { r.parts[0].setParam(p.index, fromNorm(p, n)); most = Math.max(most, corner(run(r, 1 / 60).l)) }
    expect(most).toBeLessThan(Math.max(3e-4, still * 1.6))
  })
})
