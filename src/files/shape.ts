/** What is known of an audio file, and small helpers that need no decoder. */
import type { Marks } from './marks.ts'
import type { Container } from './sniff.ts'

export interface Look {
  container: Container
  codec: string
  rate: number
  channels: number
  seconds: number
  /** Whether it can be read here. If not, the page may still know how, as a whole. */
  direct: boolean
  /** Seconds the file says it has and does not hold, because it was cut off. 0 when it was cut off and does not say how much is gone. Null when nothing is known to be missing. */
  cut: number | null
  /** The note and the loop a WAV file speaks of. */
  marks?: Marks
}
export interface Stretch {
  /** One or two channels. */
  data: Float32Array<ArrayBuffer>[]
  rate: number
  /** Seconds at the end that were asked for and could not be read, because the file is damaged or was cut off. */
  missing: number
}

const NAMES: Readonly<Record<Container, string>> = { wav: 'WAV', aiff: 'AIFF', caf: 'CAF', flac: 'FLAC', mp3: 'MP3', ogg: 'Ogg', mp4: 'M4A', aac: 'AAC', webm: 'WebM' }
export const nameOf = (c: Container) => NAMES[c]

/** Brings more than two channels down to two, the way browsers do it for four and six. */
export function fold(d: Float32Array[]): Float32Array<ArrayBuffer>[] {
  const own = d as Float32Array<ArrayBuffer>[]
  if (own.length <= 2) return own
  const n = d[0].length, l = new Float32Array(n), r = new Float32Array(n), h = Math.SQRT1_2
  for (let i = 0; i < n; i++) {
    if (d.length === 4) { l[i] = 0.5 * (d[0][i] + d[2][i]); r[i] = 0.5 * (d[1][i] + d[3][i]) }
    else if (d.length === 6) { l[i] = d[0][i] + h * (d[2][i] + d[4][i]); r[i] = d[1][i] + h * (d[2][i] + d[5][i]) }
    else { let x = 0; for (const c of d) x += c[i]; l[i] = r[i] = x / d.length }
  }
  return [l, r]
}

export const SHAPE = 256
/** Lowest and highest value of each of 256 stretches, from -127 to 127, to draw a recording small. */
export function shapeOf(channels: readonly Float32Array[]): Int8Array<ArrayBuffer> {
  const n = channels[0]?.length ?? 0, out = new Int8Array(SHAPE * 2)
  for (let k = 0; k < SHAPE; k++) {
    const from = Math.floor((k * n) / SHAPE), to = Math.min(n, Math.max(from + 1, Math.floor(((k + 1) * n) / SHAPE)))
    let lo = 1, hi = -1
    for (const d of channels) for (let i = from; i < to; i++) { if (d[i] < lo) lo = d[i]; if (d[i] > hi) hi = d[i] }
    if (hi >= lo) { out[k * 2] = byte(lo); out[k * 2 + 1] = byte(hi) }
  }
  return out
}
const byte = (x: number) => Math.round(Math.max(-1, Math.min(1, x)) * 127)
/** Draws a long sound while it is read: takes it piece by piece and gives the finished part of the picture. */
export class Peaks {
  readonly bins: number
  private readonly frames: number
  private readonly out: Int8Array<ArrayBuffer>
  private lo = 1
  private hi = -1
  private bin = 0
  private sent = 0
  constructor(frames: number, bins: number) { this.frames = Math.max(1, frames); this.bins = Math.max(1, Math.min(bins, this.frames)); this.out = new Int8Array(this.bins * 2) }
  add(piece: readonly Float32Array[], at: number) {
    const n = Math.min(piece[0].length, this.frames - at)
    for (let i = 0; i < n;) {
      const bin = Math.floor(((at + i) * this.bins) / this.frames), end = Math.min(n, Math.max(i + 1, Math.ceil(((bin + 1) * this.frames) / this.bins) - at))
      if (bin !== this.bin) this.close(bin)
      for (const d of piece) for (let k = i; k < end; k++) { if (d[k] < this.lo) this.lo = d[k]; if (d[k] > this.hi) this.hi = d[k] }
      i = end
    }
  }
  private close(next: number) {
    if (this.hi >= this.lo) { this.out[this.bin * 2] = byte(this.lo); this.out[this.bin * 2 + 1] = byte(this.hi) }
    this.lo = 1
    this.hi = -1
    this.bin = next
  }
  /** What was finished since the last call. */
  take(last = false): { from: number; peaks: Int8Array<ArrayBuffer> } | null {
    if (last) this.close(this.hi >= this.lo ? this.bin + 1 : this.bin)
    const from = this.sent, to = Math.min(this.bins, this.bin)
    if (to <= from) return null
    this.sent = to
    return { from, peaks: this.out.slice(from * 2, to * 2) }
  }
}
