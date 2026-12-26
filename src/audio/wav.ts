export type WavFormat = 16 | 24 | 32

/** Turns samples into whole numbers one after another, with triangular dither at the last bit. Digital silence stays silent, and the same sound always gives the same numbers. */
export function rounder(bits: 16 | 24): (x: number) => number {
  const full = bits === 16 ? 32767 : 8388607
  let s = 0x1234567
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967296 }
  return (x) => (x === 0 ? 0 : Math.max(-full - 1, Math.min(full, Math.round(x * full + rnd() - rnd()))))
}

/** Interleaved WAV. 32-bit is float; integer formats get triangular dither at the last bit. */
export function encodeWav(channels: readonly Float32Array[], rate: number, bits: WavFormat): Uint8Array<ArrayBuffer> {
  const n = channels[0]?.length ?? 0, ch = channels.length, bytes = bits / 8, float = bits === 32
  const head = float ? 58 : 44
  const size = n * ch * bytes
  const buf = new ArrayBuffer(head + size + (size & 1))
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
  const round = float ? null : rounder(bits)
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++, at += bytes) {
    const x = channels[c][i]
    if (!round) { v.setFloat32(at, x, true); continue }
    const y = round(x)
    if (bits === 16) v.setInt16(at, y, true)
    else { v.setUint8(at, y & 255); v.setUint8(at + 1, (y >> 8) & 255); v.setInt8(at + 2, y >> 16) }
  }
  return new Uint8Array(buf)
}
