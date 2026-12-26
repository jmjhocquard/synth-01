/** What happens to finished sound before it goes into a file: a stretch cut out, a loop closed, one channel or two, a chosen peak. All in place: a long export fills hundreds of megabytes. */
import { Limiter } from '../dsp/fx.ts'
import { SILENT } from './audible.ts'

/** How it ends: with its echoes, at the last bar, or with its echoes laid over the beginning, so that it can go round. */
export type End = 'tail' | 'cut' | 'loop'
export interface Finish {
  end: End
  /** Frames in front that were only rendered to reach the stretch. */
  skip: number
  /** Frames of the stretch itself, without what rings on after it. */
  body: number
  channels: 1 | 2
  /** The loop still has to pass the limiter, because laying its end over its beginning makes it louder. */
  limit: boolean
  /** The peak it is brought to, as a level, or null to leave it as it is. */
  peak: number | null
}
export interface Finished { data: Float32Array<ArrayBuffer>[]; peak: number; /** What it was multiplied by. */ gain: number; held: number }
type Sound = Float32Array<ArrayBuffer>
/** A sound that is cut off falls to zero within this time, so that it does not click. */
const CUT = 0.003

export function loudest(data: readonly Float32Array[]): number {
  let p = 0
  for (const d of data) for (let i = 0; i < d.length; i++) { const x = Math.abs(d[i]); if (x > p) p = x }
  return p
}
export function scale(data: readonly Float32Array[], by: number) {
  if (by !== 1) for (const d of data) for (let i = 0; i < d.length; i++) d[i] *= by
}
/** What brings a peak to another. Silence is left alone. */
export const gainTo = (peak: number, wanted: number | null) => (wanted === null || peak < SILENT ? 1 : wanted / peak)
/** Both channels in one, at the level a player hears in the middle. Writes into the first. */
export function single(data: Sound[]): Sound[] {
  const [l, r] = data
  if (!r) return data
  for (let i = 0; i < l.length; i++) l[i] = (l[i] + r[i]) / 2
  return [l]
}
/** Lays what comes after `body` over the beginning, more than once round when it is longer than that. */
export function fold(d: Sound, body: number): Sound {
  for (let i = body; i < d.length; i++) d[i % body] += d[i]
  return d.subarray(0, body)
}
/** Sends a loop through the limiter as if it had been going round for a while, so that the seam is no place like any other. Returns how far it came down. */
function limitRound(l: Sound, r: Sound, rate: number): number {
  const n = l.length, late = Limiter.LOOKAHEAD, lim = new Limiter(rate), size = 1024, a = new Float32Array(size), b = new Float32Array(size), warm = Math.round(rate * 1.5)
  // The last frames come out after the first ones have been written over.
  const firstL = Float32Array.from({ length: late }, (_, i) => l[i % n]), firstR = Float32Array.from({ length: late }, (_, i) => r[i % n])
  for (let k = -warm; k < n + late;) {
    const m = Math.min(size, k < 0 ? -k : n + late - k)
    for (let i = 0; i < m; i++) { const at = k + i; a[i] = at >= n ? firstL[at - n] : l[((at % n) + n) % n]; b[i] = at >= n ? firstR[at - n] : r[((at % n) + n) % n] }
    if (k === 0) lim.reduction = 1
    lim.process(a, b, m)
    for (let i = 0; i < m; i++) { const to = k + i - late; if (k >= 0 && to >= 0) { l[to] = a[i]; r[to] = b[i] } }
    k += m
  }
  return lim.reduction
}
export function finish(l: Sound, r: Sound, rate: number, o: Finish, held = 1): Finished {
  const till = o.end === 'cut' ? o.skip + o.body : l.length
  let data = [l.subarray(o.skip, till), r.subarray(o.skip, till)]
  if (o.end === 'loop' && o.body > 0) {
    data = data.map((d) => fold(d, o.body))
    if (o.limit) held = limitRound(data[0], data[1], rate)
  }
  if (o.end === 'cut') { const n = data[0].length, k = Math.min(n, Math.round(rate * CUT)); for (const d of data) for (let i = 0; i < k; i++) d[n - 1 - i] *= i / k }
  if (o.channels === 1) data = single(data)
  const was = loudest(data), gain = gainTo(was, o.peak)
  scale(data, gain)
  return { data, peak: was * gain, gain, held }
}
