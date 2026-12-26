import { describe, expect, it } from 'vitest'
import { FULL, cutOut, faded, follow, normalised, peakOf, reversed } from '../../src/sampling/change.ts'
import { beginnings } from '../../src/sampling/slices.ts'
import { stretched } from '../../src/sampling/stretch.ts'
import { wholeZone } from '../../src/sampling/zone.ts'

const R = 48000, ramp = Float32Array.from({ length: 1000 }, (_, i) => i / 2000), zone = (from: number, to: number, more = {}) => wholeZone({ key: 'a'.repeat(64), name: 'S', frames: 1000 }, { from, to, ...more })

describe('changes that make a new recording', () => {
  it('leave the first as it was', () => {
    const d = [ramp.slice(), ramp.slice()]
    cutOut(d, 10, 500); normalised(d, 10, 500); reversed(d, 10, 500); faded(d, 10, 500, 50, 50); stretched(d, R, 1.5)
    expect(d).toEqual([ramp, ramp])
  })
  it('take zones along to where their sound went', () => {
    const loop = { from: 300, to: 400, fade: 0.1, way: 'round' as const }, z = zone(200, 600, { loop, fadeIn: 0.001, fadeOut: 0.002 }), key = 'b'.repeat(64)
    expect(follow(z, cutOut([ramp], 200, 600), key)).toMatchObject({ key, from: 0, to: 400, loop: { from: 100, to: 200 } })
    // Cut out of its middle, or beside it, the zone plays all of what was cut, and a loop that is not in it is gone.
    expect(follow(z, cutOut([ramp], 700, 900), key)).toEqual({ ...z, key, from: 0, to: 200, loop: undefined })
    expect(follow(z, faded([ramp], 200, 600, 48, 96), key)).toMatchObject({ from: 0, to: 400, fadeIn: 0, fadeOut: 0, loop: { from: 100, to: 200 } })
    const back = reversed([ramp], 100, 700), y = follow(z, back, key)
    expect(y).toMatchObject({ from: 100, to: 500, loop: { from: 300, to: 400 }, fadeIn: 0.002, fadeOut: 0.001 })
    expect([...back.data[0].slice(y.from, y.to)].reverse()).toEqual([...ramp.slice(200, 600)])
  })
  it('normalise to one decibel under full, channels alike, and refuse silence', () => {
    const m = normalised([ramp, ramp.map((v) => v / 2)], 0, 500)!
    expect(peakOf(m.data)).toBeCloseTo(FULL, 5)
    expect(m.data[1][400] / m.data[0][400]).toBeCloseTo(0.5, 5)
    expect(normalised([new Float32Array(100)], 0, 100)).toBeNull()
  })
  it('fade from and to nothing and leave the middle alone', () => {
    const one = new Float32Array(1000).fill(1), { data: [x] } = faded([one], 0, 1000, 100, 200)
    expect([x[0], x[999], x[500], x[100], x[799]]).toEqual([0, 0, 1, 1, 1])
    expect(x[50]).toBeCloseTo(Math.SQRT1_2, 3)
    expect(faded([one], 0, 100, 5000, 5000).data[0].every(Number.isFinite)).toBe(true)
  })
})

/** Level and pitch of one partial, every 50 ms, without the first and last. */
function partial(x: Float32Array, f: number, seconds = 0.1) {
  const W = Math.round(seconds * R), out: { a: number; p: number }[] = []
  for (let s = 0; s + W <= x.length; s += W / 2) {
    let a = 0, b = 0, w = 0
    for (let i = 0; i < W; i++) { const g = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / W), t = (2 * Math.PI * f * (s + i)) / R; a += x[s + i] * g * Math.cos(t); b -= x[s + i] * g * Math.sin(t); w += g }
    out.push({ a: (2 * Math.hypot(a, b)) / w, p: Math.atan2(b, a) })
  }
  const mid = out.slice(2, -2), turn = mid.slice(1).reduce((d, q, i) => { const e = q.p - mid[i].p; return d + e - 2 * Math.PI * Math.round(e / 2 / Math.PI) }, 0) / (mid.length - 1)
  return { dB: mid.map((q) => 20 * Math.log10(q.a)), cents: 1200 * Math.log2(1 + turn / (2 * Math.PI) / (W / 2 / R) / f) }
}
const tone = (seconds: number, f: (t: number) => number) => Float32Array.from({ length: Math.round(seconds * R) }, (_, i) => f(i / R)), sin = (f: number, t: number) => Math.sin(2 * Math.PI * f * t)
const RATIOS = [0.5, 0.77, 1.25, 1.6, 2]

describe('stretching in time', () => {
  // Measured on 26 December 2026: 0.01 cents, 0.01 dB. The limits asked for are 2 cents and 1 dB.
  it.each([55, 440, 5000])('keeps the pitch and the level of a tone of %i Hz, and has exactly the length asked for', (f) => {
    for (const r of RATIOS) {
      const x = tone(1.5, (t) => 0.5 * sin(f, t)), { data: [y] } = stretched([x], R, r), m = partial(y, f)
      expect(y.length).toBe(Math.round(x.length * r))
      expect(Math.abs(m.cents), `${r}`).toBeLessThan(0.1)
      for (const v of m.dB) expect(Math.abs(v + 6.02), `${r}`).toBeLessThan(0.1)
    }
  })
  // The lowest two are a minor third at 139 Hz, 26 Hz apart. Measured: 0.6 dB at most.
  it('lets a chord stand still', () => {
    const chord = [138.59, 164.81, 220, 277.18, 329.63, 440], x = tone(2.5, (t) => chord.reduce((s, f, i) => s + 0.1 * sin(f, t + i * 0.013), 0))
    for (const r of RATIOS) for (const f of chord) { const { dB } = partial(stretched([x], R, r).data[0], f, 0.2); expect(Math.max(...dB) - Math.min(...dB), `${f} Hz at ${r}`).toBeLessThan(1) }
  })
  it('keeps every attack of a drum once, unchanged, and in time', () => {
    let seed = 7
    const rnd = Float32Array.from({ length: 2 * R }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1), at = Array.from({ length: 8 }, (_, k) => 0.02 + k * 0.24)
    const x = tone(2, (t) => at.reduce((v, s, k) => { const u = t - s; return u < 0 ? v : v + (k % 2 ? rnd[Math.round(t * R)] * Math.exp(-u * 40) * 0.5 : sin(50 + 90 * Math.exp(-u * 40), u) * Math.exp(-u * 14) * 0.8 + rnd[Math.round(t * R)] * Math.exp(-u * 900) * 0.3) }, 0))
    const rms = (d: Float32Array, i: number, n: number) => Math.sqrt(d.subarray(i, i + n).reduce((s, v) => s + v * v, 0) / n)
    for (const r of RATIOS) {
      const { data: [y] } = stretched([x], R, r), found = beginnings(y, R, 0, y.length, 0.45, 128, 0)
      expect(found, `once each at ${r}`).toHaveLength(9)
      at.forEach((s, k) => {
        const a = Math.round(s * R), b = Math.round(s * r * R)
        expect(Math.abs(found[k + 1] - b), `in time, ${k} at ${r}`).toBeLessThan(R * 0.001)
        // Ten milliseconds of the attack against the original: 1 is the same.
        let c = 0
        for (let i = 0; i < 480; i++) c += x[a + i] * y[b + i]
        expect(c / 480 / rms(x, a, 480) / rms(y, b, 480), `unchanged, ${k} at ${r}`).toBeGreaterThan(0.98)
        // Nothing of it is heard before it. Measured: 2 dB more than in the original at most.
        if (k) expect(20 * Math.log10(rms(y, b - 480, 400) / rms(x, a - 480, 400)), `before, ${k} at ${r}`).toBeLessThan(6)
      })
    }
  })
  it('keeps two channels together', () => {
    const l = tone(1, (t) => 0.4 * sin(300, t)), r = tone(1, (t) => 0.4 * sin(300, t + 0.0007)), { data } = stretched([l, r], R, 1.4), i = R / 2
    const lag = (a: Float32Array, b: Float32Array, at: number) => { let best = 0, top = -Infinity; for (let s = -60; s <= 60; s++) { let c = 0; for (let k = 0; k < 2000; k++) c += a[at + k] * b[at + k + s]; if (c > top) { top = c; best = s } } return best }
    expect(lag(data[0], data[1], i)).toBe(lag(l, r, i))
  })
  it('gives silence for silence, and does nothing at 100 %', () => {
    expect(stretched([new Float32Array(9000)], R, 2).data[0].every((v) => v === 0)).toBe(true)
    expect(stretched([ramp], R, 1).data[0]).toEqual(ramp)
    for (const n of [1, 16, 300]) for (const r of RATIOS) expect(stretched([ramp.slice(0, n)], R, r).data[0].every(Number.isFinite), `${n} frames at ${r}`).toBe(true)
  })
})
