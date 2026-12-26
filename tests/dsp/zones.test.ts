import { describe, expect, it } from 'vitest'
import { renderJob } from '../../src/audio/render.ts'
import { Limiter } from '../../src/dsp/fx.ts'
import { BLOCK, Rng } from '../../src/dsp/math.ts'
import { Rack } from '../../src/dsp/rack.ts'
import { type Played, type ZoneSet, answers } from '../../src/dsp/zones.ts'
import { newProject } from '../../src/project/schema.ts'
import { type Zone, answering } from '../../src/sampling/zone.ts'
import { OUTPUTS } from '../../src/spec/instrument.ts'
import { LEGATO, MONO, hz, note, run, set as turn } from './rigs.ts'
import { cents, db, freq, mag, peak, rms } from './util.ts'
import { HZ, ONLY, set, sine, sound, wave, zone, zoned } from './zoned.ts'

const SMP = OUTPUTS.find((o) => o.id === 'sampler.out')!.index, RATE = 48000
/** What the sampler itself gives out, before the mixer. */
function heard(r: Rack, seconds: number, v = 0) {
  const n = Math.ceil((seconds * r.rate) / BLOCK), out = new Float32Array(n * BLOCK)
  for (let i = 0; i < n; i++) { r.render(); if (r.parts[0].active[v]) out.set(r.parts[0].vOut[v][SMP], i * BLOCK) }
  return out
}
const on = (r: Rack, n: number, vel = 1) => r.parts[0].noteOn(n, vel, 0), off = (r: Rack, n: number) => r.parts[0].noteOff(n, 0)
const step = (x: Float32Array, a = 1, b = x.length) => { let m = 0; for (let i = a; i < b; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); return m }
const noise = (n: number, seed = 5, amp = 0.9) => { const r = new Rng(seed); return wave(n, () => r.bi() * amp) }
/** Tones a semitone apart, so that what sounds tells which zone it was. */
const tones = (n: number, frames = 4800) => Array.from({ length: n }, (_, i) => sound(sine(frames, 400 * (i + 2)), i))
const which = (x: Float32Array) => { let best = -1, most = 0.01; for (let i = 0; i < 8; i++) { const m = mag(x, 400 * (i + 2)); if (m > most) { most = m; best = i } } return best }

describe('one zone over the keyboard', () => {
  const s = sound(sine(96000))
  it('is as recorded on its root, and in tune beside it', () => {
    const r = zoned(set([s])), { levels: [d] } = s
    on(r, 60)
    const x = heard(r, 0.3)
    // Past the soft beginning it is the recording, bit for bit.
    for (let i = 100; i < 14000; i++) if (x[i] !== d[i]) throw new Error(`frame ${i}: ${x[i]} for ${d[i]}`)
    for (const n of [48, 67, 72, 96]) { const q = zoned(set([s])); on(q, n); expect(Math.abs(cents(freq(run(q, 0.4).l, 4800, 11000), hz(n))), `${n}`).toBeLessThan(0.1) }
  })
  it('follows its own root, tuning and rate, and the Tune knob on top', () => {
    const slow = sound(sine(44100, HZ, 22050), 1, 22050)
    for (const [z, params, to] of [[{ root: 48 }, {}, 72], [{ tune: 50 }, {}, 60.5], [{ root: 48, tune: -100 }, { 'sampler.tune': -12 }, 59]] as [Partial<Played>, Record<string, number>, number][]) {
      const r = zoned(set([slow], [zone(slow, z)]), params)
      on(r, 60)
      expect(Math.abs(cents(freq(run(r, 0.4).l, 4800, 14000), hz(to)))).toBeLessThan(0.1)
    }
  })
  it('gives its own level and place, and the knob goes on top', () => {
    const level = (more: Partial<Played>, params = {}) => { const r = zoned(set([s], [zone(s, more)]), params); on(r, 60); const { l, r: rr } = run(r, 0.3); return [db(rms(l, 4800)), db(rms(rr, 4800))] }
    const [l, r] = level({})
    expect(l).toBeCloseTo(r, 3)
    expect(level({ gain: -12 })[0] - l).toBeCloseTo(-12, 1)
    expect(level({ gain: -6 }, { 'sampler.level': 0.5 })[0] - l).toBeCloseTo(-12.02, 1)
    const [a, b] = level({ pan: -1 })
    expect(a - l).toBeCloseTo(3.01, 1)
    expect(b).toBeLessThan(-100)
  })
  it('ends where it ends, and Start and Length move inside it', () => {
    const lasts = (x: Float32Array) => x.findLastIndex((v) => Math.abs(v) > 1e-6) + 1, flat = sound(wave(48000, () => 0.5), 1)
    const play = (z: Partial<Played>, params = {}) => { const r = zoned(set([flat], [zone(flat, z)]), params); on(r, 60); return heard(r, 1.1) }
    for (const reverse of [false, true]) {
      expect(Math.abs(lasts(play({ from: 1000, to: 11000, reverse })) - 10000)).toBeLessThan(3)
      expect(Math.abs(lasts(play({ from: 1000, to: 11000, reverse }, { 'sampler.start': 0.5 })) - 5000)).toBeLessThan(3)
      expect(Math.abs(lasts(play({ from: 1000, to: 11000, reverse }, { 'sampler.start': 0.5, 'sampler.length': 0.2 })) - 2000)).toBeLessThan(3)
    }
  })
  it('fades in and out over the time it was given, and by itself only as long as a click takes', () => {
    const flat = sound(wave(48000, () => 0.5), 1), play = (z: Partial<Played>) => { const r = zoned(set([flat], [zone(flat, z)])); on(r, 60); return heard(r, 1.1) }
    const x = play({ fadeIn: 0.2, fadeOut: 0.4 }), y = play({})
    expect([x[4800], x[9700], x[28000], x[38400]].map((v) => v.toFixed(2))).toEqual(['0.25', '0.50', '0.50', '0.25'])
    expect(y[30]).toBeCloseTo(0.5, 5)
    expect(y[48000 - 80]).toBeCloseTo(0.5, 5)
    expect(Math.max(step(x), step(y))).toBeLessThan(0.022)
  })
})

describe('what lies outside a zone', () => {
  it('is never heard, however high the note: silence between loud noise stays exactly silent', () => {
    const d = noise(20000)
    d.fill(0, 8000, 12000)
    const s = sound(d)
    for (const reverse of [false, true]) for (const n of [60, 55, 64, 36, 67, 84, 108]) for (const mode of [0, 1, 2, 3]) {
      const r = zoned(set([s], [zone(s, { from: 8000, to: 12000, reverse })]), { 'sampler.mode': mode })
      on(r, n)
      expect(peak(heard(r, 0.15)), `${reverse} ${n} ${mode}`).toBe(0)
    }
  })
  it('and its own first and last frames are', () => {
    const d = new Float32Array(3000)
    d[1000] = 0.5
    d[1999] = 0.5
    const s = sound(d), play = (from: number, to: number) => { const r = zoned(set([s], [zone(s, { from, to })])); on(r, 60); return peak(heard(r, 0.06)) }
    expect(play(1000, 1100)).toBeGreaterThan(0.005)
    expect(play(1900, 2000)).toBeGreaterThan(0.005)
    expect(play(1001, 1999)).toBe(0)
  })
})

describe('loops', () => {
  const s = sound(sine(48000)), plain = zoned(set([s]))
  on(plain, 60)
  const p = run(plain, 0.4).l, slope = step(p, 2400), level = rms(p, 4800, 4800 + 3670)
  it.each([[false, 'round'], [true, 'round'], [false, 'back and forth'], [true, 'back and forth']] as const)('backwards %s, %s: the seam makes no step and keeps the level', (reverse, way) => {
    // Whole periods of the wave: both sides of the seam agree, and nothing may be added or lost.
    const T = RATE / HZ, from = Math.round(T * 20.25), to = Math.round(T * 60.25)
    for (const fade of [0.002, 0.02, 0.1]) {
      const r = zoned(set([s], [zone(s, { reverse, loop: { from, to, fade, way } })]))
      on(r, 60)
      const x = run(r, 2).l
      expect(step(x, 2400), `${fade}`).toBeLessThan(slope * 1.05)
      for (let i = 9600; i + 3670 < x.length; i += 500) expect(Math.abs(db(rms(x, i, i + 3670) / level)), `${fade} at ${i}`).toBeLessThan(0.15)
    }
  })
  it('that fit nowhere, with or without a fade, make no step either', () => {
    for (const reverse of [false, true]) for (const way of ['round', 'back and forth'] as const) for (const fade of [0, 0.002, 0.02]) for (const [from, to] of [[5000, 12345], [0, 9000], [40000, 48000], [0, 48000]]) {
      const r = zoned(set([s], [zone(s, { reverse, loop: { from, to, fade, way } })]))
      on(r, 60)
      expect(step(run(r, 1.5).l, 2400), `${reverse} ${way} ${fade} ${from}`).toBeLessThan(slope * 2.2)
    }
  })
  it('of noise keep their level, where a plain crossfade would lose 3 dB', () => {
    const q = sound(noise(48000)), r = zoned(set([q], [zone(q, { loop: { from: 20000, to: 30000, fade: 0.2, way: 'round' } })]))
    on(r, 60)
    const x = heard(r, 3), whole = rms(x, 2400, 9600)
    for (let i = 9600; i + 2400 < x.length; i += 2400) expect(Math.abs(db(rms(x, i, i + 2400) / whole))).toBeLessThan(1)
  })
  it('have exactly the length they were given, wherever there is sound beside them', () => {
    // A click in the loop comes back after just that time.
    const d = new Float32Array(48000)
    d[9500] = 0.8
    const q = sound(d)
    for (const [z, from, to] of [[{}, 8000, 12000], [{}, 8990, 12990], [{ from: 8900 }, 8900, 12900]] as [Partial<Played>, number, number][]) {
      const r = zoned(set([q], [zone(q, { ...z, loop: { from, to, fade: 0.01, way: 'round' } })]))
      on(r, 60)
      const x = heard(r, 1), hits = [...x.keys()].filter((i) => x[i] > 0.4)
      expect(hits.length).toBeGreaterThan(5)
      expect(new Set(hits.slice(2).map((h, i) => h - hits[i + 1]))).toEqual(new Set([4000]))
    }
  })
  it('of one cycle of a wave are a clean tone at every octave', () => {
    const saw = sound(wave(256, (i) => { let y = 0; for (let h = 1; h < 100; h++) y += Math.sin((2 * Math.PI * h * i) / 256) / h; return y * 0.3 })), root = 69 + 12 * Math.log2(RATE / 256 / 440)
    for (const reverse of [false, true]) for (const up of [0, 7, 12, 31]) {
      const r = zoned(set([saw], [zone(saw, { reverse, root: Math.round(root), loop: { from: 0, to: 256, fade: 0, way: 'round' } })]))
      on(r, Math.round(root) + up)
      const f = (RATE / 256) * 2 ** (up / 12), x = heard(r, 0.8)
      expect(Math.abs(cents(freq(x, 9600), f))).toBeLessThan(0.5)
      // Between two harmonics there is nothing.
      for (const h of [1.5, 2.5, 5.5]) expect(db(mag(x, f * h, 9600) / mag(x, f, 9600)), `${up} ${h}`).toBeLessThan(-60)
      expect(db(mag(x, f * 2, 9600) / mag(x, f, 9600))).toBeCloseTo(-6, 0)
    }
  })
  it('go round what the knobs leave when they cut the loop off, and the Mode knob makes one of any zone', () => {
    for (const mode of [1, 2]) for (const params of [{}, { 'sampler.start': 0.9 }, { 'sampler.length': 0.05 }, { 'sampler.start': 0.99, 'sampler.length': 0.01 }] as Record<string, number>[]) for (const loop of [undefined, { from: 5000, to: 9000, fade: 0.01, way: 'round' as const }]) {
      const r = zoned(set([s], [zone(s, loop ? { loop } : {})]), { ...params, 'sampler.mode': mode })
      on(r, 60)
      const x = heard(r, 2)
      expect(rms(x, 80000), JSON.stringify([mode, params, loop])).toBeGreaterThan(0.1)
      expect(peak(x)).toBeLessThan(0.8)
    }
  })
})

describe('a zone that plays to its end', () => {
  const s = sound(sine(24000)), kit = (more: Partial<Played> = {}) => set([s], [zone(s, { whole: true, ...more })])
  const lasts = (r: Rack) => heard(r, 1.2).findLastIndex((v) => Math.abs(v) > 1e-4) / RATE
  const tap = (z: ZoneSet, params = {}) => { const r = zoned(z, params); on(r, 60); run(r, 0.05); off(r, 60); return r }
  it('goes on when the key is up, also past the envelope, and then the voice is free', () => {
    const r = tap(kit())
    expect(rms(run(r, 0.3).l)).toBeGreaterThan(0.05)
    expect(r.parts[0].voiceCount).toBe(1)
    run(r, 0.5)
    expect(r.parts[0].voiceCount).toBe(0)
    const plain = tap(set([s]))
    expect(rms(run(plain, 0.3).l, 2400)).toBeLessThan(1e-5)
  })
  it('is ended by Stop, by Panic and by a voice that is needed', () => {
    for (const end of [(r: Rack) => r.stop(), (r: Rack) => r.panic()]) {
      const r = tap(kit())
      run(r, 0.05)
      end(r)
      run(r, 0.05)
      expect(rms(run(r, 0.1).l)).toBeLessThan(1e-5)
    }
    const r = zoned(kit())
    for (let n = 40; n < 60; n++) { on(r, n); run(r, 0.005); off(r, n) }
    expect(r.parts[0].voiceCount).toBe(8)
    run(r, 2)
    expect(r.parts[0].voiceCount).toBe(0)
  })
  it('lets its loop go with the key and plays on to the end', () => {
    for (const reverse of [false, true]) for (const way of ['round', 'back and forth'] as const) {
      const r = zoned(kit({ reverse, loop: { from: 8000, to: 16000, fade: 0.01, way } }))
      on(r, 60)
      const held = heard(r, 1.5)
      expect(rms(held, 60000)).toBeGreaterThan(0.1)
      off(r, 60)
      const x = heard(r, 1.2), end = x.findLastIndex((v) => Math.abs(v) > 1e-4) / RATE
      expect(end).toBeGreaterThan(0.16)
      expect(end).toBeLessThan(0.7)
      expect(step(x, 1, Math.floor(end * RATE))).toBeLessThan(0.03)
      expect(r.parts[0].voiceCount).toBe(0)
    }
  })
  it('holds nothing back when it is not heard, or when a cable starts the sampler', () => {
    const r = tap(kit())
    turn(r, 'mixer.sampler', 0)
    run(r, 0.25)
    expect(r.parts[0].voiceCount).toBe(0)
    const c = zoned(kit(), {}, 'lfo1.out>sampler.gate')
    on(c, 60); run(c, 0.3); off(c, 60); run(c, 0.3)
    expect(c.parts[0].voiceCount).toBe(0)
  })
  it('a note shorter than a block rings all the same, and so does the last one of a song', () => {
    const r = zoned(kit())
    on(r, 60)
    off(r, 60)
    expect(lasts(r)).toBeCloseTo(0.5, 2)
    const p = newProject()
    p.parts[0].params = { ...p.parts[0].params, ...ONLY }
    p.parts[0].patterns = [{ length: 4, lanes: [], notes: [note(3.5, 0.2, 60)] }]
    const { l } = renderJob({ score: p, samples: [kit()], rate: 24000, loops: 1, solo: -1, tail: 2 }), at = (3.5 * 15) / p.tempo
    expect(l.findLastIndex((v) => Math.abs(v) > 1e-3) / 24000 - at).toBeGreaterThan(0.49)
  })
})

describe('which zone answers', () => {
  it('goes by key and force, as in the editor', () => {
    const z = [zone(sound(sine(10)), { id: 0, lo: 40, hi: 50 }), zone(sound(sine(10)), { id: 1, lo: 50, hi: 60, force: [0.5, 1] })]
    for (let n = 38; n < 63; n++) for (const v of [0, 0.4, 0.5, 1]) expect(z.filter((x) => answers(x, n, v))).toEqual(answering(z as unknown as Zone[], n, v))
  })
  const played = (r: Rack, keys: number[]) => keys.map((n) => { on(r, n); const x = heard(r, 0.1); r.panic(); run(r, 0.02); return which(x) })
  it('a kit has a sound for each key and none for the others', () => {
    const t = tones(3), r = zoned(set(t, t.map((s, i) => zone(s, { lo: 36 + i, hi: 36 + i, root: 36 + i }))))
    expect(played(r, [36, 38, 37, 39, 36])).toEqual([0, 2, 1, -1, 0])
  })
  it('in turn: slices on every key follow each other, and two on one key take turns whatever else is struck', () => {
    const t = tones(4)
    expect(played(zoned(set(t)), [60, 60, 48, 60, 60].map((n) => (n === 48 ? 60 : n)))).toEqual([0, 1, 2, 3, 0])
    const r = zoned(set(t, t.map((s, i) => zone(s, { lo: i < 2 ? 36 : 38, hi: i < 2 ? 36 : 38, root: i < 2 ? 36 : 38 }))))
    expect(played(r, [36, 38, 36, 38, 36, 36])).toEqual([0, 2, 1, 3, 0, 1])
  })
  it('tied notes stay in their zone, and change to another only where they have to', () => {
    const t = tones(2, 48000), z = set(t, [zone(t[0], { hi: 64 }), zone(t[1], { lo: 65, root: 65 })])
    const r = zoned(z, { 'control.mode': LEGATO })
    on(r, 60); run(r, 0.1); on(r, 62); run(r, 0.05)
    expect(Math.abs(cents(freq(heard(r, 0.1)), 800 * 2 ** (2 / 12)))).toBeLessThan(2)
    on(r, 65)
    const x = heard(r, 0.1)
    expect(step(x)).toBeLessThan(0.12)
    expect(which(x)).toBe(1)
    const m = zoned(z, { 'control.mode': MONO })
    on(m, 60); run(m, 0.1); on(m, 65)
    expect(which(heard(m, 0.1))).toBe(1)
  })
  it.each(['turn', 'chance'] as const)('by %s, a song and its export choose alike, however it was played before', (pick) => {
    const t = tones(6, 1500), z = set(t, t.map((s) => zone(s, { whole: true })), pick)
    const p = newProject()
    p.parts[0].params = { ...p.parts[0].params, ...ONLY }
    p.parts[0].patterns = [{ length: 16, lanes: [], notes: Array.from({ length: 16 }, (_, i) => note(i, 0.5, 60)) }]
    const rate = 24000, live = new Rack(rate, p), blocks = Math.floor((rate * 3.9) / BLOCK)
    live.setSample(0, z)
    for (let i = 0; i < 40; i++) live.render()
    for (const n of [60, 64]) { live.liveOn(0, n, 0.8); for (let i = 0; i < 200; i++) live.render(); live.liveOff(0, n) }
    live.panic()
    for (let i = 0; i < 4000; i++) live.render()
    const l = new Float32Array(blocks * BLOCK)
    live.play(0)
    for (let i = 0; i < blocks; i++) { live.render(); l.set(live.L, i * BLOCK) }
    const x = renderJob({ score: p, samples: [z], rate, loops: 2, solo: -1, tail: 1 }).l
    expect(peak(x)).toBeGreaterThan(0.05)
    let most = 0
    // The export leaves out the time the limiter looks ahead.
    const shift = Limiter.LOOKAHEAD
    for (let i = 0; i + shift < l.length; i++) most = Math.max(most, Math.abs(l[i + shift] - x[i]))
    expect(db(most)).toBeLessThan(-80)
  })
})

describe('zones moved while they sound', () => {
  const s = sound(sine(96000)), base = zone(s, { loop: { from: 20000, to: 60000, fade: 0.01, way: 'round' } })
  const change = (r: Rack, more: Partial<Played>, pick = 'turn' as const) => r.setZones(0, { pick, zones: [{ ...base, ...more }] })
  it('neither cut the note nor click, whatever is moved, and the note stays where it was', () => {
    const r = zoned(set([s], [base]))
    on(r, 60)
    const still = step(run(r, 0.2).l, 2400)
    for (let i = 0; i < 60; i++) {
      change(r, { from: i * 60, to: 96000 - i * 100, loop: { from: 20000 + i * 50, to: 60000 - i * 300, fade: 0.01 + i / 3000, way: 'round' }, pan: i / 200 })
      expect(step(run(r, 1 / 60).l), `${i}`).toBeLessThan(still * 1.6)
      expect(r.parts[0].changing).toBe(false)
      expect(r.parts[0].voiceCount).toBe(1)
    }
    expect(rms(run(r, 0.1).l)).toBeGreaterThan(0.05)
  })
  it('smooth over what changes at once: another direction, way, level or edge behind the place', () => {
    for (const more of [{ reverse: true }, { gain: -12 }, { loop: undefined }, { loop: { from: 5000, to: 9000, fade: 0.01, way: 'round' as const } }, { loop: { ...base.loop!, way: 'back and forth' as const } }, { from: 30000 }, { to: 8000, loop: undefined }]) {
      const r = zoned(set([s], [base]))
      on(r, 60)
      const still = step(run(r, 0.25).l, 2400)
      change(r, more)
      // A tenth of the peak is what a two-millisecond fade makes at most.
      expect(step(run(r, 0.05).l), JSON.stringify(more)).toBeLessThan(still * 1.6)
    }
  })
  it('one that is taken away ends softly, the others stay, and a voice held for its end is let go', () => {
    const t = tones(2, 48000), r = zoned(set(t, t.map((x, i) => zone(x, { lo: 60 + i, hi: 60 + i, root: 60 + i, whole: true }))))
    on(r, 60); on(r, 61); run(r, 0.1); off(r, 60); off(r, 61); run(r, 0.1)
    expect(r.parts[0].voiceCount).toBe(2)
    r.setZones(0, { pick: 'turn', zones: [zone(t[1], { lo: 61, hi: 61, root: 61, whole: true })] })
    const x = run(r, 0.3).l
    expect(step(x)).toBeLessThan(0.05)
    expect(r.parts[0].voiceCount).toBe(1)
    expect(which(x)).toBe(1)
  })
  it('a held note goes on in the first zones it gets, and in the sample that follows them', () => {
    const r = zoned(set([s]))
    r.setZones(0, null)
    r.setSample(0, { data: sine(96000, 1200), rate: RATE, root: 0 })
    run(r, 0.1)
    on(r, 60)
    expect(Math.abs(cents(freq(run(r, 0.2).l, 2400), 1200))).toBeLessThan(2)
    r.setZones(0, set([s]))
    run(r, 0.1)
    expect(Math.abs(cents(freq(run(r, 0.2).l), HZ))).toBeLessThan(2)
  })
})

describe('any zones at all', () => {
  // Zones go up to 24 dB, a factor of 16, and a crossfade of opposite waves makes up for 6 dB at most.
  it('give finite sound that never runs away', () => {
    const R = new Rng(99), pickOf = <T>(x: readonly T[]) => x[Math.floor(R.next() * x.length)], sounds = [sound(noise(9000), 0), sound(sine(700), 1, 8000), sound(noise(17), 2, 192000), sound(wave(5000, () => 0.9), 3)]
    const any = (id: number): Played => {
      const s = pickOf(sounds), n = s.levels[0].length, at = () => Math.floor((R.next() * 1.3 - 0.1) * n), from = Math.max(0, at()), to = Math.max(from + 16, at()), a = Math.max(from, at()), way = pickOf(['round', 'back and forth'] as const)
      return zone(s, { id, from, to, root: Math.floor(R.next() * 128), tune: R.bi() * 100, gain: R.bi() * 24, pan: R.bi(), fadeIn: pickOf([0, 0, 0.01, 10]), fadeOut: pickOf([0, 0, 0.01, 10]), reverse: R.next() < 0.5, whole: R.next() < 0.5, ...(R.next() < 0.6 ? { loop: { from: a, to: Math.max(a + 16, at()), fade: pickOf([0, 0.001, 0.05, 10]), way } } : {}) })
    }
    for (let k = 0; k < 200; k++) {
      const z = set(sounds, [any(0), any(1)], pickOf(['turn', 'chance'] as const)), r = zoned(z, { 'mixer.grains': 0.5, 'sampler.mode': Math.floor(R.next() * 4), 'sampler.start': R.next() * 0.99, 'sampler.length': Math.max(0.01, R.next()), 'sampler.tune': Math.round(R.bi() * 24) }, '', () => {}, 24000)
      for (const n of [0, 60, 127, 36]) {
        on(r, n)
        const x = heard(r, 0.03)
        if (!x.every(Number.isFinite) || peak(x) > 32) throw new Error(`${k} ${n} ${peak(x)} ${JSON.stringify(z.zones)}`)
        r.setZones(0, { pick: 'turn', zones: [any(0), any(1)] })
        off(r, n)
      }
      const { l, r: rr } = run(r, 0.03)
      if (![...l, ...rr].every(Number.isFinite)) throw new Error(`${k}`)
    }
  })
})

describe('recordings that are missing', () => {
  it('leave the other zones playing, also in turn', () => {
    const t = tones(2, 24000), z = { ...set(t), sounds: [t[1]] }, r = zoned(z)
    for (let i = 0; i < 3; i++) { on(r, 60); expect(which(heard(r, 0.1))).toBe(1); r.panic(); run(r, 0.02) }
    const none = zoned({ ...z, sounds: [] })
    on(none, 60)
    expect(peak(heard(none, 0.1))).toBe(0)
  })
  it('one that is shorter than its zone plays what there is, and one that is empty nothing', () => {
    const s = sound(sine(4800)), r = zoned(set([s], [zone(s, { to: 1e9 }), zone(s, { id: 1, from: 5000, to: 6000, lo: 80 })]))
    on(r, 60)
    expect(heard(r, 0.3).findLastIndex((v) => Math.abs(v) > 1e-4) / RATE).toBeCloseTo(0.1, 2)
  })
})

describe('where it reads', () => {
  it('is told for the newest voice: the zone and the frame of the recording', () => {
    const t = tones(2, 48000), r = zoned(set(t, [zone(t[0], { id: 7, hi: 60 }), zone(t[1], { id: 9, lo: 61, root: 73, reverse: true })])), at = () => { const b = new Float32Array(2); const some = r.parts[0].reads(b, 0); return [some, ...b] }
    expect(at()).toEqual([false, -1, -1])
    on(r, 60)
    run(r, 0.25)
    expect(at()).toEqual([true, 7, 12000])
    on(r, 73)
    run(r, 0.25)
    expect(at()).toEqual([true, 9, 47999 - 12000])
    off(r, 73)
    run(r, 0.2)
    expect(at()).toEqual([true, 7, 33600])
    r.panic()
    run(r, 0.1)
    expect(at()).toEqual([false, -1, -1])
  })
})
