import { arpPlace } from '../dsp/math.ts'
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
/** Where attack, decay, sustain and release end across the picture, on a scale that keeps short times visible. */
export function stages(p: P, id: string): [number, number, number, number] {
  const w = (s: number) => 3 + 25 * Math.min(1, Math.cbrt(s / 10)), a = w(p[`${id}.attack`]), d = w(p[`${id}.decay`]), r = w(p[`${id}.release`]), hold = Math.max(8, W - 4 - a - d - r)
  return [2 + a, 2 + a + d, 2 + a + d + hold, Math.min(W - 1, 2 + a + d + hold + r)]
}
/** Attack, decay, sustain and release. */
export function envelope(p: P, id: string): string {
  const [a, d, h, r] = stages(p, id), top = 4, low = H - 3, s = low - p[`${id}.sustain`] * (low - top)
  return `M2 ${low}Q${2 + (a - 2) * 0.4} ${top + 6} ${a} ${top}Q${a + (d - a) * 0.25} ${s} ${d} ${s}H${h}Q${h + (r - h) * 0.25} ${low} ${r} ${low}`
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

const DB = (x: number) => 20 * Math.log10(Math.max(1e-6, x))
/** How much of each pitch the noise holds, 20 Hz to 18 kHz, measured from 1 kHz. */
export function noise(color: number): string {
  const brown = (hz: number) => 1 / Math.hypot(1, hz / 153)
  return line((t) => { const hz = 20 * 900 ** t; return MID - 0.66 * (color === 0 ? 0 : color === 1 ? -10 * Math.log10(hz / 1000) : DB(brown(hz) / brown(1000))) })
}
export const SOURCES = ['a', 'b', 'sub', 'noise', 'sampler', 'grains'] as const
/** The blend: each source as a bar. */
export const blend = (p: P) => SOURCES.map((k, i) => { const x = 8.5 + i * 16.6, v = p[`mixer.${k}`]; return v > 0.004 ? `M${x} ${H - 3}V${(H - 3 - v * 33).toFixed(1)}` : '' }).join('')
/** How loud a note is for how hard it is struck, as the amplifier works it out. The top is the loudest it can be. */
export const touch = (p: P) => line((t) => H - 3 - p['vca.level'] ** 2 * (1 - p['vca.velocity'] + p['vca.velocity'] * t * t) * 33)
/** What one input of the utility makes of a voltage from -1 to +1, and where the sum rests. */
export const scaled = (k: number) => { const y = (x: number) => (MID - k * x * 16).toFixed(2); return `M0 ${y(-1)}L100 ${y(1)}` }
export const rest = (p: P) => `M0 ${(MID - p['util.offset'] * 16).toFixed(2)}H100`
/** Two notes, the second a fifth higher and begun while the first is still down: what the voices do. One second from the second note to the edge. Apart, stacked voices are drawn wider than they sound. */
export function voices(p: P): string {
  const mode = Math.round(p['control.mode']), g = p['control.glide'], low = 31, high = 12, at = 34
  const slide = (from: number, by = 0) => { let d = ''; for (let i = 0; i <= 40; i++) { const x = i / 40, k = g <= 0 ? 1 : 1 - Math.exp((-x * 4.6) / g); d += `${i ? 'L' : 'M'}${(from + x * (98 - from)).toFixed(1)} ${(low + (high - low) * k + by).toFixed(2)}` } return d }
  if (mode === 1) return `M2 ${low}H${at}${slide(at).replace('M', 'L')}`
  if (mode === 0) return `M2 ${low}H${at - 3}${slide(at)}`
  if (mode === 2) return `M2 ${low}H98${slide(at)}`
  const apart = p['control.detune'] ** 2 * 7
  return [-1, -1 / 3, 1 / 3, 1].map((k) => `M2 ${(low + k * apart).toFixed(2)}H${at - 3}${slide(at, k * apart)}`).join('')
}
/** One bar of the arpeggio with three keys held, in the engine's own order. */
export function arpeggio(p: P): string {
  const keys = [0, 4, 7], n = keys.length, oct = Math.round(p['arp.octaves']), mode = Math.round(p['arp.mode']), div = DIVISION_STEPS[Math.round(p['arp.rate'])], top = 12 * (oct - 1) + 7, y = (s: number) => (35 - (s / Math.max(12, top)) * 30).toFixed(1)
  let d = ''
  for (let i = 0; i * div < 16 - 1e-6; i++) {
    const k = arpPlace(mode, i, n, oct, 1), x = (i * div * W) / 16, w = Math.max(0.8, (div * Math.min(0.98, p['arp.gate']) * W) / 16), up = 12 * Math.floor(k / n)
    for (const s of mode === 6 ? keys : [keys[k % n]]) d += `M${x.toFixed(2)} ${y(s + up)}h${w.toFixed(2)}`
  }
  return d
}
/** What the phaser lets through, 20 Hz to 18 kHz, at one place of its sweep from -1 to 1. Six all-pass steps in a row with feedback. */
export function notches(p: P, sweep: number, rate = 48000): string {
  const w = Math.tan((Math.PI * Math.min(0.4 * rate, 700 * 2 ** (sweep * p['phaser.depth'] * 2.3))) / rate), c = (w - 1) / (w + 1), f = p['phaser.feedback'], m = p['phaser.mix']
  let d = ''
  for (let i = 0; i <= 200; i++) {
    const hz = 20 * 900 ** (i / 200), o = (2 * Math.PI * hz) / rate
    // The phase of one all-pass step is that of (c + 1/z) / (1 + c/z); its size is one.
    const a = Math.atan2(-Math.sin(o), c + Math.cos(o)) - Math.atan2(-c * Math.sin(o), 1 + c * Math.cos(o)), six = 6 * a, back = six - o
    const dr = 1 - f * Math.cos(back), di = -f * Math.sin(back), q = dr * dr + di * di, xr = (Math.cos(six) * dr + Math.sin(six) * di) / q, xi = (Math.sin(six) * dr - Math.cos(six) * di) / q
    const k = m * 0.5 * (1 + (1 - f) * 0.2), g = Math.hypot(1 - m * 0.5 + xr * k, xi * k)
    d += `${i ? 'L' : 'M'}${(i / 2).toFixed(1)} ${Math.max(1, Math.min(H - 1, 12 - DB(g) * 0.9)).toFixed(2)}`
  }
  return d
}
/** How late each of the four copies of the chorus is, over two seconds. 8 ms at the foot, 32 ms at the top. */
export function copies(p: P): string {
  const base = 11.5, dep = p['chorus.depth'] ** 2 * 6, y = (ms: number) => (H - 2 - ((ms - 8) / 24) * 36).toFixed(2), n = 160
  return ([[1, 0, 1], [1.37, 1 / 3, 1], [1.11, 2 / 3, 1], [1.52, 0, -1]] as const).map(([k, ph, s]) => Array.from({ length: n + 1 }, (_, i) => `${i ? 'L' : 'M'}${((i / n) * W).toFixed(1)} ${y(base * k + dep * (1 + s * Math.sin(2 * Math.PI * ((i / n) * 2 * p['chorus.rate'] + ph))))}`).join('')).join('')
}
/** Height of a level on the glass of the output: +3 dB at the top, -48 dB at the foot. */
export const levelAt = (x: number) => Math.max(1, Math.min(H - 1, 1 + ((3 - DB(x)) / 51) * (H - 2)))
