/** Changes that make a new recording out of a stretch of another. The first is never touched. Every change also says where a place in it went. */
import { LEAST, type Zone, tidy } from './zone.ts'

export interface Made { data: Float32Array<ArrayBuffer>[]; /** Where a frame of the first recording is in the new one. */ to: (frame: number) => number; /** Beginning and end changed places. */ turned?: boolean; /** The zone it was cut out for plays all of it. */ whole?: boolean; /** The fades of the zone are in the sound now. */ written?: boolean }
export type Sound = readonly Float32Array[]
const cut = (d: Sound, from: number, to: number) => d.map((x) => x.slice(from, to))

export const cutOut = (d: Sound, from: number, to: number): Made => ({ data: cut(d, from, to), to: (f) => f - from, whole: true })
export const peakOf = (d: Sound, from = 0, to = d[0].length) => { let p = 0; for (const x of d) for (let i = from; i < to; i++) { const v = Math.abs(x[i]); if (v > p) p = v } return p }
/** The loudest point one decibel below the top. */
export const FULL = 10 ** (-1 / 20)
/** Brings a stretch to full level, all channels alike. Null for silence, which has none. */
export function normalised(d: Sound, from: number, to: number): Made | null {
  const p = peakOf(d, from, to)
  if (p < 1e-4) return null
  const data = cut(d, from, to), by = FULL / p
  for (const x of data) for (let i = 0; i < x.length; i++) x[i] *= by
  return { data, to: (f) => f - from }
}
export const reversed = (d: Sound, from: number, to: number): Made => ({ data: cut(d, from, to).map((x) => x.reverse()), to: (f) => to - f, turned: true })
/** Fades written into the sound, in frames. The curve of equal loudness for an ear that follows a single sound: a quarter of a sine. */
export function faded(d: Sound, from: number, to: number, over: number, out: number): Made {
  const data = cut(d, from, to), n = to - from, a = Math.min(n, Math.round(over)), b = Math.min(n, Math.round(out))
  for (const x of data) {
    for (let i = 0; i < a; i++) x[i] *= Math.sin((i / a) * (Math.PI / 2))
    for (let i = 0; i < b; i++) x[n - 1 - i] *= Math.sin((i / b) * (Math.PI / 2))
  }
  return { data, to: (f) => f - from, written: true }
}
/** A zone of the first recording as a zone of the new one: the same sound at its new place. A loop that was cut away is gone. */
export function follow(z: Zone, made: Made, key: string): Zone {
  const n = made.data[0].length, at = (f: number) => Math.max(0, Math.min(n, Math.round(made.to(f)))), { loop, ...rest } = z, keeps = loop && Math.abs(at(loop.to) - at(loop.from)) >= LEAST
  return tidy({ ...rest, key, from: made.whole ? 0 : at(z.from), to: made.whole ? n : at(z.to), ...(keeps ? { loop: { ...loop, from: at(loop.from), to: at(loop.to) } } : {}), ...(made.turned ? { fadeIn: z.fadeOut, fadeOut: z.fadeIn } : {}), ...(made.written ? { fadeIn: 0, fadeOut: 0 } : {}) })
}
