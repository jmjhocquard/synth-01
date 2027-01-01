/** What a WAV file says of how its sound is to be played: the note it was recorded at, and a stretch that goes round. */
export interface Marks {
  /** As a MIDI note, with the cents above it. */
  root?: number
  cents?: number
  /** Frames; `to` is the first one after the loop. */
  loop?: { from: number; to: number; way: 'round' | 'back and forth' }
}
const whole = (x: unknown, lo: number, hi: number): x is number => Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi
/** Marks from a file or a backup, as far as they can be believed. */
export function cleanMarks(raw: unknown): Marks | undefined {
  const x = (raw ?? {}) as Marks, out: Marks = {}
  if (whole(x.root, 0, 127)) { out.root = x.root; if (typeof x.cents === 'number' && x.cents > 0 && x.cents < 100) out.cents = x.cents }
  if (x.loop && whole(x.loop.from, 0, 2 ** 31) && whole(x.loop.to, x.loop.from + 16, 2 ** 31)) out.loop = { from: x.loop.from, to: x.loop.to, way: x.loop.way === 'back and forth' ? 'back and forth' : 'round' }
  return out.root === undefined && !out.loop ? undefined : out
}
/** Reads the `smpl` part, wherever it stands in the file. Anything odd about it means there are none: the sound counts, not its marks. */
export async function readMarks(file: Blob): Promise<Marks | undefined> {
  const at = async (p: number, n: number) => new DataView(await file.slice(p, p + n).arrayBuffer())
  if (new TextDecoder('latin1').decode(await at(0, 4)) === 'RIFF') for (let p = 12, seen = 0; p + 8 <= file.size && seen < 4096; seen++) {
    const h = await at(p, 8), size = h.getUint32(4, true)
    if (h.getUint32(0) === 0x736d706c) {
      const v = await at(p + 8, Math.min(size, 60))
      if (v.byteLength < 36) return
      const loop = v.getUint32(28, true) > 0 && v.byteLength >= 60 ? { from: v.getUint32(44, true), to: v.getUint32(48, true) + 1, way: v.getUint32(40, true) === 1 ? 'back and forth' : 'round' } : undefined
      return cleanMarks({ root: v.getUint32(12, true), cents: (v.getUint32(16, true) / 2 ** 32) * 100, loop })
    }
    p += 8 + size + (size & 1)
  }
}
/** The marks of a stretch that begins at frame `from` and is `n` long. A loop that does not lie in it is left out. */
export function within(m: Marks | undefined, from: number, n: number): Marks | undefined {
  if (!m?.loop) return m
  const { loop, ...rest } = m, a = loop.from - from, b = loop.to - from
  return cleanMarks(a >= 0 && b <= n ? { ...rest, loop: { ...loop, from: a, to: b } } : rest)
}
/** A kept recording with its marks written behind the sound, for other programs. */
export function withMarks(bytes: Uint8Array<ArrayBuffer>, m: Marks | undefined, rate: number): Uint8Array<ArrayBuffer> {
  if (!m) return bytes
  const size = 36 + (m.loop ? 24 : 0), out = new Uint8Array(bytes.length + 8 + size), v = new DataView(out.buffer), at = bytes.length
  out.set(bytes)
  v.setUint32(4, out.length - 8, true)
  v.setUint32(at, 0x736d706c); v.setUint32(at + 4, size, true)
  v.setUint32(at + 16, Math.round(1e9 / rate), true); v.setUint32(at + 20, m.root ?? 60, true); v.setUint32(at + 24, Math.round(((m.cents ?? 0) / 100) * 2 ** 32), true)
  if (m.loop) { v.setUint32(at + 36, 1, true); v.setUint32(at + 48, m.loop.way === 'round' ? 0 : 1, true); v.setUint32(at + 52, m.loop.from, true); v.setUint32(at + 56, m.loop.to - 1, true) }
  return out
}
