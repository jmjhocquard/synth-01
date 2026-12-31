/** What a finger does to its own note, a hard end for one note, and a song that follows another machine's tempo. */
import { describe, expect, it } from 'vitest'
import { BLOCK } from '../../src/dsp/math.ts'
import { PLAIN, RATE, cents, freq, mag, peak, rig, rms, run } from './util.ts'

const hz = (n: number) => 440 * 2 ** ((n - 69) / 12)
const SINE = { ...PLAIN, 'oscA.wave': 0, 'control.mode': 2 }

describe('expression of single notes', () => {
  it('bends one note of a chord and leaves the other', () => {
    const r = rig(undefined, SINE)
    r.liveOn(0, 60, 1); r.liveOn(0, 67, 1)
    r.touch(0, 60, { bend: 2 })
    run(r, 0.1)
    const x = run(r, 0.5).l
    expect(mag(x, hz(62))).toBeGreaterThan(20 * mag(x, hz(60)))
    expect(mag(x, hz(67))).toBeGreaterThan(20 * mag(x, hz(69)))
  })
  it.each([-48, 0.5, 12, 48])('by %d semitones, in tune', (bend) => {
    const r = rig(undefined, SINE)
    r.liveOn(0, 72, 1, { bend })
    expect(Math.abs(cents(freq(run(r, 0.6).l, 4800), hz(72 + bend)))).toBeLessThan(0.5)
  })
  it('a note begins bent, without a slide into it, and the next one on the same key is straight', () => {
    const r = rig(undefined, SINE)
    r.liveOn(0, 60, 1, { bend: 12 })
    expect(Math.abs(cents(freq(run(r, 0.03).l, 200), hz(72)))).toBeLessThan(8)
    r.liveOff(0, 60); run(r, 0.3)
    r.liveOn(0, 60, 1)
    expect(Math.abs(cents(freq(run(r, 0.4).l, 4800), hz(60)))).toBeLessThan(0.5)
  })
  it('adds to the bend of the wheel', () => {
    const r = rig(undefined, { ...SINE, 'control.bend': 2 })
    r.parts[0].bend = 1
    r.liveOn(0, 60, 1, { bend: 1 })
    expect(Math.abs(cents(freq(run(r, 0.4).l, 4800), hz(63)))).toBeLessThan(0.5)
  })
  it('slide opens the filter of its own voice, up and down', () => {
    const at = (slide: number) => { const r = rig(undefined, { ...PLAIN, 'oscA.wave': 2, 'filter.cutoff': 800, 'control.mode': 2 }); r.liveOn(0, 48, 1, { slide }); return rms(run(r, 0.4).l, 4800) }
    const x = [at(-1), at(0), at(1)]
    expect(x[1]).toBeGreaterThan(x[0] * 1.05)
    expect(x[2]).toBeGreaterThan(x[1] * 1.02)
  })
  it('pressure comes out of the WHEEL jack of its voice, and never above what the wheel can give', () => {
    const r = rig((p) => { p.parts[0].cables = [{ id: 'c', from: 'control.mod', to: 'oscA.pitch', amount: 1, color: 0 }] }, SINE)
    r.liveOn(0, 48, 1); run(r, 0.2)
    const still = freq(run(r, 0.3).l)
    r.touch(0, 48, { pressure: 1 }); run(r, 0.2)
    const pressed = freq(run(r, 0.3).l)
    r.parts[0].wheel = 1; run(r, 0.3)
    // The cable takes the place of the keyboard, so without pressure this is middle C.
    expect(Math.abs(cents(still, hz(60)))).toBeLessThan(0.5)
    expect(cents(pressed, still)).toBeCloseTo(1200, 0)
    expect(Math.abs(cents(freq(run(r, 0.3).l), pressed))).toBeLessThan(0.5)
  })
  it('moves without a click', () => {
    const r = rig(undefined, SINE), jump = (x: Float32Array) => { let m = 0; for (let i = 1; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); return m }
    r.liveOn(0, 60, 1)
    const calm = jump(run(r, 0.3).l.slice(2400))
    r.touch(0, 60, { bend: 1, pressure: 1, slide: 1 })
    expect(jump(run(r, 0.3).l)).toBeLessThan(calm * 1.15)
  })
  it('a song sounds the same whether or not keys were bent before', () => {
    const song = (before: boolean) => {
      const r = rig(undefined, SINE)
      if (before) { r.liveOn(1, 60, 1, { bend: 5, pressure: 1, slide: 1 }); r.liveOff(1, 60) }
      run(r, 3); r.panic(); run(r, 1); r.play(0)
      return run(r, 2).l
    }
    expect(Buffer.compare(Buffer.from(song(true).buffer), Buffer.from(song(false).buffer))).toBe(0)
  })
})
describe('a note cut off', () => {
  it('is silent within 20 ms whatever its release, without a click, and the others go on', () => {
    const r = rig(undefined, { ...SINE, 'env2.release': 4, 'control.release': 4 })
    r.liveOn(0, 60, 1); r.liveOn(0, 67, 1); run(r, 0.3)
    r.liveCut(0, 60)
    run(r, 0.02)
    const x = run(r, 0.4).l
    expect(mag(x, hz(60))).toBeLessThan(mag(x, hz(67)) / 1000)
    r.liveCut(0, 67); run(r, 0.02)
    expect(peak(run(r, 0.1).l)).toBeLessThan(1e-4)
    r.liveOn(0, 67, 1)
    expect(peak(run(r, 0.2).l)).toBeGreaterThan(0.05)
  })
})
describe('a song led by another machine', () => {
  const placeAfter = (follow: { tempo: number; speed: number } | null, seconds: number) => {
    const r = rig((p) => { p.tempo = 120; p.mode = 'pattern' })
    r.follow = follow
    r.play(0)
    for (let i = 0; i < Math.round((seconds * RATE) / BLOCK); i++) r.render()
    return r.pos
  }
  it('runs at the speed it is given and leaves its own tempo alone', () => {
    expect(placeAfter(null, 2)).toBeCloseTo(16, 1)
    expect(placeAfter({ tempo: 90, speed: 90 }, 2)).toBeCloseTo(12, 1)
    expect(placeAfter({ tempo: 120, speed: 126 }, 2)).toBeCloseTo(16.8, 1)
  })
})

describe('a finger and the song on one key', () => {
  it('leaves the note of the song straight once the finger is gone', () => {
    const r = rig(undefined, SINE), p = r.parts[0]
    p.noteOn(60, 1, 1); run(r, 0.1)
    r.liveOn(0, 60, 1); r.touch(0, 60, { bend: 7 }); run(r, 0.2)
    expect(Math.abs(cents(freq(run(r, 0.3).l), hz(67)))).toBeLessThan(1)
    r.liveOff(0, 60); run(r, 0.2)
    expect(Math.abs(cents(freq(run(r, 0.3).l), hz(60)))).toBeLessThan(1)
    // What the cable still sends for that key is nobody's any more.
    r.touch(0, 60, { bend: 5 }); run(r, 0.2)
    expect(Math.abs(cents(freq(run(r, 0.3).l), hz(60)))).toBeLessThan(1)
  })
})
describe('an arpeggio over octaves', () => {
  const ARP = { ...SINE, 'arp.on': 1, 'arp.octaves': 2, 'arp.rate': 4, 'arp.gate': 0.9 }
  it('bends every octave of a bent key', () => {
    const r = rig(undefined, ARP), heard = new Set<number>()
    r.liveOn(0, 60, 1, { bend: 2 })
    for (let i = 0; i < 60; i++) { const x = run(r, 0.05).l; if (rms(x) > 0.02) heard.add(Math.round(69 + 12 * Math.log2(freq(x) / 440))) }
    expect(heard).toContain(62)
    expect(heard).toContain(74)
    expect(heard).not.toContain(72)
  })
  it('is cut in the upper octave as well', () => {
    const r = rig(undefined, { ...ARP, 'env2.release': 4 }), p = r.parts[0]
    r.liveOn(0, 60, 1)
    let up = false
    for (let i = 0; i < 200 && !up; i++) { const x = run(r, 0.02).l; up = rms(x) > 0.02 && freq(x) > 450 }
    expect(up).toBe(true)
    p.cutNote(60, 0); run(r, 0.1)
    expect(peak(run(r, 0.3).l)).toBeLessThan(1e-4)
  })
})
