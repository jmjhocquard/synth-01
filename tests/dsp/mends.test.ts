/** Findings of the review of the joined version: loops that died or never ended, clicks, memory that stayed, and exports that were cut. */
import { describe, expect, it } from 'vitest'
import { renderJob, tailOf } from '../../src/audio/render.ts'
import { ringOf } from '../../src/audio/ring.ts'
import { BLOCK } from '../../src/dsp/math.ts'
import { Rack } from '../../src/dsp/rack.ts'
import type { Played } from '../../src/dsp/zones.ts'
import { type Project, newProject } from '../../src/project/schema.ts'
import { forceOf } from '../../src/sampling/force.ts'
import { note, pattern, rig, run, set as turn } from './rigs.ts'
import { peak } from './util.ts'
import { GRAINS, ONLY, set, sine, sound, wave, zone, zoned } from './zoned.ts'

const step = (x: Float32Array) => x.reduce((m, v, i) => (i ? Math.max(m, Math.abs(v - x[i - 1])) : 0), 0)
/** Whether something can still be reached from an object, and so stays in memory. */
function holds(from: object, what: object): boolean {
  const seen = new Set<unknown>(), left: unknown[] = [from]
  while (left.length) {
    const x = left.pop()
    if (x === what) return true
    if (!x || typeof x !== 'object' || seen.has(x) || ArrayBuffer.isView(x)) continue
    seen.add(x)
    left.push(...(x instanceof Map ? [...x.keys(), ...x.values()] : x instanceof Set ? x : Object.values(x)))
  }
  return false
}

describe('a loop under a held key', () => {
  it.each([[1, 0], [2, 0], [1, 0.2]])('goes on when its zone is edited, also with LENGTH at half: mode %i, start %f', (mode, start) => {
    const s = sound(sine(24000)), z = zone(s), r = zoned(set([s]), { 'sampler.mode': mode, 'sampler.length': 0.5, 'sampler.start': start })
    r.liveOn(0, 60, 0.8)
    run(r, 0.2)
    for (let k = 0; k < 60; k++) {
      r.setZones(0, { pick: 'turn', zones: [{ ...z, gain: -(k % 3) }] })
      expect(peak(run(r, 0.02).l), `edit ${k}`).toBeGreaterThan(0.05)
    }
  })
  it.each([
    ['round', 10000, 10800, 0.02], ['round', 10000, 20000, 0.3], ['back and forth', 0, 24000, 0.5], ['back and forth', 0, 9600, 0.1],
  ] as const)('lets go when the zone plays to its end, however long the crossfade: %s, %i to %i, %f s', (way, from, to, fade) => {
    const s = sound(sine(24000)), z = zone(s, { whole: true, loop: { from, to, fade, way } }), top = step(run((() => { const r = zoned(set([s])); r.liveOn(0, 72, 0.8); return r })(), 0.1).l)
    for (const n of [55, 60, 67, 72]) {
      const r = zoned(set([s], [z]))
      r.liveOn(0, n, 0.8)
      run(r, 0.8)
      r.liveOff(0, n)
      const x = run(r, 2).l
      expect([r.parts[0].voiceCount, peak(x.subarray(-4800))], `${n}`).toEqual([0, 0])
      expect(step(x), `${n}`).toBeLessThan(top * 1.3)
    }
  })
})
describe('a beginning moved past the place that sounds', () => {
  it('comes up again without a click', () => {
    // Not on the root note, where every place is a whole frame.
    for (let q = 0; q < 20; q++) {
      const s = sound(sine(96000, 60)), r = zoned(set([s]))
      r.liveOn(0, 67, 0.8)
      const before = run(r, 0.2).l
      r.setZones(0, { pick: 'turn', zones: [zone(s, { from: 40000 + q * 41 })] })
      // The review found 0.35 of the peak.
      expect(step(Float32Array.of(before[before.length - 1], ...run(r, 0.05).l)), `${q}`).toBeLessThan(0.03 * peak(before))
    }
  })
})
describe('size and density of grains', () => {
  it.each(['zone', 'sample'])('move without crackling: %s', (what) => {
    for (const [k, a, b] of [['grains.size', 0.05, 0.2], ['grains.density', 10, 60]] as const) {
      const flat = wave(96000, () => 0.5), knobs = { ...GRAINS, 'grains.density': 40, 'grains.size': 0.2, 'grains.spray': 0, [k]: a }, cable = 'grains.out>master.in'
      const r = what === 'zone' ? zoned(set([sound(flat)]), knobs, cable) : rig(knobs, cable)
      if (what === 'sample') r.setSample(0, { data: flat, rate: 48000, root: 0 }, true)
      r.liveOn(0, 60, 0.8)
      run(r, 1)
      turn(r, k, b)
      const x = run(r, 0.05).l
      // The review found 0.08 and 0.11.
      expect(step(x) / peak(x), k).toBeLessThan(0.01)
    }
  })
})
describe('a recording that is taken away', () => {
  it.each([['sampler', {}], ['grains', GRAINS]])('leaves the memory once the voices that played it are over: %s', (_, params) => {
    for (const other of [false, true]) {
      const a = sound(sine(9600), 1), b = sound(sine(3000), 2), r = zoned(set([a]), params)
      for (const n of [60, 64]) r.liveOn(0, n, 0.8)
      run(r, 0.3)
      expect(holds(r, a.levels[0])).toBe(true)
      r.addSounds([b])
      r.setZones(0, other ? { pick: 'turn', zones: [zone(b, { id: 5 })] } : null)
      r.dropSounds([1])
      for (const n of [60, 64]) r.liveOff(0, n)
      run(r, 4)
      expect(holds(r, a.levels[0]), other ? 'other zones' : 'none').toBe(false)
    }
  })
})
describe('layers by force', () => {
  it.each([['in hundredths, as before', [0, 0.49], [0.5, 1]], ['in steps of the keyboard', forceOf(1, 63), forceOf(64, 127)]] as [string, [number, number], [number, number]][])('leave no touch silent: %s', (_, soft, hard) => {
    const a = sound(sine(9600, 300)), b = sound(sine(9600, 500), 1), z = set([a, b], [zone(a, { force: soft }), zone(b, { force: hard })])
    for (const v of [1, 62, 63, 64, 65, 127]) { const r = zoned(z, { 'vca.velocity': 0 }); r.liveOn(0, 60, v / 127); expect(peak(run(r, 0.05).l), `${v}`).toBeGreaterThan(0.01) }
  })
})
describe('late notes in a pattern with an odd number of steps', () => {
  it.each([[7, 0.75], [5, 0.7], [1, 0.66]])('are played in every pass, whatever the swing: %i steps, %f', (length, swing) => {
    const r = rig({}, '', (p) => { pattern(length, [note(length - 0.25, 0.1, 60), note(length - 0.125, 0.1, 64)])(p); p.swing = swing }), heard: number[] = [], part = r.parts[0], on = part.noteOn.bind(part)
    part.noteOn = (n, ...more) => { heard.push(n); on(n, ...more) }
    r.play(0)
    run(r, (length * 0.125) * 3)
    expect(heard).toEqual([60, 64, 60, 64, 60, 64])
  })
})
describe('an export of a recording that plays to its end', () => {
  const rate = 24000, s = sound(sine(rate * 16, 200, rate), 0, rate)
  const song = (z: Partial<Played> = {}, edit: (p: Project) => void = () => {}) => {
    const p = newProject()
    p.tempo = 120
    Object.assign(p.parts[0].params, ONLY)
    p.parts[0].patterns = [{ length: 16, lanes: [], notes: [note(0, 1, 60), note(8, 1, 48)] }]
    edit(p)
    return { score: p, samples: [set([s], [zone(s, { whole: true, hi: 60, lo: 60, ...z })])], rate, loops: 1, solo: -1, tail: 0 }
  }
  it('is as long as it rings, at the pitch it is played', () => {
    const job = song()
    // 16 s from the first beat of 2 s, and room for echoes.
    expect(tailOf(job)).toBeCloseTo(26, 3)
    expect(tailOf(song({ lo: 0 }))).toBeCloseTo(32 - 1 + 12, 3)
    expect(tailOf(song({ lo: 0, whole: false }))).toBe(12)
    expect(tailOf({ ...job, solo: 1 })).toBe(12)
    const { l } = renderJob({ ...job, tail: tailOf(job) })
    expect(l.length / rate).toBeGreaterThan(15.9)
    expect(l.length / rate).toBeLessThan(16.6)
    expect(peak(l.subarray(15.5 * rate, 15.9 * rate))).toBeGreaterThan(0.05)
  })
  it('stays within the fifteen minutes there are, and a slow Tune counts', () => {
    const long = { ...song(), samples: [{ ...set([s], [zone(s, { whole: true, to: 2 ** 31 - 1 })]) }] }
    expect(tailOf(long)).toBeCloseTo(898, 3)
    expect(tailOf(song({}, (p) => { p.parts[0].params['sampler.tune'] = -12 }))).toBeCloseTo(42, 3)
  })
  it('counts from the last time it is struck', () => {
    const { score } = song(), z = [{ ...zone(s, { whole: true, lo: 60, hi: 60 }), rate }]
    expect(ringOf(score, 4, () => z)).toBeCloseTo(14, 3)
    score.mode = 'song'
    score.scenes = [{ steps: 16, patterns: [0] }, { steps: 64, patterns: [-1] }]
    expect(ringOf(score, 1, () => z)).toBeCloseTo(6, 3)
  })
})
describe('a preview', () => {
  it('waits for a recording that takes long to load', () => {
    const r = new Rack(24000, newProject()), s = sound(sine(24000, 300, 24000), 0, 24000)
    r.preview.start({ id: 1, params: { ...newProject().parts[0].params, ...ONLY }, cables: [], level: 1, tempo: 120, notes: [{ at: 0, length: 0.5, note: 60, velocity: 1 }], sample: true })
    for (let i = 0; i < (12 * 24000) / BLOCK; i++) r.render()
    r.addSounds([s])
    r.previewZones(1, set([s]))
    let top = 0
    for (let i = 0; i < 12000 / BLOCK; i++) { r.render(); top = Math.max(top, peak(r.outL)) }
    expect(top).toBeGreaterThan(0.01)
  })
})
