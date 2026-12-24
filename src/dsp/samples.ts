/** Built-in sampler content. Synthesized here from scratch, so nothing needs a licence. */
import { Rng, exp2, sin1 } from './math.ts'
import type { SampleData } from './voice.ts'

const SR = 44100
const C4 = 261.6255653
const make = (seconds: number) => new Float32Array(Math.round(seconds * SR))

function finish(d: Float32Array, peak = 0.85): Float32Array {
  let m = 0, mean = 0
  for (const x of d) mean += x
  mean /= d.length
  for (let i = 0; i < d.length; i++) { d[i] -= mean; m = Math.max(m, Math.abs(d[i])) }
  const g = m > 0 ? peak / m : 1
  const tail = Math.min(d.length >> 3, 1200)
  for (let i = 0; i < d.length; i++) {
    const left = d.length - i
    d[i] *= g * (left < tail ? left / tail : 1)
  }
  return d
}

/** Resonant band-pass, for noise colour and body. */
function bandpass(d: Float32Array, hz: number, q: number, from = 0, to = d.length) {
  const g = Math.tan((Math.PI * Math.min(hz, SR * 0.45)) / SR), k = 1 / q, a = 1 / (1 + g * (g + k))
  let s1 = 0, s2 = 0
  for (let i = from; i < to; i++) {
    const v3 = d[i] - s2, v1 = a * s1 + a * g * v3, v2 = s2 + g * v1
    s1 = 2 * v1 - s1
    s2 = 2 * v2 - s2
    d[i] = v1 * k
  }
}
function highpass(d: Float32Array, hz: number) {
  const c = Math.exp((-2 * Math.PI * hz) / SR)
  let x1 = 0, y = 0
  for (let i = 0; i < d.length; i++) { y = c * (y + d[i] - x1); x1 = d[i]; d[i] = y }
}
function lowpass(d: Float32Array, hz: number) {
  const c = 1 - Math.exp((-2 * Math.PI * hz) / SR)
  let y = 0
  for (let i = 0; i < d.length; i++) { y += (d[i] - y) * c; d[i] = y }
}

/** A soft struck tine: slightly stretched partials over a felt thump. */
function felt(): SampleData {
  const d = make(4), r = new Rng(11)
  const amps = [1, 0.42, 0.2, 0.13, 0.05, 0.035, 0.018, 0.01]
  amps.forEach((a, k) => {
    const h = k + 1, f = C4 * h * Math.sqrt(1 + 0.00042 * h * h), ph = r.next()
    const fast = 0.12 / h ** 0.6, slow = 1.7 / h ** 0.75
    for (let i = 0; i < d.length; i++) {
      const t = i / SR
      const env = (1 - Math.exp(-t / 0.0025)) * (0.55 * Math.exp(-t / fast) + 0.45 * Math.exp(-t / slow))
      d[i] += a * env * (sin1(ph + f * t) + 0.35 * sin1(ph + f * 1.0011 * t))
    }
  })
  const n = make(0.09)
  for (let i = 0; i < n.length; i++) n[i] = r.bi() * Math.exp(-i / SR / 0.012)
  lowpass(n, 900)
  for (let i = 0; i < n.length; i++) d[i] += n[i] * 1.1
  return { data: finish(d), rate: SR, root: 0 }
}

/** Seven singers on "ah", each with their own drift. */
function choir(): SampleData {
  const d = make(5), r = new Rng(23)
  const form = [[700, 110, 1], [1150, 130, 0.55], [2700, 220, 0.16], [3500, 300, 0.09]]
  for (let s = 0; s < 7; s++) {
    const cents = (s - 3) * 3.4 + r.bi() * 2, rate = 4.6 + r.next() * 1.1, vp = r.next(), dp = r.next()
    const f0 = C4 * exp2(cents / 1200), start = r.next() * 0.06
    for (let h = 1; h * f0 < 5200; h++) {
      const f = h * f0
      let a = 0
      for (const [c, w, g] of form) a += g * Math.exp(-(((f - c) / w) ** 2))
      a = (a + 0.05 / h) / h ** 0.35
      if (a < 0.004) continue
      let ph = r.next()
      for (let i = 0; i < d.length; i++) {
        const t = i / SR
        const vib = Math.min(1, Math.max(0, t - 0.35) * 2) * 0.0042 * sin1(vp + rate * t) + 0.0016 * sin1(dp + 0.31 * t)
        ph += (f * (1 + vib)) / SR
        if (t > start) d[i] += a * sin1(ph) * Math.min(1, (t - start) * 6)
      }
    }
  }
  return { data: finish(d, 0.8), rate: SR, root: 0 }
}

/** Breath across a bottle neck: tuned noise locking onto a soft tone. */
function bottle(): SampleData {
  const d = make(3), r = new Rng(37)
  for (let i = 0; i < d.length; i++) d[i] = r.bi()
  const dry = d.slice()
  bandpass(d, C4, 34)
  bandpass(dry, C4 * 3.02, 9)
  let ph = 0
  for (let i = 0; i < d.length; i++) {
    const t = i / SR, on = 1 - Math.exp(-t / 0.045), chiff = Math.exp(-t / 0.05)
    ph += (C4 * (1 + 0.012 * Math.exp(-t / 0.04) + 0.0015 * sin1(4.7 * t))) / SR
    d[i] = on * (d[i] * 5 + 0.5 * sin1(ph) + 0.06 * sin1(ph * 2) + 0.03 * sin1(ph * 3)) + dry[i] * (0.5 * chiff + 0.05 * on)
  }
  return { data: finish(d), rate: SR, root: 0 }
}

/** An ensemble bounced to worn tape: wow, flutter, soft top. */
function tape(): SampleData {
  const d = make(5), r = new Rng(51)
  const parts = [0, 0, 0, -12, 12]
  parts.forEach((semi, s) => {
    const f0 = C4 * exp2(semi / 12 + (r.bi() * 7) / 1200), g = semi === 0 ? 0.5 : 0.24, p1 = r.next(), p2 = r.next()
    const n = Math.floor(5200 / f0)
    for (let h = 1; h <= n; h++) {
      let ph = r.next()
      const a = (g / h) * Math.exp(-h * f0 * 0.00032) * (0.8 + 0.2 * r.next())
      for (let i = 0; i < d.length; i++) {
        const t = i / SR
        ph += (h * f0 * (1 + 0.0022 * sin1(p1 + 0.7 * t) + 0.0007 * sin1(p2 + (6.3 + s * 0.2) * t))) / SR
        d[i] += a * sin1(ph)
      }
    }
  })
  let hiss = 0
  for (let i = 0; i < d.length; i++) {
    const t = i / SR
    hiss += (r.bi() - hiss) * 0.35
    d[i] = Math.tanh(d[i] * 1.5) * (1 - Math.exp(-t / 0.09)) + hiss * 0.006
  }
  return { data: finish(d, 0.8), rate: SR, root: 0 }
}

/** Twelve hits on twelve pitch classes, laid out like a drum map. */
function kit(): SampleData {
  const r = new Rng(77)
  const noise = (sec: number, decay: number, hp: number, lp = 18000) => {
    const d = make(sec)
    for (let i = 0; i < d.length; i++) d[i] = r.bi()
    highpass(d, hp); highpass(d, hp)
    if (lp < 18000) lowpass(d, lp)
    for (let i = 0; i < d.length; i++) d[i] *= Math.exp(-i / SR / decay)
    return d
  }
  const tone = (sec: number, f0: number, f1: number, sweep: number, decay: number, drive = 1) => {
    const d = make(sec)
    let ph = 0
    for (let i = 0; i < d.length; i++) {
      const t = i / SR
      ph += (f1 + (f0 - f1) * Math.exp(-t / sweep)) / SR
      d[i] = Math.tanh(sin1(ph) * drive) * Math.exp(-t / decay) * Math.min(1, t * 1400)
    }
    return d
  }
  const metal = (sec: number, decay: number, hp: number) => {
    const d = make(sec)
    const fs = [205.3, 304.4, 369.6, 522.7, 540, 800]
    for (let i = 0; i < d.length; i++) {
      let s = 0
      for (const f of fs) s += sin1((f * 2.1 * i) / SR + 0.9 * sin1((f * 3.42 * i) / SR)) > 0 ? 1 : -1
      d[i] = s * 0.16 + r.bi() * 0.35
    }
    highpass(d, hp); highpass(d, hp); highpass(d, hp * 0.7)
    for (let i = 0; i < d.length; i++) d[i] *= Math.exp(-i / SR / decay)
    return d
  }
  const mix = (...xs: [Float32Array, number][]) => {
    const d = new Float32Array(Math.max(...xs.map(([x]) => x.length)))
    for (const [x, g] of xs) for (let i = 0; i < x.length; i++) d[i] += x[i] * g
    return d
  }
  const clap = make(0.4)
  {
    const n = noise(0.4, 10, 700, 6500)
    for (let i = 0; i < clap.length; i++) {
      const t = i / SR
      let e = 0
      for (const s of [0, 0.011, 0.022]) if (t >= s) e = Math.max(e, Math.exp(-(t - s) / 0.004))
      if (t >= 0.031) e = Math.max(e, Math.exp(-(t - 0.031) / 0.075))
      clap[i] = n[i] * e
    }
    bandpass(clap, 1250, 0.9)
  }
  const cow = make(0.4)
  for (let i = 0; i < cow.length; i++) cow[i] = ((sin1((562 * i) / SR) > 0 ? 1 : -1) + (sin1((845 * i) / SR) > 0 ? 1 : -1)) * Math.exp(-i / SR / 0.075)
  bandpass(cow, 1200, 1.4)
  const shaker = noise(0.16, 10, 5200)
  for (let i = 0; i < shaker.length; i++) { const t = i / SR; shaker[i] *= Math.sin(Math.min(1, t / 0.09) * Math.PI) ** 2 }

  const hits: [Float32Array, number][] = [
    [mix([tone(0.5, 210, 47, 0.028, 0.17, 1.9), 1], [noise(0.02, 0.003, 1800), 0.22]), 0.95], // C  kick
    [mix([tone(0.09, 1750, 1680, 0.01, 0.014), 0.8], [noise(0.09, 0.006, 1500), 0.5]), 0.6], // C# rim
    [mix([tone(0.3, 330, 186, 0.018, 0.075), 0.7], [noise(0.34, 0.085, 1100, 9500), 0.9]), 0.8], // D  snare
    [clap, 0.72], // D# clap
    [tone(0.55, 150, 82, 0.05, 0.19, 1.3), 0.8], // E  low tom
    [tone(0.45, 215, 122, 0.045, 0.15, 1.3), 0.78], // F  mid tom
    [metal(0.12, 0.022, 7200), 0.5], // F# closed hat
    [tone(0.38, 300, 176, 0.04, 0.12, 1.3), 0.76], // G  high tom
    [shaker, 0.42], // G# shaker
    [mix([metal(1.6, 0.42, 4200), 1], [noise(1.6, 0.5, 5200), 0.5]), 0.5], // A  crash
    [metal(0.6, 0.15, 6600), 0.5], // A# open hat
    [cow, 0.5], // B  bell
  ]
  const total = hits.reduce((n, [h]) => n + h.length, 0)
  const data = new Float32Array(total), slices: number[] = []
  let at = 0
  for (const [h, level] of hits) {
    slices.push(at)
    finish(h, level)
    data.set(h, at)
    at += h.length
  }
  return { data, rate: SR, root: 0, slices }
}

const makers = [felt, choir, bottle, tape, kit]
const cache: (SampleData | undefined)[] = []
/** Index matches the SAMPLE selector. The last position is the user's own file. */
export function builtinSample(i: number): SampleData | null {
  const m = makers[i]
  if (!m) return null
  return (cache[i] ??= m())
}
export const USER_SAMPLE = makers.length
