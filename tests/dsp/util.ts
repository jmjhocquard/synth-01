import { BLOCK } from '../../src/dsp/math.ts'
import { Rack } from '../../src/dsp/rack.ts'
import type { Project } from '../../src/project/schema.ts'
import { four } from '../four.ts'

export const RATE = 48000
export function rig(edit: (p: Project) => void = () => {}, params: Record<string, number> = {}) {
  const project = four()
  Object.assign(project.parts[0].params, params)
  edit(project)
  return new Rack(RATE, project)
}
export function run(rack: Rack, seconds: number): { l: Float32Array; r: Float32Array } {
  const n = Math.ceil((seconds * RATE) / BLOCK)
  const l = new Float32Array(n * BLOCK), r = new Float32Array(n * BLOCK)
  for (let i = 0; i < n; i++) {
    rack.render()
    l.set(rack.L, i * BLOCK)
    r.set(rack.R, i * BLOCK)
  }
  return { l, r }
}
/** What the speakers get: the music with the metronome and a preview. */
export function speakers(rack: Rack, seconds: number): Float32Array {
  const n = Math.ceil((seconds * rack.rate) / BLOCK), out = new Float32Array(n * BLOCK)
  for (let i = 0; i < n; i++) { rack.render(); out.set(rack.outL, i * BLOCK) }
  return out
}
/** A clean voice: open filter, instant envelope, no effects, no level tricks. */
export const PLAIN = {
  'filter.cutoff': 18000, 'filter.res': 0, 'filter.env': 0, 'filter.track': 0, 'filter.drive': 0,
  'env2.attack': 0.001, 'env2.sustain': 1, 'env2.release': 0.002, 'vca.spread': 0, 'vca.velocity': 0, 'mixer.a': 0.7,
}
export const rms = (x: Float32Array, a = 0, b = x.length) => {
  let s = 0
  for (let i = a; i < b; i++) s += x[i] * x[i]
  return Math.sqrt(s / Math.max(1, b - a))
}
export const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
/** Magnitude at one frequency (Goertzel with a Hann window), normalised so a unit sine reads 1. */
export function mag(x: Float32Array, hz: number, a = 0, n = x.length - a): number {
  let re = 0, im = 0
  const w = (2 * Math.PI * hz) / RATE
  for (let i = 0; i < n; i++) {
    const h = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1))
    re += x[a + i] * h * Math.cos(w * i)
    im += x[a + i] * h * Math.sin(w * i)
  }
  return (4 * Math.hypot(re, im)) / n
}
/** Fundamental from positive-going zero crossings with sub-sample interpolation. */
export function freq(x: Float32Array, a = 0, b = x.length): number {
  let first = -1, last = -1, n = 0
  for (let i = a + 1; i < b; i++) {
    if (x[i - 1] < 0 && x[i] >= 0) {
      const t = i - x[i] / (x[i] - x[i - 1])
      if (first < 0) first = t
      else n++
      last = t
    }
  }
  return n ? (n * RATE) / (last - first) : 0
}
export const cents = (a: number, b: number) => 1200 * Math.log2(a / b)
export const db = (x: number) => 20 * Math.log10(Math.max(1e-12, x))
