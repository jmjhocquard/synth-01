import { describe, expect, it } from 'vitest'
import { copies } from '../../src/dsp/copies.ts'
import { BLOCK } from '../../src/dsp/math.ts'
import type { Rack } from '../../src/dsp/rack.ts'
import { OUTPUTS } from '../../src/spec/instrument.ts'
import { MONO, rig } from './rigs.ts'
import { RATE, db, freq, mag, rms } from './util.ts'
import { ONLY, set, sine, sound, wave, zoned } from './zoned.ts'

const SMP = OUTPUTS.find((o) => o.id === 'sampler.out')!.index, F0 = 97
/** Every harmonic up to 23 kHz: as bright as a recording can be. */
const saw = wave(220000, (i) => { let y = 0; for (let k = 1; k * F0 < 23000; k++) y += Math.sin((2 * Math.PI * ((k * F0 * i) % RATE)) / RATE) / k; return y * 0.4 })
const play = (r: Rack, note: number, n = 24000) => {
  const out = new Float32Array(n)
  r.parts[0].noteOn(note, 1, 0)
  for (let i = -75; i < n / BLOCK; i++) { r.render(); if (i >= 0) out.set(r.parts[0].vOut[0][SMP], i * BLOCK) }
  return out
}
/** The loudest tone below 16 kHz that is there only because a harmonic folded back, against the note itself, in dB. */
function folded(x: Float32Array, f: number) {
  let worst = 0
  for (let k = Math.ceil(24000 / f); k * F0 < 23000; k++) {
    const at = Math.abs(k * f - RATE * Math.round((k * f) / RATE)), off = Math.abs(at / f - Math.round(at / f)) * f
    if (at < 16000 && off > 8) worst = Math.max(worst, mag(x, at))
  }
  return db(worst / mag(x, f))
}

describe('a bright recording played high', () => {
  const s = sound(saw)
  // Measured on 26 December 2026: -132, -88, -126 and -120 dB. Read straight from the recording it was -44, -41, -38 and -33.
  it.each([[12, -100], [19, -80], [24, -100], [36, -100]])('%i semitones up, nothing folds back into what can be heard well', (up, most) => {
    const f = F0 * 2 ** (up / 12)
    expect(folded(play(zoned(set([s])), 60 + up), f)).toBeLessThan(most)
    const plain = rig(ONLY)
    plain.setSample(0, { data: saw, rate: RATE, root: 0 }, true)
    expect(folded(play(plain, 60 + up), f)).toBeGreaterThan(-60)
  })
  it('loses none of its own tones below 16 kHz for it', () => {
    for (const up of [7, 12, 19, 24]) {
      const f = F0 * 2 ** (up / 12), x = play(zoned(set([s])), 60 + up), one = mag(x, f)
      for (let k = 2; k * f < 16000; k += 3) expect(Math.abs(db((mag(x, k * f) * k) / one)), `${up} ${k}`).toBeLessThan(1.5)
    }
  })
  it('that glides over three octaves changes from copy to copy without a click', () => {
    // A tone this low is the same in every copy, so gliding must sound as it does without any.
    const s = sound(sine(400000, 300)), [x, y] = [s, { ...s, levels: [s.levels[0]] }].map((q) => {
      const r = zoned(set([q]), { 'control.mode': MONO, 'control.glide': 1 }), out = new Float32Array(2520 * BLOCK)
      r.parts[0].noteOn(48, 1, 0)
      for (let i = 0; i < 2520; i++) { if (i === 20) r.parts[0].noteOn(84, 1, 0); r.render(); out.set(r.parts[0].vOut[0][SMP], i * BLOCK) }
      return out
    })
    expect(Math.abs(freq(x, 76000, 80000) - 1200)).toBeLessThan(5)
    expect(x.reduce((m, v, i) => Math.max(m, Math.abs(v - y[i])), 0)).toBeLessThan(5e-4)
  })
})
describe('the copies', () => {
  it('each hold the same sound at half the rate, in the same place, and nothing above what they can', () => {
    const low = copies(sine(20000, 1000)), high = copies(sine(20000, 20000))
    expect(low.map((x) => x.length).slice(0, 4)).toEqual([20000, 10000, 5000, 2500])
    for (let k = 1; k < 4; k++) for (let i = 100; i < low[k].length - 100; i += 7) expect(Math.abs(low[k][i] - low[0][i << k])).toBeLessThan(2e-4)
    expect(db(rms(high[1], 100, 9900))).toBeLessThan(-75)
  })
  it('take as much room again as the recording, and no more', () => {
    for (const n of [0, 1, 63, 64, 5000, 100001]) expect(copies(new Float32Array(n)).reduce((a, d) => a + d.length, 0)).toBeLessThanOrEqual(2 * n + 10)
  })
})
