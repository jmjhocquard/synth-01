/** What is known of an audio file, and small helpers that need no decoder. */
import type { Container } from './sniff.ts'

export interface Look {
  container: Container
  codec: string
  rate: number
  channels: number
  seconds: number
  /** Whether it can be read here. If not, the page may still know how, as a whole. */
  direct: boolean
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
