import { describe, expect, it } from 'vitest'
import { exp2, sin1, softClip, tanApprox } from '../../src/dsp/math.ts'
import { builtinSample } from '../../src/dsp/samples.ts'
import { PARAMS, mustParam } from '../../src/spec/instrument.ts'
import { PLAIN, RATE, cents, db, freq, mag, peak, rig, rms, run } from './util.ts'

const hz = (n: number) => 440 * 2 ** ((n - 69) / 12)

describe('approximations', () => {
  it('stay inside their stated error', () => {
    for (let x = -20; x < 20; x += 0.0137) expect(Math.abs(exp2(x) / 2 ** x - 1)).toBeLessThan(2e-8)
    for (let x = 0; x <= 1.45; x += 0.003) expect(Math.abs(tanApprox(x) - Math.tan(x))).toBeLessThan(0.002 * Math.tan(x) + 1e-9)
    for (let x = -3; x < 3; x += 0.0071) expect(Math.abs(sin1(x) - Math.sin(2 * Math.PI * x))).toBeLessThan(1e-6)
    expect(softClip(50)).toBe(1)
    expect(softClip(-50)).toBe(-1)
  })
})

describe('oscillators', () => {
  for (const wave of [0, 1, 2, 3]) {
    it(`oscillator A wave ${wave} is in tune across the keyboard`, () => {
      for (const n of [36, 57, 84, 100]) {
        const r = rig(undefined, { ...PLAIN, 'oscA.wave': wave })
        r.parts[0].noteOn(n, 1, 0)
        expect(Math.abs(cents(freq(run(r, 0.4).l, 4800), hz(n)))).toBeLessThan(0.1)
      }
    })
  }
  it('saw harmonics fall as 1/n and pulse has no even harmonics', () => {
    const r = rig(undefined, { ...PLAIN, 'oscA.wave': 2 })
    r.parts[0].noteOn(48, 1, 0)
    const x = run(r, 0.6).l, f = hz(48), a = mag(x, f, 9600)
    for (const h of [2, 3, 5, 8]) expect(db(mag(x, f * h, 9600) / a)).toBeCloseTo(db(1 / h), 0)
    const q = rig(undefined, { ...PLAIN, 'oscA.wave': 3 })
    q.parts[0].noteOn(48, 1, 0)
    const y = run(q, 0.6).l
    expect(db(mag(y, 2 * f, 9600) / mag(y, f, 9600))).toBeLessThan(-60)
  })
  it('does not alias at the top of the keyboard', () => {
    const r = rig(undefined, { ...PLAIN, 'oscA.wave': 2 })
    r.parts[0].noteOn(103, 1, 0)
    const x = run(r, 0.6).l, f = hz(103), a = mag(x, f, 9600)
    for (let h = Math.ceil(24000 / f); h < 40; h++) {
      const fold = Math.abs(((h * f + 24000) % 48000) - 24000)
      if (Math.abs(fold / f - Math.round(fold / f)) > 0.03 && fold > 40) expect(db(mag(x, fold, 9600) / a)).toBeLessThan(-85)
    }
  })
  it('sub sits one and two octaves down', () => {
    for (const [mode, div] of [[0, 2], [1, 2], [2, 4]]) {
      const r = rig(undefined, { ...PLAIN, 'mixer.a': 0, 'mixer.sub': 0.8, 'oscA.sub': mode })
      r.parts[0].noteOn(72, 1, 0)
      expect(Math.abs(cents(freq(run(r, 0.4).l, 4800), hz(72) / div))).toBeLessThan(1)
    }
  })
  it('every wavetable is in tune, audible and different across its scan', () => {
    for (let t = 0; t < 6; t++) {
      const spectra = [0, 1].map((pos) => {
        const r = rig(undefined, { ...PLAIN, 'mixer.a': 0, 'mixer.b': 0.7, 'oscB.table': t, 'oscB.position': pos, 'oscB.fine': 0 })
        r.parts[0].noteOn(48, 1, 0)
        const x = run(r, 0.4).l
        expect(rms(x, 9600)).toBeGreaterThan(0.02)
        return [1, 2, 3, 4, 5, 6, 8].map((h) => mag(x, hz(48) * h, 4800) / rms(x, 4800))
      })
      expect(Math.max(...spectra[0].map((v, i) => Math.abs(v - spectra[1][i])))).toBeGreaterThan(0.1)
    }
  })
  it('hard sync locks B to the pitch of A', () => {
    const r = rig(undefined, { ...PLAIN, 'mixer.a': 0, 'mixer.b': 0.7, 'oscB.sync': 1, 'oscB.tune': 7, 'oscB.fine': 0, 'oscB.table': 2 })
    r.parts[0].noteOn(48, 1, 0)
    const x = run(r, 0.5).l
    const on = [1, 2, 3].reduce((s, h) => s + mag(x, hz(48) * h, 9600), 0)
    expect(on).toBeGreaterThan(4 * mag(x, hz(48) * 1.4983, 9600))
  })
  it('FM adds sidebands at the modulator spacing', () => {
    const r = rig(undefined, { ...PLAIN, 'oscA.wave': 0, 'oscA.fm': 0.5, 'oscB.table': 0, 'oscB.position': 0, 'oscB.octave': 3, 'oscB.fine': 0 })
    r.parts[0].noteOn(48, 1, 0)
    const x = run(r, 0.5).l
    expect(db(mag(x, 3 * hz(48), 9600) / rms(x, 9600))).toBeGreaterThan(-20)
  })
})

describe('noise', () => {
  it('has the slope of its colour', () => {
    const slope = [0, 1, 2].map((c) => {
      const r = rig(undefined, { ...PLAIN, 'mixer.a': 0, 'mixer.noise': 1, 'noise.color': c })
      r.parts[0].noteOn(60, 1, 0)
      const x = run(r, 4).l
      const band = (f: number) => { let s = 0; for (let i = 0; i < 24; i++) s += mag(x, f * (0.8 + i * 0.0174), 9600, 65536) ** 2; return 10 * Math.log10(s) }
      return (band(4000) - band(250)) / 4
    })
    expect(Math.abs(slope[0])).toBeLessThan(1)
    expect(slope[1]).toBeGreaterThan(-4.3)
    expect(slope[1]).toBeLessThan(-1.7)
    expect(slope[2]).toBeGreaterThan(-7.5)
    expect(slope[2]).toBeLessThan(-4.5)
  })
})

describe('filter', () => {
  const response = (mode: number, f: number, extra = {}) => {
    const n = 69 + 12 * Math.log2(f / 440)
    const r = rig(undefined, { ...PLAIN, 'oscA.wave': 0, 'filter.mode': mode, 'filter.cutoff': 1000, ...extra })
    r.parts[0].noteOn(Math.round(n), 1, 0)
    return db(rms(run(r, 0.5).l, 9600))
  }
  it('rolls off at 24 and 12 dB per octave', () => {
    expect(response(0, 4186) - response(0, 8372)).toBeGreaterThan(22)
    const s = response(1, 4186) - response(1, 8372)
    expect(s).toBeGreaterThan(11)
    expect(s).toBeLessThan(18)
    expect(response(0, 131) - response(0, 262)).toBeCloseTo(0, 0)
  })
  it('high, band and notch pass and reject the right places', () => {
    expect(response(3, 4186) - response(3, 131)).toBeGreaterThan(30)
    expect(response(2, 1047)).toBeGreaterThan(response(2, 131) + 10)
    expect(response(4, 131)).toBeGreaterThan(response(4, 988) + 15)
  })
  it('sings at its cutoff at full resonance and stays bounded', () => {
    const r = rig(undefined, { ...PLAIN, 'mixer.a': 0, 'mixer.noise': 0.05, 'filter.res': 1, 'filter.cutoff': 880 })
    r.parts[0].noteOn(69, 1, 0)
    const x = run(r, 2).l
    expect(Math.abs(cents(freq(x, 48000), 880))).toBeLessThan(15)
    expect(peak(x)).toBeLessThan(0.9)
    expect(rms(x, 48000)).toBeGreaterThan(0.05)
  })
  it('survives extreme modulation', () => {
    const r = rig((p) => {
      p.parts[0].cables = [{ id: 'x', from: 'oscA.out', to: 'filter.cv', amount: 1, color: 0 }]
    }, { 'filter.res': 1, 'filter.drive': 1, 'filter.env': 1, 'filter.cutoff': 18000, 'mixer.a': 1 })
    for (const n of [24, 60, 96, 108]) r.parts[0].noteOn(n, 1, 0)
    const { l } = run(r, 1)
    expect(l.every(Number.isFinite)).toBe(true)
    expect(rms(l)).toBeGreaterThan(0.001)
  })
})

describe('envelopes', () => {
  const probe = (params: Record<string, number>, hold: number, after: number) => {
    const r = rig(undefined, { ...PLAIN, 'oscA.wave': 0, ...params })
    r.probe = 0
    r.parts[0].noteOn(60, 1, 0)
    const read = (s: number) => { const o: number[] = []; for (let i = 0; i < (s * RATE) / 32; i++) { r.render(); o.push(r.parts[0].vOut[0][17][31]) } return o }
    return { r, read, hold, after }
  }
  it('hits the attack, decay, sustain and release times', async () => {
    const { outputById } = await import('../../src/spec/instrument.ts')
    const ix = outputById.get('env2.out')!.index
    const { r } = probe({ 'env2.attack': 0.1, 'env2.decay': 0.4, 'env2.sustain': 0.5, 'env2.release': 0.3 }, 0, 0)
    const read = (s: number) => { const o: number[] = []; for (let i = 0; i < Math.round((s * RATE) / 32); i++) { r.render(); o.push(r.parts[0].vOut[0][ix][31]) } return o }
    const up = read(1)
    const top = up.findIndex((v) => v >= 0.999)
    expect((top * 32) / RATE).toBeCloseTo(0.1, 2)
    expect(up[top + Math.round((0.4 * RATE) / 32)]).toBeCloseTo(0.505, 2)
    r.parts[0].noteOff(60, 0)
    const down = read(0.3)
    expect(down.at(-1)!).toBeLessThan(0.0055)
    expect(down.at(-1)!).toBeGreaterThan(0.0045)
  })
  it('starts and retriggers without a click', () => {
    const r = rig(undefined, { ...PLAIN, 'oscA.wave': 0, 'control.mode': 0, 'env2.attack': 0.02 })
    r.parts[0].noteOn(60, 1, 0)
    const { l } = run(r, 0.3)
    r.parts[0].noteOn(60, 1, 1)
    const b = run(r, 0.3).l
    const step = (x: Float32Array) => x.reduce((m, v, i) => (i ? Math.max(m, Math.abs(v - x[i - 1])) : 0), 0)
    expect(step(b)).toBeLessThan(step(l) * 1.5)
  })
})

describe('sampler and grains', () => {
  it('plays a sample at pitch in every mode', () => {
    for (const mode of [0, 1, 2, 3]) {
      const r = rig(undefined, { ...PLAIN, 'mixer.a': 0, 'mixer.sampler': 1, 'sampler.mode': mode })
      const data = new Float32Array(48000)
      for (let i = 0; i < data.length; i++) data[i] = Math.sin((2 * Math.PI * 261.6256 * i) / 48000)
      r.setSample(0, { data, rate: 48000, root: 0 }, true)
      r.parts[0].noteOn(67, 1, 0)
      const x = run(r, mode === 0 || mode === 3 ? 0.5 : 2).l
      expect(Math.abs(cents(freq(x, 4800, 20000), hz(67)))).toBeLessThan(2)
      if (mode === 1 || mode === 2) expect(rms(x, 80000)).toBeGreaterThan(0.05)
    }
  })
  it('one-shot ends in silence', () => {
    const r = rig(undefined, { ...PLAIN, 'mixer.a': 0, 'mixer.sampler': 1 })
    r.setSample(0, { data: Float32Array.from({ length: 4800 }, (_, i) => 0.5 * Math.sin(i / 10)), rate: 48000, root: 0 }, true)
    r.parts[0].noteOn(60, 1, 0)
    expect(rms(run(r, 0.4).l, 9600)).toBeLessThan(1e-5)
  })
  it('kit keys pick different hits', () => {
    const e = [60, 62, 66].map((n) => {
      const r = rig(undefined, { ...PLAIN, 'mixer.a': 0, 'mixer.sampler': 1 })
      r.setSample(0, builtinSample(4), true)
      r.parts[0].noteOn(n, 1, 0)
      const x = run(r, 0.1).l
      return mag(x, 60, 0) / (mag(x, 9000, 0) + 1e-6)
    })
    expect(e[0]).toBeGreaterThan(e[1] * 5)
    expect(e[1]).toBeGreaterThan(e[2])
  })
  it('the grain cloud sustains beyond the sample and follows pitch', () => {
    // Grains overlap with random phase, so one long window can cancel by chance: average the power of short ones.
    const strength = (x: Float32Array, f: number) => {
      const at = Array.from({ length: 29 }, (_, i) => mag(x, f, RATE + i * 8192, 8192) ** 2)
      return Math.sqrt(at.reduce((p, q) => p + q, 0) / at.length)
    }
    for (const n of [48, 72]) {
      const r = rig(undefined, { ...PLAIN, 'mixer.a': 0, 'mixer.grains': 1, 'grains.size': 0.2, 'grains.spray': 0.1 })
      r.setSample(0, builtinSample(1), true)
      r.parts[0].noteOn(n, 1, 0)
      const x = run(r, 6).l
      expect(rms(x, 5 * RATE)).toBeGreaterThan(0.01)
      expect(strength(x, hz(n))).toBeGreaterThan(0.004)
      expect(strength(x, hz(n + 6))).toBeLessThan(0.0004)
    }
  })
  it('built-in samples are clean', () => {
    for (let i = 0; i < 5; i++) {
      const s = builtinSample(i)!
      const p = peak(s.data)
      expect(p).toBeGreaterThan(0.5)
      expect(p).toBeLessThanOrEqual(1)
      expect(Math.abs(s.data[s.data.length - 1])).toBeLessThan(0.01)
    }
  })
})

describe('every parameter', () => {
  it('runs at both extremes without NaN', () => {
    const fx = { 'drive.on': 1, 'phaser.on': 1, 'chorus.on': 1, 'delay.on': 1, 'reverb.on': 1 }
    const all = { 'mixer.a': 0.5, 'mixer.b': 0.5, 'mixer.sub': 0.4, 'mixer.noise': 0.3, 'mixer.sampler': 0.4, 'mixer.grains': 0.4 }
    for (const p of PARAMS) for (const v of [p.min, p.max]) {
      const r = rig(undefined, { ...fx, ...all, [p.id]: v })
      r.setSample(0, builtinSample(0), true)
      r.parts[0].noteOn(60, 0.9, 0)
      const { l } = run(r, 0.03)
      if (!l.every((x) => Number.isFinite(x) && Math.abs(x) <= 0.8911)) throw new Error(`${p.id} = ${v}`)
    }
    expect(mustParam('filter.res').max).toBe(1)
  })
})
