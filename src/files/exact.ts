/**
 * A recording as it is kept: a WAV file in the narrowest form that holds it exactly. The same sound always gives the same bytes, so their
 * hash is its name, on this device and in a project file.
 */
import type { Plain } from './pcm.ts'
import { FileProblem } from './problem.ts'

const FULL = { 16: 32768, 24: 8388608 } as const
type Bits = 16 | 24 | 32
function narrowest(channels: readonly Float32Array[]): Bits {
  let bits: Bits = 16
  for (const d of channels) for (let i = 0; i < d.length; i++) {
    const x = d[i]
    if (bits === 16 && !(Number.isInteger(x * FULL[16]) && x >= -1 && x < 1)) bits = 24
    if (bits === 24 && !(Number.isInteger(x * FULL[24]) && x >= -1 && x < 1)) return 32
  }
  return bits
}
export function keep(channels: readonly Float32Array[], rate: number): Uint8Array<ArrayBuffer> {
  const ch = channels.length, n = channels[0]?.length ?? 0, bits = narrowest(channels), wide = bits / 8, size = n * ch * wide, buf = new ArrayBuffer(44 + size + (size & 1)), v = new DataView(buf)
  if (!n || !Number.isInteger(rate)) throw new FileProblem('empty', 'There is no sound to keep.')
  const tag = (at: number, s: string) => { for (let i = 0; i < 4; i++) v.setUint8(at + i, s.charCodeAt(i)) }
  tag(0, 'RIFF'); v.setUint32(4, buf.byteLength - 8, true); tag(8, 'WAVE'); tag(12, 'fmt '); v.setUint32(16, 16, true)
  v.setUint16(20, bits === 32 ? 3 : 1, true); v.setUint16(22, ch, true); v.setUint32(24, rate, true); v.setUint32(28, rate * ch * wide, true); v.setUint16(32, ch * wide, true); v.setUint16(34, bits, true)
  tag(36, 'data'); v.setUint32(40, size, true)
  for (let i = 0, at = 44; i < n; i++) for (let c = 0; c < ch; c++, at += wide) {
    const x = channels[c][i]
    // Zero has two signs and one sound.
    if (bits === 32) v.setFloat32(at, x + 0, true)
    else if (bits === 16) v.setInt16(at, x * FULL[16], true)
    else { const y = x * FULL[24]; v.setUint16(at, y & 65535, true); v.setInt8(at + 2, y >> 16) }
  }
  return new Uint8Array(buf)
}
/** Where the samples lie in a kept recording. Only files made by `keep` are accepted, for they come from outside too. */
export async function kept(file: Blob): Promise<Plain> {
  const v = new DataView(await file.slice(0, 44).arrayBuffer()), tag = (at: number) => String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3))
  const bad = () => new FileProblem('damaged', 'This recording is damaged.')
  if (v.byteLength < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE' || tag(12) !== 'fmt ' || tag(36) !== 'data') throw bad()
  const kind = v.getUint16(20, true), channels = v.getUint16(22, true), rate = v.getUint32(24, true), bits = v.getUint16(34, true), size = v.getUint32(40, true), wide = bits / 8
  if (!(kind === 1 ? bits === 16 || bits === 24 : kind === 3 && bits === 32) || channels < 1 || channels > 2 || rate < 1000 || rate > 768000 || !size || size % (channels * wide) || file.size !== 44 + size + (size & 1)) throw bad()
  return { codec: 'pcm', rate, channels, frames: size / (channels * wide), at: 44, wide: wide as 2 | 3 | 4, float: kind === 3, little: true, unsigned: false }
}
export async function nameOfSound(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((x) => x.toString(16).padStart(2, '0')).join('')
}
