/**
 * How clean and how well in tune the sound engine plays, in figures.
 *   node scripts/measure-sound.ts [--rate=48000] [--json=file]
 * Every source holds one note through an open filter. `off` is all energy between 20 Hz and 18 kHz that is no harmonic of the note, against
 * the whole tone, in decibels: aliasing, noise and clicks together. `cents` is the distance from equal temperament at A4 = 440 Hz.
 */
import { writeFileSync } from 'node:fs'
import { mustParam } from '../src/spec/instrument.ts'
import { rig } from '../tests/dsp/rigs.ts'
import { ONLY, set, sound } from '../tests/dsp/zoned.ts'

const arg = (k: string) => process.argv.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3)
const RATE = Number(arg('rate') ?? 48000), N = 65536, SKIP = Math.round(RATE * 0.25), hz = (n: number) => 440 * 2 ** ((n - 69) / 12)
/** Magnitudes under a Blackman-Harris window, whose side lobes lie 92 dB down. */
function spectrum(x: Float32Array, at: number): Float64Array {
  const re = new Float64Array(N), im = new Float64Array(N)
  for (let i = 0, j = 0; i < N; i++) {
    const t = (2 * Math.PI * i) / N
    re[j] = x[at + i] * (0.35875 - 0.48829 * Math.cos(t) + 0.14128 * Math.cos(2 * t) - 0.01168 * Math.cos(3 * t))
    let m = N >> 1
    for (; m >= 1 && j & m; m >>= 1) j ^= m
    j |= m
  }
  for (let s = 2; s <= N; s *= 2) for (let k = 0; k < s / 2; k++) {
    const c = Math.cos((2 * Math.PI * k) / s), d = -Math.sin((2 * Math.PI * k) / s)
    for (let i = k; i < N; i += s) { const o = i + s / 2, a = re[o] * c - im[o] * d, b = re[o] * d + im[o] * c; re[o] = re[i] - a; im[o] = im[i] - b; re[i] += a; im[i] += b }
  }
  return Float64Array.from({ length: N / 2 }, (_, i) => re[i] ** 2 + im[i] ** 2)
}
/** `grid`: the harmonics may stand at this part of the note's frequency, as with FM by an oscillator an octave lower. */
function look(x: Float32Array, note: number, grid = 1) {
  const s = spectrum(x, SKIP), bin = RATE / N, f0 = hz(note), step = (f0 * grid) / bin
  let all = 0, off = 0, dc = 0, top = 0
  for (let i = 0; i < 18000 / bin; i++) {
    const near = Math.round(i / step), far = Math.abs(i - near * step)
    if (i < 6) { dc += s[i]; continue }
    if (i * bin < 20) continue
    all += s[i]
    if (near === 0 || far > 6) off += s[i]
    if (Math.abs(i - f0 / bin) < 8 && s[i] > s[top]) top = i
  }
  // The peak between bins, from a parabola through the logarithms.
  const [a, b, c] = [-1, 0, 1].map((d) => Math.log(s[top + d] + 1e-300)), at = top + (0.5 * (a - c)) / (a - 2 * b + c)
  const dB = (v: number) => 10 * Math.log10(v / all + 1e-20)
  return { off: dB(off), dc: dB(dc), cents: 1200 * Math.log2((at * bin) / f0) }
}
const B = { 'mixer.a': 0, 'mixer.b': 0.7, 'oscB.fine': 0 }
const saw = Float32Array.from({ length: RATE * 28 }, (_, i) => { let y = 0; for (let h = 1; h * 261.6255653 < 18000; h += h < 8 ? 1 : 6) y += Math.sin((2 * Math.PI * h * 261.6255653 * i) / RATE) / h; return y * 0.3 })
const CASES: Record<string, { p: Record<string, number>; cable?: string; grid?: number; rec?: true }> = {
  'A sine': { p: { 'oscA.wave': 0 } }, 'A triangle': { p: { 'oscA.wave': 1 } }, 'A saw': { p: { 'oscA.wave': 2 } }, 'A pulse 50': { p: { 'oscA.wave': 3 } }, 'A pulse 20': { p: { 'oscA.wave': 3, 'oscA.width': 0.2 } },
  'B table 1': { p: { ...B, 'oscB.position': 0.5 } }, 'B table 4': { p: { ...B, 'oscB.table': 3, 'oscB.position': 0.5 } },
  'A sync +7': { p: { 'oscA.wave': 2, 'oscA.tune': 7, 'oscB.fine': 0, 'oscB.position': 0 }, cable: 'oscB.out>oscA.sync' }, 'B sync +7': { p: { ...B, 'oscB.position': 1, 'oscB.tune': 7, 'oscB.sync': 1 } },
  'FM 0.3': { p: { 'oscA.wave': 0, 'oscA.fm': 0.3, 'oscB.fine': 0, 'oscB.position': 0 } }, 'FM 0.7': { p: { 'oscA.wave': 0, 'oscA.fm': 0.7, 'oscB.fine': 0, 'oscB.position': 0 } }, 'FM 1 on saw': { p: { 'oscA.wave': 2, 'oscA.fm': 1, 'oscB.fine': 0, 'oscB.position': 0 } },
  'filter drive 0.5': { p: { 'filter.drive': 0.5 } }, 'filter drive 1': { p: { 'filter.drive': 1 } }, 'DRIVE 0.6': { p: { 'drive.on': 1, 'drive.amount': 0.6 } }, 'DRIVE 1': { p: { 'drive.on': 1, 'drive.amount': 1 } },
  'sampler': { p: ONLY, rec: true },
}
for (const c of Object.values(CASES)) for (const k of Object.keys(c.p)) mustParam(k)
const NOTES = [24, 36, 48, 60, 72, 84, 96, 108], rows: Record<string, unknown>[] = []
console.log(`${RATE} Hz. Energy that is no harmonic, dB against the tone, for each note. Then the worst pitch error from C3 up (lower, the measurement is too coarse) and the largest DC.`)
console.log(''.padEnd(18), NOTES.map((n) => `C${n / 12 - 1}`.padStart(6)).join(''), '  cents     DC')
for (const [name, c] of Object.entries(CASES)) {
  const got = NOTES.map((n) => {
    const r = rig(c.p, c.cable ?? '', undefined, RATE)
    if (c.rec) r.setSample(0, set([sound(saw, 0, RATE)]), true)
    r.parts[0].noteOn(n, 0.8, 0)
    const x = new Float32Array(SKIP + N + 32)
    for (let i = 0; i + 32 <= x.length; i += 32) { r.render(); x.set(r.parts[0].L, i) }
    // Seven semitones above, a synced or detuned source still repeats with the note.
    return look(x, n, c.grid)
  })
  const tuned = Math.max(...got.slice(2).map((g) => Math.abs(g.cents))), dc = Math.max(...got.map((g) => g.dc))
  rows.push({ name, notes: NOTES, off: got.map((g) => g.off), cents: got.map((g) => g.cents), dc: got.map((g) => g.dc) })
  console.log(name.padEnd(18), got.map((g) => g.off.toFixed(0).padStart(6)).join(''), tuned.toFixed(3).padStart(7), dc.toFixed(0).padStart(6))
}
if (arg('json')) writeFileSync(arg('json')!, `${JSON.stringify({ rate: RATE, node: process.version, rows }, null, 1)}\n`)
