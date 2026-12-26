export type WavFormat = 16 | 24 | 32
export interface Extras { /** Off: samples are rounded to the nearest step and nothing is mixed in. */ dither?: boolean; title?: string; progress?: (f: number) => void }

/** Turns samples into whole numbers one after another, with triangular dither at the last bit. Digital silence stays silent, and the same sound always gives the same numbers. */
export function rounder(bits: 16 | 24, dither = true): (x: number) => number {
  const full = bits === 16 ? 32767 : 8388607
  if (!dither) return (x) => Math.max(-full - 1, Math.min(full, Math.round(x * full)))
  let s = 0x1234567
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967296 }
  return (x) => (x === 0 ? 0 : Math.max(-full - 1, Math.min(full, Math.round(x * full + rnd() - rnd()))))
}
/** A title as the bytes of a chunk, with its closing zero where the format wants one, and filled up to an even number. */
export function titleBytes(title: string | undefined, zero: boolean): { text: Uint8Array; size: number } {
  const t = title ? new TextEncoder().encode(title.slice(0, 200)) : new Uint8Array(0), size = t.length ? t.length + (zero ? 1 : 0) : 0, text = new Uint8Array(size + (size & 1))
  text.set(t)
  return { text, size }
}
/** How often a long file says how far it is, in frames. */
export const TELL = 1 << 19

/** Interleaved WAV. 32-bit is float; integer formats get triangular dither at the last bit. A title stands behind the sound. */
export function encodeWav(channels: readonly Float32Array[], rate: number, bits: WavFormat, { dither, title, progress }: Extras = {}): Uint8Array<ArrayBuffer> {
  const n = channels[0]?.length ?? 0, ch = channels.length, bytes = bits / 8, float = bits === 32
  const head = float ? 58 : 44
  const size = n * ch * bytes, name = titleBytes(title, true), behind = name.size ? 20 + name.text.length : 0
  const buf = new ArrayBuffer(head + size + (size & 1) + behind)
  const v = new DataView(buf)
  const tag = (at: number, s: string) => { for (let i = 0; i < 4; i++) v.setUint8(at + i, s.charCodeAt(i)) }
  tag(0, 'RIFF'); v.setUint32(4, buf.byteLength - 8, true); tag(8, 'WAVE')
  tag(12, 'fmt '); v.setUint32(16, float ? 18 : 16, true); v.setUint16(20, float ? 3 : 1, true)
  v.setUint16(22, ch, true); v.setUint32(24, rate, true); v.setUint32(28, rate * ch * bytes, true)
  v.setUint16(32, ch * bytes, true); v.setUint16(34, bits, true)
  let at = 36
  if (float) { v.setUint16(36, 0, true); tag(38, 'fact'); v.setUint32(42, 4, true); v.setUint32(46, n, true); at = 50 }
  tag(at, 'data'); v.setUint32(at + 4, size, true)
  at += 8
  if (behind) {
    const p = at + size + (size & 1)
    tag(p, 'LIST'); v.setUint32(p + 4, behind - 8, true); tag(p + 8, 'INFO'); tag(p + 12, 'INAM'); v.setUint32(p + 16, name.size, true)
    new Uint8Array(buf).set(name.text, p + 20)
  }
  const round = float ? null : rounder(bits, dither)
  for (let i = 0; i < n; i++) {
    if (progress && i % TELL === TELL - 1) progress(i / n)
    for (let c = 0; c < ch; c++, at += bytes) {
      const x = channels[c][i]
      if (!round) { v.setFloat32(at, x, true); continue }
      const y = round(x)
      if (bits === 16) v.setInt16(at, y, true)
      else { v.setUint8(at, y & 255); v.setUint8(at + 1, (y >> 8) & 255); v.setInt8(at + 2, y >> 16) }
    }
  }
  return new Uint8Array(buf)
}
