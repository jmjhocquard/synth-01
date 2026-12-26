import { describe, expect, it } from 'vitest'
import { finish } from '../../src/audio/finish.ts'
import { type Stretch, noteOf, planOf } from '../../src/audio/plan.ts'
import { type RenderJob, jobSeconds, renderJob } from '../../src/audio/render.ts'
import { DEMOS } from '../../src/content/demos.ts'
import { Limiter } from '../../src/dsp/fx.ts'
import { BLOCK } from '../../src/dsp/math.ts'
import { Rack } from '../../src/dsp/rack.ts'
import { builtinSample } from '../../src/dsp/samples.ts'
import { type Project, newPart, newProject } from '../../src/project/schema.ts'
import { mustParam } from '../../src/spec/instrument.ts'
import { note, wire } from './rigs.ts'
import { PLAIN, cents, db, peak, rms } from './util.ts'

const samplesOf = (p: Project) => p.parts.map((x) => builtinSample(x.params['sampler.sample']))
const render = (p: Project, more: Partial<RenderJob> = {}) => renderJob({ score: p, samples: samplesOf(p), rate: 48000, loops: 1, solo: -1, tail: 12, ...more })
/** One instrument with a plain sound and one pattern. */
function plain(more: Record<string, number>, notes = [note(0, 15, 57)], cables = ''): Project {
  for (const id in more) mustParam(id)
  const p = newProject('Plain'), x = newPart(0)
  p.parts = [{ ...x, level: 0.8, params: { ...x.params, ...PLAIN, 'delay.on': 0, 'reverb.on': 0, ...more }, cables: wire(cables), patterns: [{ length: 16, lanes: [], notes }] }]
  return p
}
/** Fundamental by zero crossings, at any rate. */
function hz(x: Float32Array, rate: number, a: number, b: number) {
  let first = -1, last = -1, n = 0
  for (let i = Math.round(a * rate) + 1; i < b * rate; i++) if (x[i - 1] < 0 && x[i] >= 0) { const t = i - x[i] / (x[i] - x[i - 1]); if (first < 0) first = t; else n++; last = t }
  return (n * rate) / (last - first)
}
const level = (x: Float32Array, rate: number, a: number, b: number) => db(rms(x, Math.round(a * rate), Math.round(b * rate)))
/** The part of a sound that ears hear, by a gentle low pass at 9 kHz, so that what lies above 22 kHz at high rates is not counted. */
function heard(x: Float32Array, rate: number) {
  const a = 1 - Math.exp((-2 * Math.PI * 9000) / rate), y = new Float32Array(x.length)
  let p = 0, q = 0
  for (let i = 0; i < x.length; i++) { p += a * (x[i] - p); q += a * (p - q); y[i] = q }
  return y
}

describe('the engine at every rate an export offers', () => {
  const RATES = [44100, 88200, 96000]
  it.each(RATES)('%i Hz: a tone, a sample, a filter, an envelope and an echo are what they are at 48 kHz', (rate) => {
    const two = (p: Project) => [render(p, { rate, open: true }).l, render(p, { open: true }).l] as const
    // Tones over five octaves.
    for (const n of [33, 57, 93]) {
      const [x, y] = two(plain({ 'oscA.wave': 0 }, [note(0, 15, n)]))
      expect(Math.abs(cents(hz(x, rate, 0.2, 1.6), 440 * 2 ** ((n - 69) / 12))), `key ${n}`).toBeLessThan(1)
      expect(level(x, rate, 0.2, 1.6)).toBeCloseTo(level(y, 48000, 0.2, 1.6), 0)
      expect(x.length / rate).toBeCloseTo(y.length / 48000, 1)
    }
    // A built-in sample keeps its pitch and its level.
    const sampler = { 'mixer.a': 0, 'mixer.sampler': 0.8, 'sampler.sample': 0 }
    const [a, b] = two(plain(sampler, [note(0, 4, 60)]))
    expect(Math.abs(level(a, rate, 0, 0.4) - level(b, 48000, 0, 0.4))).toBeLessThan(0.3)
    expect(Math.abs(cents(hz(heard(a, rate), rate, 0.02, 0.3), hz(heard(b, 48000), 48000, 0.02, 0.3)))).toBeLessThan(25)
    // A filter lets the same amount through, noise is as loud to the ear, and an envelope takes as long.
    for (const more of [{ 'filter.cutoff': 700, 'filter.res': 0.5 }, { 'mixer.a': 0, 'mixer.noise': 0.7 }, { 'env2.sustain': 0, 'env2.decay': 0.5 }] as Record<string, number>[]) {
      const [x, y] = two(plain(more))
      expect(Math.abs(level(heard(x, rate), rate, 0.3, 1.5) - level(heard(y, 48000), 48000, 0.3, 1.5)), Object.keys(more).join()).toBeLessThan(0.6)
    }
    // The first echo of a click-like note comes after exactly its time.
    const [e] = two(plain({ 'delay.on': 1, 'delay.sync': 0, 'delay.time': 0.5, 'delay.mix': 0.5, 'delay.feedback': 0 }, [note(0, 0.3, 69)]))
    const start = e.findIndex((v) => Math.abs(v) > 0.01), again = e.findIndex((v, i) => i > 0.3 * rate && Math.abs(v) > 0.004)
    expect((again - start) / rate).toBeCloseTo(0.5, 2)
  })
  it('a whole song is as loud at 88.2 and 96 kHz as at 48', () => {
    const p = { ...DEMOS.find((d) => d.id === 'parade')!.build(), mode: 'pattern' as const }, base = render(p)
    for (const rate of [88200, 96000]) {
      const x = render(p, { rate })
      expect(Math.abs(db(rms(x.l)) - db(rms(base.l)))).toBeLessThan(0.3)
      expect(peak(x.l)).toBeLessThanOrEqual(0.892)
    }
  })
})

describe('a stretch of a song', () => {
  /** Three bars, then two: held notes, chance and an echo that reach over every border. */
  const p = plain({ 'env2.release': 0.4, 'delay.on': 1, 'delay.mix': 0.3 }, [note(0, 6, 48), { ...note(4, 2, 55), probability: 0.5 }, { ...note(8, 2, 60), probability: 0.5 }, note(14, 3, 64)])
  p.scenes = [{ steps: 48, patterns: [0] }, { steps: 32, patterns: [0] }]
  p.tempo = 125
  const step = (15 / 125) * 48000, whole = render({ ...p, mode: 'song' }, { tail: 0 })
  const step16 = (x: Float32Array, k: number) => Math.max(-50, db(rms(x, Math.round(k * step), Math.round((k + 1) * step))))
  const cut = (s: Stretch) => {
    const x = planOf(p, s, 1), job = { score: x.score, tail: 0 }, r = render(x.score, job)
    return finish(r.l as Float32Array<ArrayBuffer>, r.r as Float32Array<ArrayBuffer>, 48000, { end: 'cut', skip: Math.round(x.start * step), body: Math.round(x.steps * step), channels: 2, limit: false, peak: null }).data[0]
  }
  it.each([[{ of: 'bars', from: 2, to: 4 }, 16, 64], [{ of: 'scene', scene: 1 }, 48, 80], [{ of: 'bars', from: 5, to: 5 }, 64, 80], [{ of: 'song' }, 0, 80]] as [Stretch, number, number][])('%o is that stretch of the whole song, sample for sample', (s, from, to) => {
    const x = cut(s), y = whole.l.slice(Math.round(from * step), Math.round(to * step)), n = x.length - 150
    expect(x.length).toBe(y.length)
    expect(rms(y)).toBeGreaterThan(0.01)
    expect(x.slice(0, n)).toEqual(y.slice(0, n))
    // It falls to zero within three milliseconds instead of being cut with a click.
    expect(Math.abs(x[x.length - 1])).toBe(0)
  })
  it('as a loop it starts clean, and chance decides as it does in the song', () => {
    const x = planOf(p, { of: 'bars', from: 2, to: 4 }, 1), alone = render(x.score, { from: x.start, tail: 0 }), before = render({ ...p, mode: 'song' }, { tail: 0 }).l.subarray(16 * step)
    expect(alone.l.length).toBe(48 * step)
    // Oscillators run on, so levels are compared and not phases; the first bar still holds the echoes of the one before, in the song.
    for (let k = 16; k < 47; k++) expect(Math.abs(step16(alone.l, k) - step16(before, k)), `step ${k}`).toBeLessThan(1.5)
    // Clean: the note held over from the first bar is not in it.
    expect(step16(alone.l, 0)).toBeLessThan(step16(before, 0))
  })
})

describe('a loop', () => {
  it('closes: it is what is heard on the fourth time round', () => {
    const p = plain({ 'delay.on': 1, 'delay.mix': 0.4, 'delay.feedback': 0.6, 'env2.release': 0.5 }, [note(0, 2, 45), note(12, 4, 57)]), n = Math.round(jobSeconds({ score: p, loops: 1 }) * 48000)
    const once = render(p, { open: true }), many = render(p, { open: true, loops: 4, tail: 0 }), x = finish(once.l as never, once.r as never, 48000, { end: 'loop', skip: 0, body: n, channels: 2, limit: false, peak: null })
    expect(once.l.length).toBeGreaterThan(n * 1.5)
    expect(x.data[0].length).toBe(n)
    const steady = many.l.subarray(3 * n)
    // A cable-free sound has oscillators that run on, so levels are compared, not phases.
    for (let k = 0; k < 16; k++) { const a = Math.round((k * n) / 16), b = Math.round(((k + 1) * n) / 16), d = db(rms(x.data[0], a, b)) - db(rms(steady, a, b)); expect(Math.abs(d), `step ${k}`).toBeLessThan(1.5) }
  })
  it('passes the limiter as if it had always been going round, also at the seam', () => {
    const n = 48000, make = () => Float32Array.from({ length: n + 5000 }, (_, i) => 1.4 * Math.sin((2 * Math.PI * 100 * i) / 48000)) as Float32Array<ArrayBuffer>
    const x = finish(make(), make(), 48000, { end: 'loop', skip: 0, body: n, channels: 2, limit: true, peak: null }), l = new Limiter(48000), a = make().subarray(0, n), b = make().subarray(0, n)
    // The reference: five times round through a limiter in one go.
    for (let i = 0; i < 5000; i++) { a[i] *= 2; b[i] *= 2 }
    const five = new Float32Array(n * 5), other = new Float32Array(n * 5)
    for (let k = 0; k < 5; k++) { five.set(a, k * n); other.set(b, k * n) }
    l.process(five, other, five.length)
    const want = five.subarray(3 * n + Limiter.LOOKAHEAD, 4 * n + Limiter.LOOKAHEAD)
    expect(peak(x.data[0].map((v, i) => v - want[i]))).toBeLessThan(1e-3)
    expect(peak(x.data[0])).toBeLessThanOrEqual(0.8911)
    expect(x.held).toBeLessThan(0.7)
  })
  it('a tail longer than the loop goes round more than once', () => {
    const one = () => new Float32Array(35).fill(1) as Float32Array<ArrayBuffer>
    expect([...finish(one(), one(), 48000, { end: 'loop', skip: 0, body: 10, channels: 1, limit: false, peak: null }).data[0]]).toEqual([4, 4, 4, 4, 4, 3, 3, 3, 3, 3])
  })
})
describe('what is done to it afterwards', () => {
  const pair = () => [new Float32Array([0.5, -0.2, 0]), new Float32Array([0.1, -0.4, 0])] as [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>], keep = { end: 'tail', skip: 0, body: 3, limit: false } as const
  it('one channel is the middle of both', () => { const x = finish(...pair(), 48000, { ...keep, channels: 1, peak: null }); expect([...x.data[0]].map((v) => Number(v.toFixed(4)))).toEqual([0.3, -0.3, 0]); expect([x.data.length, x.gain]).toEqual([1, 1]) })
  it('a peak is reached exactly and the gain is told; silence stays silence', () => {
    const x = finish(...pair(), 48000, { ...keep, channels: 2, peak: 1 })
    expect([peak(x.data[0]), x.gain, x.peak]).toEqual([1, 2, 1])
    expect(x.data[1][1]).toBeCloseTo(-0.8)
    expect(finish(new Float32Array(9), new Float32Array(9), 48000, { ...keep, channels: 2, peak: 1 }).gain).toBe(1)
  })
})

describe('one note of a sound', () => {
  const p = plain({ 'env2.release': 0.02, 'vca.velocity': 1 }, [])
  p.swing = 0.66
  p.parts.push({ ...newPart(1), patterns: [{ length: 64, lanes: [], notes: [note(0, 60, 40)] }] })
  const one = (chord: 'one' | 'minor', held: number, force: number) => { const x = noteOf(p, 0, 57, { chord, held, force }); return { x, r: render(x.score, { solo: 0, open: true }) } }
  it('is as long as asked for, whatever the swing, on the right key, and nothing else plays', () => {
    for (const held of [0.05, 0.73, 3.3]) {
      const { x, r } = one('one', held, 0.8), end = r.l.findLastIndex((v) => Math.abs(v) > 0.002) / 48000
      expect(x.seconds).toBe(held)
      expect(end).toBeGreaterThan(held - 0.01)
      expect(end).toBeLessThan(held + 0.15)
      if (held > 0.5) expect(Math.abs(cents(hz(r.l, 48000, 0.1, held - 0.1), 220))).toBeLessThan(1)
    }
  })
  it('a chord is louder than a note, and a hard key louder than a soft one', () => {
    const soft = rms(one('one', 1, 0.2).r.l), hard = rms(one('one', 1, 1).r.l)
    expect(hard).toBeGreaterThan(soft * 1.5)
    expect(rms(one('minor', 1, 1).r.l)).toBeGreaterThan(hard * 1.3)
  })
  it('does not touch the project', () => expect([p.parts[0].patterns[0].notes, p.scenes]).toEqual([[], []]))
})

it('live playback and an export of the same song are the same samples', () => {
  const p = { ...DEMOS.find((d) => d.id === 'parade')!.build(), mode: 'song' as const, loopSong: false }, x = planOf(p, { of: 'bars', from: 1, to: 2 }, 1), file = render(x.score, { tail: 0 })
  // As the audio thread does it: eight seats, a metronome beside the music, and the speakers muted.
  const rack = new Rack(48000, p, 8)
  for (const [i, q] of p.parts.entries()) rack.setSample(i, builtinSample(q.params['sampler.sample']), true)
  rack.metronome.settings = { ...rack.metronome.settings, on: true }
  rack.muted = true
  const live = new Float32Array(file.l.length + 1024)
  rack.play(0)
  for (let n = 0; n + BLOCK <= live.length; n += BLOCK) { rack.render(); live.set(rack.L, n) }
  const same = live.subarray(Limiter.LOOKAHEAD, file.l.length - 256), late = same.reduce((m, v, i) => Math.max(m, Math.abs(v - file.l[i])), 0)
  expect(rms(file.l)).toBeGreaterThan(0.02)
  expect(db(late)).toBeLessThan(-100)
})
