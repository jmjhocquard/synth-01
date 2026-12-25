import { describe, expect, it } from 'vitest'
import { mustParam } from '../../src/spec/instrument.ts'
import { MODULES } from '../../src/spec/instrument.ts'
import { PRESETS } from '../../src/content/presets.ts'
import { variation } from '../../src/music/live.ts'
import { builtinSample } from '../../src/dsp/samples.ts'
import type { Rack } from '../../src/dsp/rack.ts'
import { rig } from './rigs.ts'
import { PLAIN, peak, run } from './util.ts'

const ORDER = mustParam('arp.mode').options!
const ARP = { 'arp.on': 1, 'arp.rate': 2, 'arp.gate': 0.5, 'oscA.wave': 0, 'mixer.b': 0 }
/** The notes that begin in each step, as the engine starts them. */
function steps(r: Rack, count: number) {
  const out: number[][] = [], p = r.parts[0], play = (p as unknown as { play: (n: number, v: number, o: number) => void }).play.bind(p)
  let now: number[] = []
  ;(p as unknown as { play: unknown }).play = (n: number, v: number, o: number) => { now.push(n); play(n, v, o) }
  for (let i = 0; i < 4000 && out.length < count; i++) { now = []; r.render(); if (now.length) out.push(now.sort((a, b) => a - b)) }
  return out
}
const held = (mode: string, more = {}) => {
  const r = rig({ ...PLAIN, ...ARP, 'arp.mode': ORDER.indexOf(mode), ...more })
  for (const n of [64, 60, 67]) r.liveOn(0, n, 0.8)
  return r
}
describe('the arpeggiator', () => {
  it.each([
    ['Up', [60, 64, 67, 60]], ['Down', [67, 64, 60, 67]], ['Up-down', [60, 64, 67, 64, 60, 64]], ['Down-up', [67, 64, 60, 64, 67, 64]], ['Played', [64, 60, 67, 64]],
  ])('%s plays the notes in that order', (mode, want) => {
    expect(steps(held(mode), want.length).flat()).toEqual(want)
  })
  it('Chord strikes every note together, climbs the octaves and leaves nothing behind', () => {
    const r = held('Chord', { 'arp.octaves': 2 })
    expect(steps(r, 3)).toEqual([[60, 64, 67], [72, 76, 79], [60, 64, 67]])
    expect(r.parts[0].voiceCount).toBeLessThanOrEqual(6)
    for (const n of [64, 60, 67]) r.liveOff(0, n)
    run(r, 0.5)
    expect(peak(run(r, 0.5).l)).toBeLessThan(1e-4)
    expect(r.parts[0].voiceCount).toBe(0)
  })
  it('Chord plays the lowest note where the sound has one voice', () => {
    expect(steps(held('Chord', { 'control.mode': 0 }), 2)).toEqual([[60], [60]])
  })
  it('stops at once with Panic and with the last key, in every order', () => {
    for (const mode of ORDER) {
      const a = held(mode)
      run(a, 0.4)
      a.panic()
      run(a, 0.25)
      expect(peak(run(a, 1).l), `${mode}, panic`).toBeLessThan(1e-4)
      const b = held(mode)
      run(b, 0.4)
      for (const n of [64, 60, 67]) b.liveOff(0, n)
      run(b, 0.25)
      expect(peak(run(b, 1).l), `${mode}, let go`).toBeLessThan(1e-4)
    }
  })
  it('changes order, and is turned off, while it plays without a note left over', () => {
    const r = held('Up')
    for (let i = 0; i < 60; i++) { r.parts[0].setParam(mustParam('arp.mode').index, i % ORDER.length); if (i % 9 === 8) { r.parts[0].setParam(mustParam('arp.on').index, 0); run(r, 0.02); r.parts[0].setParam(mustParam('arp.on').index, 1) } run(r, 0.05) }
    for (const n of [64, 60, 67]) r.liveOff(0, n)
    run(r, 0.6)
    expect(peak(run(r, 0.5).l)).toBeLessThan(1e-4)
  })
})
describe('variations of a sound', () => {
  it('stay audible, finite and no louder than the limiter lets through, however far they go', () => {
    const all = MODULES.map((m) => m.id)
    for (let i = 0; i < PRESETS.length; i += 5) for (const seed of [1, 2]) {
      const p = PRESETS[i], r = rig({}, '', (x) => { Object.assign(x.parts[0].params, variation(p.params, 1, seed, all)); x.parts[0].cables = p.cables.map((c) => ({ ...c })) })
      if (p.params['mixer.sampler'] > 0 || p.params['mixer.grains'] > 0) r.setSample(0, builtinSample(p.params['sampler.sample']))
      for (const n of p.try) r.liveOn(0, n, 0.8)
      const x = run(r, 1.2).l
      expect(x.every(Number.isFinite), `${p.id} ${seed}`).toBe(true)
      expect(peak(x), `${p.id} ${seed}`).toBeGreaterThan(0.004)
      expect(peak(x), `${p.id} ${seed}`).toBeLessThanOrEqual(0.9)
    }
  })
})
