import { describe, expect, it } from 'vitest'
import { BLOCK, Rng } from '../../src/dsp/math.ts'
import type { Rack } from '../../src/dsp/rack.ts'
import type { Played } from '../../src/dsp/zones.ts'
import { OUTPUTS } from '../../src/spec/instrument.ts'
import { set as turn } from './rigs.ts'
import { RATE, db, peak, rms } from './util.ts'
import { GRAINS, set, sine, sound, wave, zone, zoned } from './zoned.ts'

const OUT = OUTPUTS.find((o) => o.id === 'grains.out')!.index
const g = new Rng(5), noise = wave(96000, () => g.bi() * 0.5)
const cloud = (r: Rack, note: number, seconds: number, each: (i: number) => void = () => {}) => {
  const n = Math.ceil((seconds * RATE) / BLOCK), out = new Float32Array(n * BLOCK)
  r.parts[0].noteOn(note, 1, 0)
  for (let i = 0; i < n; i++) { each(i); r.render(); if (r.parts[0].active[0]) out.set(r.parts[0].vOut[0][OUT], i * BLOCK) }
  return out
}
const of = (s: ReturnType<typeof sound>, z: Partial<Played>, params: Record<string, number>) => zoned(set([s], [zone(s, z)]), { ...GRAINS, 'mixer.sampler': 0, ...params })

describe('grains of a zone', () => {
  it('stay in their stretch, wherever they are sent and however high they play', () => {
    const d = noise.slice()
    d.fill(0, 30000, 34000)
    const s = sound(d)
    for (const reverse of [false, true]) for (const n of [36, 60, 67, 84, 96]) for (const size of [0.01, 0.5]) for (const position of [0, 1]) {
      const r = of(s, { from: 30000, to: 34000, reverse }, { 'grains.spray': 1, 'grains.scatter': 1, 'grains.density': 40, 'grains.size': size, 'grains.position': position })
      expect(peak(cloud(r, n, 0.25)), `${reverse} ${n} ${size} ${position}`).toBe(0)
    }
    expect(peak(cloud(of(s, { from: 30000, to: 34200 }, { 'grains.spray': 1, 'grains.density': 40 }), 60, 0.5))).toBeGreaterThan(0.001)
  })
  it('read in the direction of the zone, and POSITION runs that way too', () => {
    const s = sound(noise), read = (reverse: boolean, position: number) => {
      const r = of(s, { from: 20000, to: 70000, reverse }, { 'grains.spray': 0, 'grains.size': 0.5, 'grains.density': 1, 'grains.position': position }), at: number[] = [], now = new Float32Array(2)
      cloud(r, 60, 0.3, () => { r.parts[0].reads(now, 0); at.push(now[1]) })
      return at.filter((x) => x >= 0)
    }
    const on = read(false, 0), back = read(true, 0)
    expect(on[0]).toBeLessThan(20200)
    expect(on.at(-1)! - on[0]).toBeGreaterThan(5000)
    expect(back[0]).toBeGreaterThan(69800)
    expect(back.at(-1)! - back[0]).toBeLessThan(-5000)
  })
  it('keep their level once they overlap, however many and long they are, and never stumble', () => {
    const s = sound(noise), all: number[] = []
    for (const size of [0.05, 0.15, 0.5]) for (const density of [10, 30, 60]) if (size * density > 1.5) all.push(db(rms(cloud(of(s, {}, { 'grains.size': size, 'grains.density': density, 'grains.spray': 0.5 }), 60, 3), 24000)))
    // Measured: -15.1 to -14.7 dB.
    expect(all.length).toBe(6)
    expect(Math.max(...all) - Math.min(...all)).toBeLessThan(1.5)
  })
  it('begin and end without a click, also in a zone shorter than they are, and when the zone moves', () => {
    const s = sound(sine(96000, 300)), third = (x: Float32Array) => { let m = 0; for (let i = 3; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - 3 * x[i - 1] + 3 * x[i - 2] - x[i - 3])); return m }
    const wide = third(cloud(of(s, {}, { 'grains.spray': 1, 'grains.density': 60 }), 60, 1))
    expect(wide).toBeLessThan(0.001)
    const r = of(s, {}, { 'grains.spray': 1, 'grains.density': 60 })
    expect(third(cloud(r, 60, 1, (i) => { if (i % 40 === 0) r.setZones(0, set([s], [zone(s, { from: i * 20, to: i * 20 + 9000 })])) }))).toBeLessThan(0.001)
    // A new gain comes as a ramp: a corner where it begins, so it is held to the step a click would make.
    const q = of(s, {}, { 'grains.spray': 1, 'grains.density': 60 }), step = (x: Float32Array) => x.reduce((m, y, i) => (i ? Math.max(m, Math.abs(y - x[i - 1])) : 0), 0)
    const louder = cloud(q, 60, 1, (i) => { if (i % 40 === 0) q.setZones(0, set([s], [zone(s, { gain: i % 80 ? -6 : 0 })])) })
    expect(step(louder)).toBeLessThan(0.03)
    // Turning round inside a wave makes a corner there, but no step.
    const short = cloud(of(s, { from: 1000, to: 1400 }, { 'grains.size': 0.5, 'grains.density': 20 }), 60, 1)
    expect(step(short)).toBeLessThan(0.06)
  })
  it('stay finite and in bounds with any zone and any setting', () => {
    const x = new Rng(77), s = sound(noise)
    for (let k = 0; k < 60; k++) {
      const from = Math.floor(x.next() * 95000), r = of(s, { from, to: from + 16 + Math.floor(x.next() ** 3 * 60000), reverse: x.next() > 0.5, root: Math.floor(x.next() * 128), tune: x.bi() * 100 }, { 'grains.size': 0.01 + x.next() * 0.49, 'grains.density': 1 + x.next() * 59, 'grains.spray': x.next(), 'grains.scatter': x.next(), 'grains.position': x.next() })
      const y = cloud(r, Math.floor(x.next() * 128), 0.1, (i) => { if (i === 60) turn(r, 'grains.position', x.next()) })
      expect(y.every(Number.isFinite) && peak(y) < 4, `${k}`).toBe(true)
    }
  })
})
