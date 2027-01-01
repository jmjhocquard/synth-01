import { describe, expect, it } from 'vitest'
import type { Project } from '../../src/project/schema.ts'
import { note, pattern, rig, run } from './rigs.ts'
import { HZ, ONLY, set, sine, sound, zone, zoned } from './zoned.ts'
import { RATE, cents, freq, peak } from './util.ts'

const at = (a4?: number) => (p: Project) => { p.a4 = a4 }
const hz = (n: number, a4 = 440) => a4 * 2 ** ((n - 69) / 12)
const B = { 'mixer.a': 0, 'mixer.b': 0.7, 'oscB.fine': 0, 'oscB.position': 0 }
describe('the tuning of a project', () => {
  it.each([415, 432, 442, 466])('moves everything with a pitch: A4 at %i Hz', (a4) => {
    const osc = (p: Record<string, number>, n: number) => { const r = rig(p, '', at(a4)); r.parts[0].noteOn(n, 0.8, 0); return freq(run(r, 0.6).l, 4800) }
    for (const n of [45, 69, 93]) for (const p of [{ 'oscA.wave': 0 }, B]) expect(Math.abs(cents(osc(p, n), hz(n, a4))), `${n}`).toBeLessThan(0.2)
    expect(Math.abs(cents(osc({ 'mixer.a': 0, 'mixer.sub': 0.8 }, 69), hz(57, a4))), 'sub').toBeLessThan(1)
    // The recording is a C at the usual tuning.
    const s = sound(sine(96000)), wide = zoned(set([s]), {}, '', at(a4))
    wide.parts[0].noteOn(60, 0.8, 0)
    expect(Math.abs(cents(freq(run(wide, 0.6).l, 4800), HZ * (a4 / 440))), 'zone').toBeLessThan(0.2)
    const plain = rig(ONLY, '', at(a4))
    plain.setSample(0, { data: sine(96000), rate: RATE, root: 0 }, true)
    plain.parts[0].noteOn(60, 0.8, 0)
    expect(Math.abs(cents(freq(run(plain, 0.6).l, 4800), HZ * (a4 / 440))), 'sample').toBeLessThan(0.2)
  })
  it('leaves a drum or a slice with a key of its own as it was recorded', () => {
    const s = sound(sine(96000)), r = zoned(set([s], [zone(s, { lo: 60, hi: 60 })]), {}, '', at(432))
    r.parts[0].noteOn(60, 0.8, 0)
    expect(Math.abs(cents(freq(run(r, 0.6).l, 4800), HZ))).toBeLessThan(0.1)
  })
  it('at 440 is the same sound to the bit as none', () => {
    const song = (a4?: number) => run(rig({ 'mixer.b': 0.6, 'mixer.sub': 0.4, 'oscA.fm': 0.3 }, '', (p) => { pattern(8, [note(0, 2, 57), note(3, 2, 64)])(p); at(a4)(p) }), 0.5).l
    expect(song(440)).toEqual(song())
  })
  it('can be changed under a held note without a click', () => {
    const r = rig({ 'oscA.wave': 0 })
    r.parts[0].noteOn(69, 0.8, 0)
    const steady = run(r, 0.5).l, step = (x: Float32Array) => { let m = 0; for (let i = 1; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); return m }
    r.setArrangement({ ...r.score, a4: 466 })
    const after = run(r, 0.5).l
    expect(step(after)).toBeLessThan(step(steady.subarray(12000)) * 1.1)
    expect(Math.abs(cents(freq(after, 4800), 466))).toBeLessThan(0.2)
  })
  it('and the new DRIVE stay with an instrument that had to be rebuilt', () => {
    const edit = (p: Project) => { p.a4 = 432; p.fine = true }, drive = { 'oscA.wave': 2, 'drive.on': 1, 'drive.amount': 0.8 }
    const fresh = rig(drive, '', edit), mended = rig({ ...drive, 'mixer.sampler': 0.8 }, '', edit)
    mended.setSample(0, { data: new Float32Array(48000).fill(Number.NaN), rate: RATE, root: 0 }, true)
    mended.parts[0].noteOn(60, 0.8, 0)
    run(mended, 0.1)
    mended.setSample(0, null, true)
    run(mended, 0.2)
    for (const r of [fresh, mended]) r.parts[0].noteOn(84, 0.8, 0)
    const a = run(fresh, 0.8).l, b = run(mended, 0.8).l
    expect(Math.abs(cents(freq(b, 9600), hz(84, 432)))).toBeLessThan(0.5)
    expect(peak(b.subarray(9600))).toBeCloseTo(peak(a.subarray(9600)), 2)
    expect(mended.parts[0].drive.fine).toBe(true)
  })
})
