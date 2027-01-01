/**
 * Stretching in time without changing pitch: a phase vocoder that keeps attacks. The sound is taken apart between its beginnings. The first
 * milliseconds after each are copied as they are and land exactly where the new time puts them; only what rings after them is stretched, by the
 * spectra of short overlapping windows. In each window the partials turn on with the pitch they have, and what lies around a partial turns with
 * it, in all channels alike (Puckette's phase-locked vocoder). A slice made at a beginning is therefore at its place after stretching too.
 * It was chosen over joining pieces of the wave where they look alike (WSOLA). That keeps a vibrato and a single tone just as well, but chords
 * tremble by 1 to 3 dB, and sound from before an attack leaks into it. What this one is not good at: a voice or a solo with a fast vibrato gets a
 * flatter one, and soft beginnings that are not found are smeared over a tenth of a second. Noise and applause are known to turn metallic with it; that was not measured.
 */
import { beginnings } from './slices.ts'

export const SLOWEST = 2, FASTEST = 0.5
/** Seconds of sound for one go: a worker holds the sound twice, and the result up to twice as long. */
export const LONGEST_STRETCH = 300

/** Complex Fourier transform in place, `n` a power of two. */
export function fourier(n: number): (re: Float64Array, im: Float64Array) => void {
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n), bits = Math.log2(n)
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = Math.sin((2 * Math.PI * i) / n) }
  for (let i = 0; i < n; i++) rev[i] = (rev[i >> 1] >> 1) | ((i & 1) << (bits - 1))
  return (re, im) => transform(n, cos, sin, rev, re, im)
}
/** The tables are handed over and not taken from around the function: WebKit made code ten times slower of that. */
function transform(n: number, cos: Float64Array, sin: Float64Array, rev: Uint32Array, re: Float64Array, im: Float64Array) {
  for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t } }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2, step = n / size
    for (let i = 0; i < n; i += size) for (let j = 0, k = 0; j < half; j++, k += step) {
      const a = i + j, b = a + half, c = cos[k], s = sin[k], x = re[b] * c + im[b] * s, y = im[b] * c - re[b] * s
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y
    }
  }
}

/** One piece between two beginnings, `from` to `to`, made `long` frames long. What lies outside is mirrored in, so that the next attack is not heard early. */
function piece(d: readonly Float32Array[], from: number, to: number, long: number, keep: number, size: number, full: number, fft: ReturnType<typeof fourier>, tick: () => void): Float32Array[] {
  const n = to - from, out = d.map(() => new Float32Array(long)), C = d.length
  keep = Math.min(keep, n, long)
  for (let c = 0; c < C; c++) for (let i = 0; i < keep; i++) out[c][i] = d[c][from + i]
  if (keep >= long) return out
  if (long === n) { for (let c = 0; c < C; c++) out[c].set(d[c].subarray(from, to)); return out }
  const half = size / 2, hop = Math.round(size / DEEP), win = new Float64Array(size), at = (x: Float32Array, i: number) => { if (n < 2) return x[from]; const p = 2 * (n - 1); let k = ((i % p) + p) % p; if (k >= n) k = p - k; return x[from + k] }
  for (let i = 0; i < size; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size)
  // Where in the piece the sound of a moment of the result comes from: the kept part as it is, the rest evenly.
  const speed = (n - keep) / (long - keep), source = (t: number) => (t <= keep ? t : keep + (t - keep) * speed)
  const N = full / 2 + 1, now = d.map(() => [new Float64Array(full), new Float64Array(full)] as const), aRe = d.map(() => new Float64Array(N)), aIm = d.map(() => new Float64Array(N)), bRe = d.map(() => new Float64Array(N)), bIm = d.map(() => new Float64Array(N))
  const lastRe = d.map(() => new Float64Array(N)), lastIm = d.map(() => new Float64Array(N)), mag = new Float64Array(N), sum = d.map(() => new Float64Array(long)), weight = new Float64Array(long)
  let first = true
  for (let t = keep - half; t < long + half; t += hop) {
    const s = Math.round(source(t))
    for (let c = 0; c < C; c++) {
      // Two real windows in one transform: the one here, and the one a hop earlier in the recording.
      const [re, im] = now[c], x = d[c]
      for (let i = 0; i < size; i++) { const w = win[i]; re[i] = at(x, s - half + i) * w; im[i] = at(x, s - half - hop + i) * w }
      re.fill(0, size); im.fill(0, size)
      fft(re, im)
      for (let k = 0; k < N; k++) {
        const j = (full - k) % full, p = re[k], q = im[k], r = re[j], u = im[j]
        aRe[c][k] = (p + r) / 2; aIm[c][k] = (q - u) / 2; bRe[c][k] = (q + u) / 2; bIm[c][k] = (r - p) / 2
      }
    }
    if (!first) {
      for (let k = 0; k < N; k++) { let m = 0; for (let c = 0; c < C; c++) m += aRe[c][k] ** 2 + aIm[c][k] ** 2; mag[k] = m }
      // Every bin belongs to the peak it leans on. The turn of the peak is that of its loudest channel, given to all.
      let from = 0, peak = -1
      const turn = (p: number, a: number, b: number) => {
        let c = 0, best = -1
        for (let i = 0; i < C; i++) { const m = aRe[i][p] ** 2 + aIm[i][p] ** 2; if (m > best) { best = m; c = i } }
        let x = lastRe[c][p] * bRe[c][p] + lastIm[c][p] * bIm[c][p], y = lastIm[c][p] * bRe[c][p] - lastRe[c][p] * bIm[c][p]
        const l = Math.hypot(x, y)
        if (l > 1e-20) { x /= l; y /= l } else { x = 1; y = 0 }
        for (let i = 0; i < C; i++) for (let k = a; k < b; k++) { const re = aRe[i][k], im = aIm[i][k]; aRe[i][k] = re * x - im * y; aIm[i][k] = re * y + im * x }
      }
      for (let k = 0; k < N; k++) {
        const m = mag[k]
        if (m < (mag[k - 1] ?? -1) || m < (mag[k - 2] ?? -1) || m < (mag[k + 1] ?? -1) || m < (mag[k + 2] ?? -1)) continue
        if (peak >= 0) { let low = peak; for (let j = peak; j <= k; j++) if (mag[j] < mag[low]) low = j; turn(peak, from, low); from = low }
        peak = k
      }
      if (peak >= 0) turn(peak, from, N)
    }
    first = false
    for (let c = 0; c < C; c++) {
      const [re, im] = now[c]
      lastRe[c].set(aRe[c]); lastIm[c].set(aIm[c])
      for (let k = 0; k < N; k++) { const j = (full - k) % full; re[k] = aRe[c][k]; im[k] = -aIm[c][k]; if (j !== k) { re[j] = aRe[c][k]; im[j] = aIm[c][k] } }
      fft(re, im)
      for (let i = Math.max(0, half - t), e = Math.min(size, long + half - t); i < e; i++) sum[c][t - half + i] += (re[i] / full) * win[i]
    }
    for (let i = Math.max(0, half - t), e = Math.min(size, long + half - t); i < e; i++) weight[t - half + i] += win[i] * win[i]
    tick()
  }
  // The kept beginning goes over into the stretched part while both still say the same.
  const over = Math.min(Math.floor(keep / 2), Math.round(size / DEEP))
  for (let c = 0; c < C; c++) for (let i = keep - over; i < long; i++) {
    const v = weight[i] > 1e-9 ? sum[c][i] / weight[i] : 0, g = i < keep ? (i - keep + over) / over : 1
    out[c][i] = out[c][i] * (1 - g) + v * g
  }
  return out
}

/** An attack is kept from a little before the place where it was found, in seconds. */
const LEAD = 0.003
/**
 * Seconds of one window, and how many lie over each other. Measured from 0.085 to 0.17 s (26 December 2026): shorter ones let a low minor third
 * beat by 15 dB and more, longer ones flatten a vibrato (at 0.1 s one of 49 cents keeps 44 at twice the length, at 0.17 s only 35).
 */
const WINDOW = 0.1, DEEP = 8
/** Stretches all of a sound by `ratio`, 0.5 to 2: twice as long at 2. */
export function stretched(d: readonly Float32Array[], rate: number, ratio: number, progress: (f: number) => void = () => {}): { data: Float32Array<ArrayBuffer>[]; at: number[][] } {
  const n = d[0].length, long = Math.max(1, Math.round(n * ratio)), one = d.length < 2 ? d[0] : d[0].map((v, i) => v + d[1][i])
  const lead = Math.round(rate * LEAD), marks = ratio === 1 ? [0] : [...new Set([0, ...beginnings(one, rate, 0, n, 0.45, 4096, 0).slice(1).map((m) => Math.max(0, m - lead))])], out = d.map(() => new Float32Array(long)), join = Math.round(rate * 0.0015)
  const size = Math.round((rate * WINDOW) / 16) * 16, full = 2 ** Math.ceil(Math.log2(size)), fft = fourier(full), hops = Math.max(1, long / (size / DEEP) + marks.length * 8), at: number[][] = []
  // The attack itself lands on its place, not what is kept before it.
  const place = (m: number) => (m ? Math.max(0, Math.round((m + lead) * ratio) - lead) : 0)
  let done = 0
  marks.forEach((from, i) => {
    const to = marks[i + 1] ?? n, a = place(from), b = i + 1 < marks.length ? place(to) : long
    // Up to 35 ms are kept, but never more than half of a short piece: the rest has to take up all the change.
    const keep = i || beginsHard(one, rate) ? Math.min(Math.round(rate * 0.035), Math.floor(Math.min(to - from, b - a) / 2)) : 0
    const made = piece(d, from, to, b - a, keep, size, full, fft, () => { if (++done % 16 === 0) progress(Math.min(0.99, done / hops)) })
    at.push([from, a])
    made.forEach((x, c) => {
      out[c].set(x, a)
      // The join lies in the last moments before the attack: what rang there ends within a millisecond or two.
      if (i) for (let k = 0; k < join && a - 1 - k >= 0; k++) out[c][a - 1 - k] = out[c][a - 1 - k] * (k / join) + d[c][Math.max(0, from - 1 - k)] * (1 - k / join)
    })
  })
  return { data: out, at }
}
/** Whether a sound starts at once, with no silence and no rise before it. */
const beginsHard = (x: Float32Array, rate: number) => { let a = 0, b = 0; const m = Math.min(x.length, Math.round(rate * 0.01)); for (let i = 0; i < m; i++) a = Math.max(a, Math.abs(x[i])); for (let i = m; i < Math.min(x.length, m * 10); i++) b = Math.max(b, Math.abs(x[i])); return a > b * 0.5 }
