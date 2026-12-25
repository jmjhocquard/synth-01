/**
 * Sound nobody asked for: the owner heard low, crackling pulses with the transport stopped. Most tests here failed on 2.0.0; the others
 * guard what had to stay as it was.
 * Silence means below -80 dBFS on the output, unless a test says otherwise.
 */
import { describe, expect, it } from 'vitest'
import { PRESETS, presetById } from '../../src/content/presets.ts'
import { builtinSample } from '../../src/dsp/samples.ts'
import { CLICK } from '../../src/dsp/monitor.ts'
import type { Rack } from '../../src/dsp/rack.ts'
import { mustParam } from '../../src/spec/instrument.ts'
import { note, pattern, rig, set, wire } from './rigs.ts'
import { PLAIN, RATE, peak, run } from './util.ts'

const SILENT = 1e-4
/** Seconds for the old sound to fade, and for the filter that removes steady offsets to settle. What it leaves meanwhile lies below 5 Hz. */
const SETTLE = 0.25
const loud = (r: Rack, seconds: number) => { const x = run(r, seconds); return Math.max(peak(x.l), peak(x.r)) }
const WET = { 'drive.on': 1, 'phaser.on': 1, 'chorus.on': 1, 'delay.on': 1, 'delay.sync': 0, 'delay.time': 0.05, 'delay.feedback': 0.2, 'reverb.on': 1, 'reverb.size': 0 }
const swap = (r: Rack, id: string, part = 0) => {
  const p = presetById.get(id)!
  r.swap(part, p)
  if (p.params['mixer.sampler'] > 0 || p.params['mixer.grains'] > 0) r.setSample(part, builtinSample(p.params['sampler.sample']))
}

describe('a cable that leads past the amplifier', () => {
  it('still does its work while a key is down', () => {
    for (const w of ['lfo1.out>delay.in', 'lfo1.out>master.in', 'oscA.out>drive.in', 'oscA.out>vca.cv', 'lfo1.out>env2.gate']) {
      const r = rig({ 'lfo1.shape': 3, 'lfo1.rate': 8, 'delay.on': 1 }, w)
      r.liveOn(0, 48, 0.8)
      run(r, 0.3)
      expect(loud(r, 0.5), w).toBeGreaterThan(0.02)
    }
  })
  it('a sound led past the amplifier fades with the release of envelope 2', () => {
    const r = rig({ 'env2.release': 0.6 }, 'oscA.out>drive.in')
    r.liveOn(0, 48, 0.8)
    run(r, 0.3)
    r.liveOff(0, 48)
    run(r, 0.1)
    expect(loud(r, 0.05)).toBeGreaterThan(0.05)
    run(r, 0.45)
    const late = loud(r, 0.05)
    expect(late).toBeLessThan(0.02)
    run(r, 1)
    expect(loud(r, 0.5)).toBeLessThan(SILENT)
    expect(r.parts[0].voiceCount).toBe(0)
  })
})

describe('choosing another sound', () => {
  it.each([['fogchord', 'cellar', 'fogchord'], ['hull', 'cellar', 'nightbus'], ['station', 'squelch', 'lake']])('%s, then %s, then %s: old echoes stay away', (a, b, c) => {
    const r = rig()
    swap(r, a)
    run(r, 0.1)
    for (const n of presetById.get(a)!.try) r.liveOn(0, n, 0.8)
    run(r, 1)
    for (const n of presetById.get(a)!.try) r.liveOff(0, n)
    swap(r, b)
    run(r, SETTLE)
    expect(loud(r, 1)).toBeLessThan(SILENT)
    swap(r, c)
    expect(loud(r, 3)).toBeLessThan(SILENT)
  })
  it('lets go of a key that is still down, also one an arpeggio is using', () => {
    for (const arp of PRESETS.filter((p) => p.params['arp.on'] > 0).slice(0, 3)) {
      const r = rig()
      r.liveOn(0, 48, 0.8)
      run(r, 0.3)
      swap(r, arp.id)
      run(r, SETTLE)
      expect(loud(r, 1.5), arp.id).toBeLessThan(SILENT)
    }
  })
  it('does not lose a key pressed right after it, nor a knob turned right after it', () => {
    const r = rig()
    r.liveOn(0, 48, 0.8)
    run(r, 0.3)
    r.swap(0, { params: { ...PLAIN }, cables: [] })
    r.liveOn(0, 60, 0.8)
    set(r, 'filter.cutoff', 500)
    run(r, 0.1)
    expect(loud(r, 0.2)).toBeGreaterThan(0.05)
    expect(r.parts[0].voiceCount).toBe(1)
    expect(r.parts[0].value(mustParam('filter.cutoff').index)).toBeCloseTo(500)
  })
  it('is silent with a new sample until that sample is there', () => {
    const sampler = { ...PLAIN, 'mixer.a': 0, 'mixer.b': 0, 'mixer.sampler': 1 }, r = rig(sampler, '')
    r.setSample(0, builtinSample(0), true)
    r.liveOn(0, 60, 0.8)
    expect(loud(r, 0.2)).toBeGreaterThan(0.01)
    r.swap(0, { params: { ...sampler, 'sampler.sample': 3 }, cables: [], waits: true })
    r.liveOn(0, 60, 0.8)
    run(r, 0.05)
    expect(loud(r, 0.3)).toBeLessThan(0.002)
    r.setSample(0, builtinSample(3))
    expect(loud(r, 0.4)).toBeGreaterThan(0.01)
  })
  it('does not cost an arpeggio a step, nor the note that is sounding', () => {
    const arp = { ...PLAIN, 'arp.on': 1, 'env2.sustain': 1, 'env2.release': 0.005 }
    for (const [rate, before] of [[2, 0.123], [9, 0.5]]) {
      const r = rig({ ...arp, 'arp.rate': rate, 'arp.gate': 1 }, '', pattern(64, [note(0, 63, 48)]))
      r.play(0)
      run(r, before)
      r.swap(0, { params: { ...arp, 'arp.rate': rate, 'arp.gate': 1 }, cables: [] })
      run(r, 0.015)
      expect(loud(r, 0.05), `rate ${rate}`).toBeGreaterThan(0.03)
    }
  })
  it('lets the sequencer go on, with the note it is holding', () => {
    const r = rig({}, '', pattern(16, [note(0, 15, 48)]))
    r.play(0)
    run(r, 0.3)
    r.swap(0, { params: { ...PLAIN }, cables: wire('oscA.out>filter.in') })
    run(r, 0.05)
    expect(loud(r, 0.3)).toBeGreaterThan(0.05)
    r.stop()
    run(r, 0.2)
    expect(loud(r, 1)).toBeLessThan(SILENT)
  })
})

describe('effects', () => {
  it('switching Drive on, or starting with it, makes no thump', () => {
    const r = rig({ 'drive.on': 1, 'drive.amount': 1 })
    expect(loud(r, 0.5)).toBe(0)
    const s = rig({ 'drive.amount': 1 })
    run(s, 0.1)
    set(s, 'drive.on', 1)
    expect(loud(s, 0.5)).toBe(0)
  })
  it('switching the delay off and on again does not bring back what it held', () => {
    const r = rig({ 'delay.on': 1, 'delay.sync': 0, 'delay.time': 1, 'delay.feedback': 0.95, 'delay.mix': 1 })
    r.liveOn(0, 60, 0.8)
    run(r, 0.3)
    r.liveOff(0, 60)
    run(r, 0.2)
    set(r, 'delay.on', 0)
    run(r, 0.3)
    set(r, 'delay.on', 1)
    expect(loud(r, 3)).toBeLessThan(SILENT)
  })
  const echoes = { 'delay.on': 1, 'delay.sync': 0, 'delay.time': 1.5, 'delay.feedback': 0.98, 'delay.tone': 0.4, 'delay.mix': 1 }
  it('the longest echo ends once nothing is played any more', () => {
    const r = rig(echoes, '', undefined, 16000), secs = (s: number) => { let p = 0; for (let k = 0; k < s * 500; k++) { r.render(); for (const x of r.L) p = Math.max(p, Math.abs(x)) } return p }
    r.liveOn(0, 60, 0.8)
    secs(0.4)
    r.liveOff(0, 60)
    expect(secs(6)).toBeGreaterThan(0.05)
    secs(19)
    expect(secs(3)).toBeLessThan(SILENT)
  })
  it('but it keeps repeating while the song plays', () => {
    const r = rig(echoes, '', pattern(64, [note(0, 1, 60)], 30), 16000)
    r.play(0)
    let p = 0
    for (let k = 0; k < 25 * 500; k++) { r.render(); if (k > 22 * 500) for (const x of r.L) p = Math.max(p, Math.abs(x)) }
    expect(p).toBeGreaterThan(0.03)
  })
})

describe('Panic', () => {
  const FULL = { ...WET, 'delay.time': 0.4, 'delay.feedback': 0.9, 'reverb.size': 0.9, 'env2.release': 4, 'chorus.mix': 1 }
  const ringing = () => {
    const r = rig(FULL, '', pattern(16, [note(0, 4, 48), note(4, 4, 55), note(8, 4, 60)]))
    r.metronome.settings = { ...CLICK, on: true }
    r.play(0)
    run(r, 1.02)
    r.liveOn(0, 36, 1)
    run(r, 0.3)
    return r
  }
  it('is silent within ten milliseconds, without a click, and stays silent', () => {
    const r = ringing(), x = run(r, 0.01).l
    r.panic()
    const y = run(r, 0.03).l
    let step = 0
    for (let i = 1; i < y.length; i++) step = Math.max(step, Math.abs(y[i] - y[i - 1]))
    let usual = 0
    for (let i = 1; i < x.length; i++) usual = Math.max(usual, Math.abs(x[i] - x[i - 1]))
    expect(step).toBeLessThan(usual * 1.5 + 0.002)
    expect(peak(y.subarray(Math.round(RATE * 0.01)))).toBeLessThan(0.01)
    run(r, SETTLE)
    expect(loud(r, 8)).toBeLessThan(1e-5)
    expect([r.playing, r.parts[0].voiceCount, r.parts[0].held.length]).toEqual([false, 0, 0])
  })
  it('lets the next note play at once, also when pressed in the same moment, and can be repeated', () => {
    const r = ringing()
    for (let i = 0; i < 5; i++) r.panic()
    r.liveOn(0, 60, 0.8)
    run(r, 0.03)
    expect(loud(r, 0.1)).toBeGreaterThan(0.03)
    expect(r.parts[0].voiceCount).toBe(1)
    r.panic()
    r.play(0)
    run(r, 0.05)
    expect(loud(r, 0.2)).toBeGreaterThan(0.03)
  })
  it.each([['Panic', (r: Rack) => r.panic()], ['another sound', (r: Rack) => r.swap(0, { params: { ...PLAIN, 'lfo1.shape': 3, 'lfo1.rate': 3 }, cables: wire('lfo1.out>master.in') })]] as const)('%s lets no burst out when an LFO leads into an effect', (_, act) => {
    for (const [cable, more] of [['lfo1.out>master.in', {}], ['lfo1.out>delay.in', { 'delay.on': 1, 'delay.sync': 0, 'delay.time': 0.4, 'delay.mix': 1 }]] as const) {
      const r = rig({ 'lfo1.shape': 3, 'lfo1.rate': 3, ...more }, cable)
      r.liveOn(0, 48, 0.8)
      expect(loud(r, 0.5), cable).toBeGreaterThan(0.05)
      act(r)
      run(r, 0.012)
      // The filter that removes steady offsets settles below hearing; anything the LFO adds is far above it.
      expect(loud(r, 0.03), cable).toBeLessThan(0.02)
      run(r, SETTLE)
      expect(loud(r, 1), cable).toBeLessThan(SILENT)
    }
  })
  it('does nothing harmful before anything was played', () => {
    const r = rig()
    r.panic()
    expect(loud(r, 0.5)).toBe(0)
  })
})
