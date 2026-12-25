/** One test or more for every finding of the sound review, plus the failures found while fixing them. See docs/REVIEWS.md. */
import { describe, expect, it } from 'vitest'
import { BLOCK } from '../../src/dsp/math.ts'
import { mustParam } from '../../src/spec/instrument.ts'
import { LEGATO, MONO, POLY, UNISON, hz, inharmonic, jump, pitchOut, rig, run, set, wire } from './rigs.ts'
import { RATE, db, peak, rms } from './util.ts'

describe('levels, tuning and position', () => {
  // Finding 5.
  it.each(['drive', 'phaser', 'chorus', 'delay', 'reverb'])('the MIX of %s changes nothing while it is off', (fx) => {
    const level = (mix: number) => { const r = rig({ [`${fx}.on`]: 0, [`${fx}.mix`]: mix }); r.parts[0].noteOn(60, 0.8, 0); run(r, 0.2); return rms(run(r, 0.3).l) }
    expect(Math.abs(db(level(1) / level(0)))).toBeLessThan(0.05)
  })
  // Finding 6.
  it('FM on a saw, a pulse and the wavetables stays on the harmonic series', () => {
    for (const [osc, wave] of [['A', 2], ['A', 3], ['B', 0]] as const) for (const n of [48, 60, 72]) for (const fm of [0.35, 0.7]) {
      const p: Record<string, number> = osc === 'A'
        ? { 'oscB.fine': 0, 'oscB.position': 0, 'oscA.wave': wave, 'oscA.fm': fm }
        : { 'mixer.a': 0, 'mixer.b': 0.7, 'oscA.wave': 0, 'oscB.fine': 0, 'oscB.position': 1, 'oscB.fm': fm }
      const r = rig(p, osc === 'B' ? 'oscA.out>oscB.fm' : '')
      r.parts[0].noteOn(n, 0.8, 0)
      expect(inharmonic(run(r, 0.95).l, 9600, hz(n)), `${osc} ${wave} note ${n} fm ${fm}`).toBeLessThan(-55)
    }
  })
  // Finding 7.
  it('FM leaves no DC offset', () => {
    for (const fm of [0.25, 0.42, 0.7, 1]) for (const n of [36, 48, 60]) {
      const r = rig({ 'oscA.wave': 0, 'oscA.fm': fm, 'oscB.position': 0, 'oscB.fine': 0 })
      r.parts[0].noteOn(n, 0.8, 0)
      run(r, 0.3)
      const x = run(r, 1).l
      expect(db(Math.abs(x.reduce((a, b) => a + b, 0) / x.length) / rms(x)), `fm ${fm} note ${n}`).toBeLessThan(-40)
    }
  })
  // Finding 9.
  it('single notes are centred over time, and centred at once with one voice', () => {
    const balance = (mode: number, notes: number) => {
      const r = rig({ 'control.mode': mode, 'vca.spread': 1 })
      let l = 0, rr = 0
      for (let i = 0; i < notes; i++) {
        r.parts[0].noteOn(60 + i, 0.8, 0)
        const x = run(r, 0.2)
        l += rms(x.l) ** 2; rr += rms(x.r) ** 2
        r.parts[0].noteOff(60 + i, 0)
        run(r, 0.3)
      }
      return Math.abs(10 * Math.log10(rr / l))
    }
    expect(balance(MONO, 1)).toBeLessThan(0.1)
    expect(balance(LEGATO, 1)).toBeLessThan(0.1)
    expect(balance(UNISON, 1)).toBeLessThan(0.6)
    expect(balance(POLY, 2)).toBeLessThan(0.1)
    expect(balance(POLY, 1)).toBeGreaterThan(1)
  })
  // Finding 11.
  it('glide takes the time it shows, for every voice of a chord and a stack', () => {
    for (const g of [0.1, 0.25, 0.5, 1]) {
      const r = rig({ 'control.mode': LEGATO, 'control.glide': g })
      r.parts[0].noteOn(48, 0.8, 0); run(r, 0.1); r.parts[0].noteOn(60, 0.8, 0)
      let t = 0
      while (r.parts[0].vOut[0][pitchOut][BLOCK - 1] < -0.01 && t < 5) { r.render(); t += BLOCK / RATE }
      expect(t / g).toBeGreaterThan(0.9)
      expect(t / g).toBeLessThan(1.1)
    }
    for (const [mode, notes] of [[POLY, [72, 76, 79]], [UNISON, [72]]] as const) {
      const r = rig({ 'control.mode': mode, 'control.glide': 0.5, 'control.detune': 0 }), p = r.parts[0]
      p.noteOn(48, 0.8, 0); run(r, 0.3); p.noteOff(48, 0); run(r, 0.5)
      for (const n of notes) p.noteOn(n, 0.8, 0)
      run(r, 0.005)
      for (let v = 0; v < 8; v++) if (p.active[v]) expect(p.vOut[v][pitchOut][BLOCK - 1] * 12, `mode ${mode} voice ${v}`).toBeLessThan(-8)
    }
  })
  // Finding 13.
  it('filter drive and hard sync stay clean on high notes', () => {
    const at = (p: Record<string, number>, n: number, cables = '') => { const r = rig(p, cables); r.parts[0].noteOn(n, 0.8, 0); return inharmonic(run(r, 0.9).l, 7200, hz(n)) }
    const sync = { 'mixer.a': 0, 'mixer.b': 0.7, 'oscB.fine': 0, 'oscB.position': 1, 'oscB.tune': 7, 'oscB.sync': 1 }
    expect(at({ 'filter.drive': 1 }, 72), 'full drive C5').toBeLessThan(-40)
    expect(at({ 'filter.drive': 0.5 }, 72), 'half drive C5').toBeLessThan(-55)
    expect(at({ 'filter.drive': 0.5 }, 96), 'half drive C7').toBeLessThan(-45)
    for (const [n, limit] of [[36, -60], [72, -50], [96, -40]]) {
      expect(at(sync, n), `B sync note ${n}`).toBeLessThan(limit)
      expect(at({ 'oscB.fine': 0, 'oscB.position': 0, 'oscA.wave': 2, 'oscA.tune': 7 }, n, 'oscB.out>oscA.sync'), `A sync note ${n}`).toBeLessThan(limit)
    }
  })
  // Finding 15.
  it.each([40, 50, 60, 120])('a one-bar echo lasts one bar at %i BPM', (tempo) => {
    const d = mustParam('delay.time')
    const r = rig({ 'env2.sustain': 0, 'env2.decay': 0.01, 'delay.on': 1, 'delay.time': d.max, 'delay.sync': 1, 'delay.mix': 1, 'delay.feedback': 0.3 }, '', (p) => { p.tempo = tempo })
    run(r, 0.1)
    r.parts[0].noteOn(72, 1, 0)
    const x = run(r, 240 / tempo + 0.5).l
    let i = 9600
    while (i < x.length && Math.abs(x[i]) < 0.01) i++
    expect(i / RATE).toBeCloseTo(240 / tempo, 1)
  })
})

describe('nothing clicks', () => {
  // An undisturbed note measures below 0.001 with the same yardstick.
  it('a change of velocity on a sounding voice', () => {
    for (const [mode, vel] of [[MONO, 0.5], [LEGATO, 0.5], [LEGATO, 1]]) expect(jump({ 'control.mode': mode, 'vca.velocity': vel }, '', (r) => r.parts[0].noteOn(48, 0.1, 0)), `mode ${mode} vel ${vel}`).toBeLessThan(0.02)
  })
  it('a stolen voice, with velocity and spread', () => {
    expect(jump({ 'vca.velocity': 1, 'vca.spread': 1 }, '', (r) => r.parts[0].noteOn(48, 0.2, 0), [48, 49, 50, 51, 52, 53, 54, 55])).toBeLessThan(0.02)
  })
  it.each([
    ['filter Low 24 to High', { 'filter.cutoff': 300 }, 'filter.mode', 3],
    ['filter Low 24 to Band', { 'filter.cutoff': 300 }, 'filter.mode', 2],
    ['filter High to Low 24', { 'filter.cutoff': 300, 'filter.mode': 3 }, 'filter.mode', 0],
    ['oscillator A sine to saw', { 'filter.cutoff': 2000 }, 'oscA.wave', 2],
    ['oscillator A sine to triangle', {}, 'oscA.wave', 1],
    ['sub sine to square', { 'mixer.a': 0, 'mixer.sub': 0.7, 'filter.cutoff': 2000 }, 'oscA.sub', 1],
    ['oscillator B table', { 'mixer.a': 0, 'mixer.b': 0.7, 'oscB.table': 5, 'oscB.position': 0, 'filter.cutoff': 2000 }, 'oscB.table', 1],
  ] as [string, Record<string, number>, string, number][])('%s', (_name, params, key, value) => {
    expect(jump(params, '', (r) => set(r, key, value))).toBeLessThan(0.03)
  })
  it('cable amounts and the mod wheel', () => {
    expect(jump({}, 'filter.out>vca.in', (r) => r.parts[0].setCables({ cables: wire('filter.out>vca.in*0') }))).toBeLessThan(0.02)
    expect(jump({}, 'filter.out>vca.in', (r) => r.parts[0].setCables({ cables: wire('filter.out>vca.in*0.9') }))).toBeLessThan(0.02)
    expect(jump({}, 'control.mod>vca.am', (r) => { r.parts[0].wheel = 1 })).toBeLessThan(0.02)
  })
  it('a retriggered or stolen sample', () => {
    const p = { 'mixer.a': 0, 'mixer.sampler': 0.8 }
    expect(jump({ ...p, 'control.mode': MONO }, '', (r) => r.parts[0].noteOn(50, 0.8, 0), [48], 1)).toBeLessThan(0.02)
    expect(jump(p, '', (r) => r.parts[0].noteOn(60, 0.8, 0), [48, 49, 50, 51, 52, 53, 54, 55], 1)).toBeLessThan(0.02)
  })
  it('the DRIVE knob turned in silence', () => {
    const r = rig({ 'drive.on': 1, 'drive.amount': 0, 'drive.mix': 1 })
    run(r, 0.2)
    set(r, 'drive.amount', 1)
    expect(db(peak(run(r, 0.5).l))).toBeLessThan(-50)
  })
})

describe('bad numbers', () => {
  it('a broken sample cannot silence the part for good', () => {
    const r = rig({ 'mixer.sampler': 0.8, 'delay.on': 1, 'delay.mix': 0.5, 'delay.feedback': 0.9, 'reverb.on': 1 }), p = r.parts[0]
    r.setSample(0, { data: new Float32Array(48000).fill(Number.NaN), rate: RATE, root: 0 }, true)
    p.noteOn(60, 0.8, 0)
    for (const x of [run(r, 0.1).l, r.L]) expect(x.every(Number.isFinite)).toBe(true)
    r.setSample(0, null, true)
    p.noteOn(64, 0.8, 0)
    expect(peak(run(r, 0.3).l)).toBeGreaterThan(0.05)
  })
  it('a number gone bad in a sounding note silences neither that part nor the others for good', () => {
    const r = rig({ 'mixer.sampler': 0.8 }), p = r.parts[0]
    p.noteOn(60, 0.8, 0)
    expect(peak(run(r, 0.2).l)).toBeGreaterThan(0.05)
    r.setSample(0, { data: new Float32Array(48000).fill(Number.NaN), rate: RATE, root: 0 }, true)
    p.noteOn(64, 0.8, 0)
    expect(run(r, 0.2).l.every(Number.isFinite)).toBe(true)
    r.setSample(0, null, true)
    p.noteOn(67, 0.8, 0)
    expect(peak(run(r, 0.3).l)).toBeGreaterThan(0.05)
  })
})
