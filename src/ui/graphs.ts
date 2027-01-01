import { partial } from '../dsp/tables.ts'
import { DIVISION_STEPS } from '../spec/instrument.ts'
import { divisionFromNorm, toNorm } from '../spec/values.ts'
import { mustParam } from '../spec/instrument.ts'

/** Pictures of what the controls do, computed from the same formulas as the sound engine. Coordinates run from 0 to 100 across, 0 to 40 down. */
type P = Record<string, number>
const N = 96, W = 100, H = 40, MID = H / 2
const line = (f: (t: number) => number) => {
  let d = ''
  for (let i = 0; i <= N; i++) d += `${i ? 'L' : 'M'}${((i / N) * W).toFixed(1)} ${Math.max(1, Math.min(H - 1, f(i / N))).toFixed(2)}`
  return d
}
/** Two cycles of a classic waveform. */
export function classic(wave: number, width: number): string {
  const f = [
    (t: number) => Math.sin(2 * Math.PI * t), (t: number) => 1 - 4 * Math.abs(((t + 0.25) % 1) - 0.5),
    (t: number) => 1 - 2 * ((t + 0.5) % 1), (t: number) => (t < width ? 1 : -1),
  ][Math.round(wave)] ?? Math.sin
  return line((t) => MID - f((t * 2) % 1) * 15)
}
/** Two cycles of a wavetable at one place, from its first partials. */
export function table(family: number, x: number): string {
  const amps = Array.from({ length: 32 }, (_, i) => partial(Math.round(family), i + 1, x))
  const y = Array.from({ length: N + 1 }, (_, i) => amps.reduce((s, a, h) => s + a * Math.sin((2 * Math.PI * 2 * i * (h + 1)) / N), 0))
  const top = Math.max(1e-6, ...y.map(Math.abs))
  return line((t) => MID - (y[Math.round(t * N)] / top) * 16)
}
/** How strongly the filter passes each pitch, 20 Hz to 18 kHz. */
export function response(p: P): string {
  const mode = Math.round(p['filter.mode']), res = p['filter.res'], cut = p['filter.cutoff'], four = mode === 0
  const q = 1 - (1 - res) ** 2, k2 = Math.max(0.03, (four ? 0.765 : Math.SQRT2) * (1 - q) - 0.02 * res ** 4), band = Math.sqrt(Math.max(k2, 0.08))
  return line((t) => {
    const w = (20 * 900 ** t) / cut, d = Math.hypot(1 - w * w, k2 * w)
    const low = 1 / d, g = four ? low / Math.hypot(1 - w * w, 1.848 * w) : mode === 1 ? low : mode === 2 ? (band * w) / d : mode === 3 ? (w * w) / d : Math.abs(1 - w * w) / d
    return 14 - (20 * Math.log10(g + 1e-6) * 26) / 48
  })
}
/** Attack, decay, sustain and release, on a scale that keeps short times visible. */
export function envelope(p: P, id: string): string {
  const w = (s: number) => 3 + 25 * Math.min(1, Math.cbrt(s / 10)), a = w(p[`${id}.attack`]), d = w(p[`${id}.decay`]), r = w(p[`${id}.release`]), top = 4, low = H - 3
  const s = low - p[`${id}.sustain`] * (low - top), hold = Math.max(8, W - 4 - a - d - r)
  return `M2 ${low}Q${2 + a * 0.4} ${top + 6} ${2 + a} ${top}Q${2 + a + d * 0.25} ${s} ${2 + a + d} ${s}H${2 + a + d + hold}Q${2 + a + d + hold + r * 0.25} ${low} ${Math.min(W - 1, 2 + a + d + hold + r)} ${low}`
}
export function lfo(p: P, id: string): string {
  const shape = Math.round(p[`${id}.shape`]), k = p[`${id}.depth`] * 15
  const steps = [0.4, -0.7, 0.9, -0.2]
  const f = [(t: number) => Math.sin(2 * Math.PI * t), (t: number) => 1 - 4 * Math.abs(((t + 0.25) % 1) - 0.5), (t: number) => 2 * t - 1, (t: number) => (t < 0.5 ? 1 : -1)][shape]
  return line((t) => MID - (f ? f((t * 2) % 1) : steps[Math.min(3, Math.floor(t * 4))]) * k)
}
/** Drive: what comes out for what goes in. */
export function transfer(p: P): string {
  const a = p['drive.amount'], pre = 2 ** (a * 5.5), m = p['drive.mix'], top = Math.tanh(pre)
  return line((t) => { const x = t * 2 - 1; return MID - (x + (Math.tanh(pre * x) / top - x) * m) * 16 })
}
/** Echoes as bars: place in time, and how loud. */
export function echoes(p: P, tempo: number): { x: number; h: number }[] {
  const raw = p['delay.time'], time = p['delay.sync'] > 0.5 ? (DIVISION_STEPS[divisionFromNorm(toNorm(mustParam('delay.time'), raw))] * 15) / tempo : raw
  const out: { x: number; h: number }[] = []
  for (let i = 1, g = p['delay.mix']; i < 40 && g > 0.02; i++, g *= p['delay.feedback']) { const x = (i * time * W) / 3; if (x > W - 1) break; out.push({ x, h: g * 34 }) }
  return out
}
/** Tail of the reverb. */
export function tail(p: P): string {
  const pre = p['reverb.pre'] * 60, len = 14 + p['reverb.size'] * 78, h = 6 + p['reverb.mix'] * 28
  return `M2 ${H - 2}V${H - 2 - h}M${2 + pre} ${H - 2}V${H - 2 - h * 0.8}Q${2 + pre + len * 0.3} ${H - 5} ${Math.min(W - 1, 2 + pre + len)} ${H - 2}`
}
/** A gliding lane as it is heard: each step moves to the next one, the last to the first, and holds its value before a step that is left alone. One unit wide for a step, 0 at the top. Returns the stretches that hang together. */
export function glide(values: readonly (number | null | undefined)[], from: number, count: number, length: number) {
  const out: [number, number][][] = []
  for (let k = 0, run: [number, number][] | undefined; k < count; k++) {
    const v = values[from + k]
    if (v == null) { run = undefined; continue }
    if (!run) out.push((run = [[k, 1 - v]]))
    run.push([k + 1, 1 - (values[(from + k + 1) % length] ?? v)])
  }
  return out
}
