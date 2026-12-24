/** Findings of the final sound review: endings, swing, chance, clicks and exports. See docs/REVIEWS.md. */
import { describe, expect, it } from 'vitest'
import { renderJob } from '../../src/audio/render.ts'
import { DEMOS } from '../../src/content/demos.ts'
import { PRESETS } from '../../src/content/presets.ts'
import { BLOCK } from '../../src/dsp/math.ts'
import { Rack } from '../../src/dsp/rack.ts'
import { swung, unswung } from '../../src/dsp/score.ts'
import { toMidi } from '../../src/music/midi.ts'
import { checkConnection, cleanCables } from '../../src/patch/rules.ts'
import { type Project, newProject } from '../../src/project/schema.ts'
import { outputById } from '../../src/spec/instrument.ts'
import { jump, note, pattern, rig, run, song, wire } from './rigs.ts'
import { RATE, peak } from './util.ts'

const LFO1 = outputById.get('lfo1.out')!.index
const db = (x: number) => 20 * Math.log10(x + 1e-12)
/** Times in seconds at which the part rises out of silence. */
function onsets(r: Rack, seconds: number) {
  const x = run(r, seconds).l, out: number[] = []
  let quiet = 1e9
  for (let i = 0; i < x.length; i++) { if (Math.abs(x[i]) > 0.01) { if (quiet > 400) out.push(i / r.rate); quiet = 0 } else quiet++ }
  return out
}
const SHORT = { 'env2.attack': 0.001, 'env2.decay': 0.02, 'env2.sustain': 0, 'env2.release': 0.005 }

describe('loops in a patch', () => {
  it('effects may not hear only each other, whichever cable closes the ring', () => {
    for (const to of ['drive.in', 'phaser.in', 'chorus.in', 'delay.in', 'reverb.in']) expect(checkConnection('reverb.out', to, []).ok, to).toBe(false)
    expect(checkConnection('delay.out', 'delay.in', []).ok).toBe(false)
    // With the ring open to the filter further on, the same cable is fine.
    const open = wire('filter.out>chorus.in')
    expect(checkConnection('reverb.out', 'drive.in', open).ok).toBe(true)
    expect(cleanCables(wire('filter.out>chorus.in reverb.out>drive.in'))).toHaveLength(2)
    expect(cleanCables(wire('reverb.out>drive.in'))).toHaveLength(0)
    expect(checkConnection('reverb.out', 'filter.in', []).ok).toBe(true)
  })
  it('a patch is judged whole, so a cable never vanishes on reload', () => {
    // util.b normally hears an envelope. The LFO in its place is what makes the gate cable legal, whatever the order.
    expect(cleanCables(wire('util.sum>env1.gate lfo1.out>util.b')).length).toBe(cleanCables(wire('lfo1.out>util.b util.sum>env1.gate')).length)
    expect(checkConnection('env1.out', 'util.a', wire('lfo1.out>util.b util.sum>env1.gate')).ok).toBe(false)
  })
})
describe('the end of a song', () => {
  it.each([false, true])('a drawn fade-out stays down in the tail (glide %s)', (smooth) => {
    const r = rig({ 'reverb.on': 1, 'reverb.size': 0.8, 'reverb.mix': 0.5 }, '', (q) => {
      song(16, [note(0, 16, 48)], 120, false)(q)
      q.parts[0].patterns[0].lanes = [{ param: 'master.volume', values: Array.from({ length: 16 }, (_, i) => 1 - i / 15), smooth }]
    })
    r.play(0)
    run(r, 1.9)
    const last = peak(run(r, 0.08).l), after = peak(run(r, 1).l)
    expect(r.ended).toBe(true)
    expect(after).toBeLessThanOrEqual(Math.max(last, 1e-3))
    // Played by hand afterwards, the part answers at its knob's level again.
    r.liveOn(0, 60, 0.8)
    expect(peak(run(r, 0.3).l)).toBeGreaterThan(0.05)
  })
})
describe('swing', () => {
  it('unswung() undoes swung()', () => {
    for (const s of [0.5, 0.58, 0.66, 0.75]) for (let t = 0; t < 8; t += 0.13) expect(unswung(swung(t, s), s)).toBeCloseTo(t, 9)
  })
  it.each([0.5, 0.58, 0.66, 0.75])('the arpeggio keeps time with the sequencer at swing %f', (swing) => {
    const at = (arp: number) => {
      const r = rig({ ...SHORT, 'arp.on': arp, 'arp.rate': 2, 'arp.gate': 0.5 }, '', (p) => {
        pattern(16, arp ? [note(0, 16, 60)] : Array.from({ length: 16 }, (_, i) => note(i, 0.4, 60)))(p)
        p.swing = swing
      })
      r.play(0)
      return onsets(r, 1.9)
    }
    const a = at(1), b = at(0)
    expect(a.length).toBeGreaterThanOrEqual(15)
    expect(a.length).toBe(b.length)
    a.forEach((t, i) => { expect(Math.abs(t - b[i])).toBeLessThan((BLOCK + 2) / RATE) })
  })
})
describe('chance and modulation', () => {
  it('playing from the start sounds the same every time, and as an export does', () => {
    const make = () => rig({ 'lfo1.shape': 4, 'lfo1.rate': 7, 'mixer.noise': 0.4, 'filter.cutoff': 900, 'filter.res': 0.5 }, 'lfo1.out>filter.cv*0.6 noise.hold>vca.am*0.5', pattern(16, [note(0, 3, 48), note(6, 3, 55)]))
    const fresh = make()
    fresh.play(0)
    const want = run(fresh, 1.5).l, r = make()
    run(r, 3.21)
    for (const wait of [2, 7]) {
      r.play(0)
      const x = run(r, 1.5).l
      let far = 0
      // The LFO glides from where it was to its first value within milliseconds; the filter forgets that soon after.
      for (let i = RATE * 0.12; i < x.length; i++) far = Math.max(far, Math.abs(x[i] - want[i]))
      expect(db(far)).toBeLessThan(-50)
      r.stop()
      run(r, wait)
    }
  })
  it('starting the song under a held note is not heard as a step', () => {
    for (const color of [0, 1, 2]) {
      const p = { 'mixer.a': 0, 'mixer.noise': 0.7, 'noise.color': color, 'filter.cutoff': 18000 }
      expect(jump(p, '', (r) => r.play(0)), `noise ${color}`).toBeLessThan(jump(p, '', () => {}) * 1.5)
    }
  })
  it('a falling ramp on the amplifier ducks without a click', () => {
    const p = PRESETS.find((x) => x.id === 'pump')!, r = rig({ ...p.params, 'chorus.on': 0, 'reverb.on': 0 }, '', (q) => { q.parts[0].cables = p.cables; pattern(16, [note(0, 16, 45), note(0, 16, 57)])(q) })
    r.play(0)
    run(r, 0.25)
    const x = run(r, 1.7).l, y = new Float32Array(x.length)
    // What is left above about 6 kHz.
    for (let i = 4; i < x.length; i++) y[i] = (x[i] - 4 * x[i - 1] + 6 * x[i - 2] - 4 * x[i - 3] + x[i - 4]) / 16
    expect(db(peak(y) / peak(x))).toBeLessThan(-48)
  })
  it('an LFO in tempo sync still answers its RATE jack', () => {
    const turns = (cables: string) => {
      const r = rig({ 'lfo1.sync': 1, 'lfo1.rate': 0.5, 'lfo1.shape': 0, 'util.offset': 0.5 }, cables, pattern(16, [note(0, 16, 48)]))
      r.probe = LFO1
      r.play(0)
      let last = 0, n = 0
      for (let i = 0; i < (4 * RATE) / BLOCK; i++) { r.render(); const v = r.parts[0].outL[LFO1][BLOCK - 1]; if (v > 0 && last <= 0) n++; last = v }
      return n
    }
    expect(turns('util.sum>lfo1.rate')).toBeGreaterThan(turns('') * 2)
  })
  it('white noise is as loud in the audible band at 96 kHz', () => {
    const level = (rate: number) => {
      const r = rig({ 'mixer.a': 0, 'mixer.noise': 0.7, 'noise.color': 0, 'filter.cutoff': 3000 }, '', () => {}, rate)
      r.parts[0].noteOn(60, 0.8, 0)
      run(r, 0.2)
      const x = run(r, 2).l
      return db(Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length))
    }
    expect(Math.abs(level(96000) - level(48000))).toBeLessThan(0.6)
  })
})
describe('played by hand', () => {
  it('a tap between two arpeggio steps is always heard, once', () => {
    for (let k = 0; k < 24; k++) {
      const r = rig({ ...SHORT, 'env2.sustain': 0.6, 'arp.on': 1, 'arp.rate': 4, 'arp.gate': 0.5 })
      run(r, 1 + k * 0.0137)
      r.liveOn(0, 60, 0.8)
      const a = run(r, 0.08).l
      r.liveOff(0, 60)
      const b = run(r, 0.6).l
      expect(peak(a) + peak(b), `tap ${k}`).toBeGreaterThan(0.05)
      expect(peak(run(r, 0.5).l)).toBeLessThan(1e-3)
      expect(r.parts[0].held).toHaveLength(0)
    }
  })
  it('a note recorded a little early sounds once at first, and in its place on the next pass', () => {
    const r = rig(SHORT, '', pattern(16, [], 120)), p = r.score
    r.play(0)
    run(r, 0.475)
    r.liveOn(0, 60, 0.8)
    const n = note(4, 1, 60)
    r.setArrangement({ ...p, parts: p.parts.map((x, i) => (i ? x : { ...x, patterns: [{ ...x.patterns[0], notes: [n] }] })) })
    r.skip(0, n.id, 4)
    const first = onsets(r, 0.3)
    r.liveOff(0, 60)
    expect(first).toHaveLength(1)
    expect(onsets(r, 2.1)).toHaveLength(1)
  })
})
describe('MIDI export plays what is heard', () => {
  /** Note-ons of one channel as [step, pitch], read back from the file. */
  function read(b: Uint8Array) {
    const v = new DataView(b.buffer), out: { ch: number; on: number; off: number; pitch: number }[] = [], open = new Map<number, { ch: number; on: number; off: number; pitch: number }>()
    for (let at = 14; at < b.length;) {
      const end = at + 8 + v.getUint32(at + 4)
      at += 8
      for (let tick = 0; at < end;) {
        let d = 0
        for (;;) { const x = b[at++]; d = (d << 7) | (x & 127); if (x < 128) break }
        tick += d
        const s = b[at++]
        if (s === 0xff) { at++; const n = b[at++]; at += n; continue }
        const ch = s & 15, pitch = b[at], k = ch * 128 + pitch
        if ((s & 0xf0) === 0x90) { expect(open.has(k), 'struck while still down').toBe(false); const n = { ch, on: tick / 120, off: 0, pitch }; open.set(k, n); out.push(n) } else { open.get(k)!.off = tick / 120; open.delete(k) }
        at += 2
      }
      at = end
    }
    expect(open.size).toBe(0)
    return out
  }
  /** What the engine really plays, by listening to its parts. */
  function heard(p: Project) {
    const r = new Rack(48000, p), out: { ch: number; on: number; pitch: number }[] = []
    r.parts.forEach((x, ch) => { const real = x.noteOn.bind(x); x.noteOn = (pitch, vel, src, off = 0) => { out.push({ ch, pitch, on: r.pos + (off / 48000) * (p.tempo / 15) }); real(pitch, vel, src, off) }; x.render = () => {} })
    r.play(0)
    while (r.playing) r.render()
    return out
  }
  it.each(DEMOS.map((d) => [d.id, d] as const))('%s: the same notes at the same times', (_, d) => {
    const p = d.build()
    p.loopSong = false
    p.parts[2].mute = true
    const a = read(toMidi(p)), b = heard(p), key = (x: { ch: number; on: number; pitch: number }) => x.ch * 1e6 + x.on * 100 + x.pitch / 1000
    expect(a.some((x) => x.ch === 2)).toBe(false)
    expect(a).toHaveLength(b.length)
    a.sort((x, y) => key(x) - key(y))
    b.sort((x, y) => key(x) - key(y))
    a.forEach((x, i) => { expect([x.ch, x.pitch]).toEqual([b[i].ch, b[i].pitch]); expect(Math.abs(x.on - b[i].on)).toBeLessThan(0.02) })
  })
})
it('every sound and demo sits near the middle', () => {
  for (const p of PRESETS) {
    const q = newProject()
    Object.assign(q.parts[0].params, p.params)
    q.parts[0].cables = p.cables
    q.parts[0].patterns = [{ length: 32, lanes: [], notes: p.try.map((n, i) => note(p.params['arp.on'] ? 0 : (i * 6) % 24, 8, n)) }]
    if (p.params['mixer.sampler'] > 0 || p.params['mixer.grains'] > 0) continue
    const { l, r } = renderJob({ score: q, samples: [null, null, null, null], rate: 24000, loops: 1, solo: -1, tail: 1 })
    const e = (x: Float32Array) => x.reduce((s, v) => s + v * v, 0)
    expect(Math.abs(10 * Math.log10(e(l) / e(r))), p.name).toBeLessThan(3)
  }
})
