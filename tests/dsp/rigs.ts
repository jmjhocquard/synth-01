/** Helpers for the regression tests of the sound review. */
import { BLOCK } from '../../src/dsp/math.ts'
import { Rack } from '../../src/dsp/rack.ts'
import { builtinSample } from '../../src/dsp/samples.ts'
import type { Note } from '../../src/dsp/score.ts'
import type { Cable } from '../../src/patch/rules.ts'
import type { Project } from '../../src/project/schema.ts'
import { four } from '../four.ts'
import { OUTPUTS, mustParam } from '../../src/spec/instrument.ts'
import { PLAIN, RATE, peak } from './util.ts'

export const MONO = 0, LEGATO = 1, POLY = 2, UNISON = 3
export const wire = (s: string): Cable[] => s.split(' ').filter(Boolean).map((w, i) => {
  const [from, rest] = w.split('>'), [to, amount] = rest.split('*')
  return { id: `${i}`, from, to, amount: amount ? Number(amount) : 1, color: 0 }
})
let id = 1
export const note = (start: number, length: number, pitch: number): Note => ({ id: id++, start, length, pitch, velocity: 0.8, accent: false, probability: 1 })
export function rig(params: Record<string, number> = {}, cables = '', edit: (p: Project) => void = () => {}, rate = RATE) {
  const p = four()
  for (const x of p.parts) x.cables = []
  Object.assign(p.parts[0].params, PLAIN, params)
  p.parts[0].cables = wire(cables)
  edit(p)
  return new Rack(rate, p)
}
/** The first part's own output, before the limiter. */
export function run(r: Rack, seconds: number) {
  const n = Math.ceil((seconds * r.rate) / BLOCK), l = new Float32Array(n * BLOCK), rr = new Float32Array(n * BLOCK)
  for (let i = 0; i < n; i++) { r.render(); l.set(r.parts[0].L, i * BLOCK); rr.set(r.parts[0].R, i * BLOCK) }
  return { l, r: rr }
}
export const set = (r: Rack, k: string, v: number) => r.parts[0].setParam(mustParam(k).index, v)
export const pattern = (length: number, notes: Note[], tempo = 120) => (p: Project) => {
  p.tempo = tempo
  p.mode = 'pattern'
  p.parts[0].patterns[0] = { ...p.parts[0].patterns[0]!, length, notes, lanes: [] }
}
export const song = (steps: number, notes: Note[], tempo: number, loop = true) => (p: Project) => {
  pattern(steps, notes, tempo)(p)
  p.mode = 'song'
  p.loopSong = loop
  p.scenes = [{ ...p.scenes[0], steps, patterns: [0, -1, -1, -1] }]
}
/** Worst sudden jump after `act`, as a share of the signal's peak, over several moments in the cycle. */
export function jump(params: Record<string, number>, cables: string, act: (r: Rack) => void, notes = [48], sample = -1) {
  let worst = 0, pk = 0
  for (let k = 0; k < 12; k++) {
    const r = rig({ 'oscA.wave': 0, 'env2.release': 0.1, ...params }, cables)
    if (sample >= 0) r.setSample(0, builtinSample(sample), true)
    for (const n of notes) r.parts[0].noteOn(n, 0.8, 0)
    run(r, 0.4 + k * 0.00231)
    const a = run(r, 0.01).l
    pk = Math.max(pk, peak(a))
    act(r)
    const b = run(r, 0.03).l, x = new Float32Array(a.length + b.length)
    x.set(a)
    x.set(b, a.length)
    // A louder sound afterwards sets the scale: only the joint itself is judged.
    pk = Math.max(pk, peak(b))
    for (let i = a.length - 1; i < x.length; i++) worst = Math.max(worst, Math.abs(x[i] - 3 * x[i - 1] + 3 * x[i - 2] - x[i - 3]) / 3)
  }
  return worst / pk
}
/** Energy off the harmonic series of `f0` against all energy, dB, from a Blackman-Harris spectrum. */
export function inharmonic(x: Float32Array, at: number, f0: number) {
  const n = 32768, re = new Float64Array(n), im = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n
    re[i] = x[at + i] * (0.35875 - 0.48829 * Math.cos(t) + 0.14128 * Math.cos(2 * t) - 0.01168 * Math.cos(3 * t))
  }
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1
    for (let k = 0; k < h; k++) {
      const c = Math.cos((-2 * Math.PI * k) / len), s = Math.sin((-2 * Math.PI * k) / len)
      for (let i = k; i < n; i += len) {
        const a = re[i + h] * c - im[i + h] * s, b = re[i + h] * s + im[i + h] * c
        re[i + h] = re[i] - a; im[i + h] = im[i] - b; re[i] += a; im[i] += b
      }
    }
  }
  const bw = RATE / n
  let good = 0, bad = 0
  for (let i = Math.ceil(20 / bw); i < 20000 / bw; i++) {
    const f = i * bw, e = re[i] ** 2 + im[i] ** 2
    if (f > f0 / 2 && Math.abs(f - Math.round(f / f0) * f0) < 6 * bw) good += e
    else bad += e
  }
  return 10 * Math.log10(bad / (good + bad) + 1e-20)
}
export const pitchOut = OUTPUTS.find((o) => o.id === 'control.pitch')!.index
export const hz = (n: number) => 440 * 2 ** ((n - 69) / 12)

