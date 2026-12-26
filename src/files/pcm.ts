/**
 * Reads WAV, AIFF, AIFF-C and CAF files that hold plain samples. No browser reads the last three in all engines. WAV is here because what a
 * recorder left unfinished, or a header that states wrong sizes, must neither lose the sound nor go unnoticed.
 */
import { FileProblem } from './problem.ts'

/** Where the samples lie in a file and how they are written there. */
export interface Plain {
  codec: string
  rate: number
  channels: number
  frames: number
  /** First byte of the samples. */
  at: number
  /** Bytes of one sample of one channel. */
  wide: 1 | 2 | 3 | 4 | 8
  float: boolean
  little: boolean
  unsigned: boolean
  /** Frames the file says it has and does not hold, because it was cut off. */
  lost?: number
}
const damaged = (what: string) => new FileProblem('damaged', `This ${what} file is damaged.`)
const view = async (file: Blob, at: number, n: number) => new DataView(await file.slice(at, at + n).arrayBuffer())
const four = (v: DataView, at: number) => String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3))
const whole = (bits: number) => { const n = Math.ceil(bits / 8); return n >= 1 && n <= 4 ? (n as 1 | 2 | 3 | 4) : null }
/** The 80-bit number that AIFF writes its sample rate in. */
export function extended(v: DataView, at: number): number {
  const e = v.getUint16(at) & 0x7fff, m = v.getUint32(at + 2) * 2 ** 32 + v.getUint32(at + 6)
  return e === 0x7fff ? Number.NaN : m * 2 ** (e - 16383 - 63)
}
/** Real files have a dozen parts. One made of millions of empty ones would be walked through for minutes. */
const PARTS = 4096
function sound(p: Plain, what: string, size: number): Plain {
  // A file that was cut off says it has more than it has.
  const frames = Math.min(p.frames, Math.floor(Math.max(0, size - p.at) / (p.wide * p.channels)))
  if (!(p.rate >= 1000 && p.rate <= 768000) || !(p.channels >= 1 && p.channels <= 64)) throw damaged(what)
  if (frames < 1) throw new FileProblem('empty', `This ${what} file has no sound in it.`)
  // Some old files have a rate with a fraction, by which nobody hears a difference.
  return { ...p, rate: Math.round(p.rate), frames, ...(p.frames > frames ? { lost: p.frames - frames } : {}) }
}
/** Null for a WAV file that is compressed. */
export async function readWav(file: Blob): Promise<Plain | null> {
  const riff = (await view(file, 4, 4)).getUint32(0, true)
  let fmt: DataView | null = null, at = 0, bytes = 0, big = 0, p = 12, seen = 0
  while (p + 8 <= file.size && !(fmt && at)) {
    if (++seen > PARTS) throw damaged('WAV')
    const h = await view(file, p, 8), id = four(h, 0)
    let size = h.getUint32(4, true)
    if (id === 'ds64') { const v = await view(file, p + 8, 16); if (v.byteLength === 16) big = Number(v.getBigUint64(8, true)) }
    else if (id === 'fmt ') fmt = await view(file, p + 8, Math.min(size, 40))
    else if (id === 'data') {
      at = p + 8
      // A recorder that was still writing leaves 0 or the largest number there is: the sound goes on to the end of the file.
      const unfinished = size === 0xffffffff ? !big : size === 0 && riff + 8 <= at
      bytes = size = unfinished ? file.size - at : size === 0xffffffff ? big : size
    }
    p += 8 + size + (size & 1)
  }
  if (!fmt || fmt.byteLength < 14) throw damaged('WAV')
  if (!at) throw p > file.size + 1 ? damaged('WAV') : new FileProblem('empty', 'This WAV file has no sound in it.')
  const long = fmt.byteLength >= 26 && fmt.getUint16(0, true) === 0xfffe, kind = fmt.getUint16(long ? 24 : 0, true), channels = fmt.getUint16(2, true), block = fmt.getUint16(12, true) / channels
  if (kind !== 1 && kind !== 3) return null
  const bits = fmt.byteLength >= 16 ? fmt.getUint16(14, true) : 8, float = kind === 3, own = float && bits === 64 ? 8 : whole(bits)
  // 24 bits may stand in four bytes. The size of a block says so, if it can be believed.
  const wide = !float && own && block > own && block <= 4 && Number.isInteger(block) ? (block as Plain['wide']) : own
  if (!wide || !channels || (float && wide < 4)) throw damaged('WAV')
  return sound({ codec: `pcm-${float ? 'f' : wide === 1 ? 'u' : 's'}${wide * 8}`, rate: fmt.getUint32(4, true), channels, frames: Math.floor(bytes / (wide * channels)), at, wide, float, little: true, unsigned: wide === 1 }, 'WAV', file.size)
}
/** AIFF-C kinds that are plain samples: width in bytes, float, little endian, unsigned. */
const KINDS: Readonly<Record<string, readonly [number, boolean, boolean, boolean]>> = {
  NONE: [0, false, false, false], twos: [0, false, false, false], sowt: [0, false, true, false], 'raw ': [1, false, false, true], in24: [3, false, false, false], in32: [4, false, false, false],
  fl32: [4, true, false, false], FL32: [4, true, false, false], fl64: [8, true, false, false], FL64: [8, true, false, false],
}
export async function readAiff(file: Blob): Promise<Plain> {
  let common: { channels: number; frames: number; bits: number; rate: number; kind: string } | null = null, at = 0
  for (let p = 12, seen = 0; p + 8 <= file.size && !(common && at);) {
    if (++seen > PARTS) throw damaged('AIFF')
    const h = await view(file, p, 8), id = four(h, 0), size = h.getUint32(4)
    if (id === 'COMM') {
      const v = await view(file, p + 8, Math.min(size, 22))
      if (v.byteLength < 18) throw damaged('AIFF')
      common = { channels: v.getUint16(0), frames: v.getUint32(2), bits: v.getUint16(6), rate: extended(v, 8), kind: v.byteLength >= 22 ? four(v, 18) : 'NONE' }
    } else if (id === 'SSND') {
      const v = await view(file, p + 8, 4)
      if (v.byteLength < 4) throw damaged('AIFF')
      at = p + 16 + v.getUint32(0)
    }
    p += 8 + size + (size & 1)
  }
  if (!common) throw damaged('AIFF')
  if (!at) throw new FileProblem('empty', 'This AIFF file has no sound in it.')
  const kind = Object.hasOwn(KINDS, common.kind) ? KINDS[common.kind] : null, wide = kind && ((kind[0] || whole(common.bits)) as Plain['wide'] | null)
  if (!kind || !wide) throw new FileProblem('browser', `This AIFF file is compressed (${common.kind.trim()}), which cannot be read here. Save it as WAV.`)
  return sound({ codec: common.kind === 'NONE' ? 'pcm' : common.kind.trim(), rate: common.rate, channels: common.channels, frames: common.frames, at, wide, float: kind[1], little: kind[2], unsigned: kind[3] }, 'AIFF', file.size)
}
export async function readCaf(file: Blob): Promise<Plain> {
  let desc: DataView | null = null, at = 0, bytes = 0
  for (let p = 8, seen = 0; p + 12 <= file.size && !(desc && at);) {
    if (++seen > PARTS) throw damaged('CAF')
    const h = await view(file, p, 12), id = four(h, 0), size = Number(h.getBigInt64(4))
    if (id === 'desc') desc = await view(file, p + 12, 32)
    else if (id === 'data') {
      at = p + 16
      // A recorder that was still writing leaves -1: the sound goes on to the end of the file.
      bytes = size < 0 ? file.size - at : size - 4
    }
    if (size < 0) break
    p += 12 + size
  }
  if (!desc || desc.byteLength < 32) throw damaged('CAF')
  if (!at) throw new FileProblem('empty', 'This CAF file has no sound in it.')
  const kind = four(desc, 8), flags = desc.getUint32(12), channels = desc.getUint32(24), bits = desc.getUint32(28), float = (flags & 1) === 1
  if (kind !== 'lpcm') throw new FileProblem('browser', `This CAF file is compressed (${kind.trim()}), which cannot be read here. Save it as WAV.`)
  const wide = float && bits === 64 ? 8 : whole(bits)
  if (!wide || !channels || (float && wide < 4) || desc.getUint32(16) !== wide * channels) throw damaged('CAF')
  return sound({ codec: 'pcm', rate: desc.getFloat64(0), channels, frames: Math.floor(bytes / (wide * channels)), at, wide, float, little: (flags & 2) === 2, unsigned: false }, 'CAF', file.size)
}
/** Frames `from` to `to`, one array for each channel. Only that stretch of the file is read. */
export async function readPlain(file: Blob, p: Plain, from: number, to: number): Promise<Float32Array[]> {
  const a = Math.max(0, Math.min(p.frames, Math.round(from))), n = Math.max(0, Math.min(p.frames, Math.round(to)) - a), step = p.wide * p.channels
  const v = await view(file, p.at + a * step, n * step), out = Array.from({ length: p.channels }, () => new Float32Array(n)), { little, wide } = p
  const one = p.float ? (wide === 8 ? (i: number) => v.getFloat64(i, little) : (i: number) => v.getFloat32(i, little))
    : p.unsigned ? (i: number) => (v.getUint8(i) - 128) / 128
      : wide === 1 ? (i: number) => v.getInt8(i) / 128
        : wide === 2 ? (i: number) => v.getInt16(i, little) / 32768
          : wide === 3 ? (i: number) => (little ? (v.getInt8(i + 2) << 16) | v.getUint16(i, true) : (v.getInt16(i) << 8) | v.getUint8(i + 2)) / 8388608
            : (i: number) => v.getInt32(i, little) / 2147483648
  for (let i = 0; i < n; i++) for (let c = 0; c < p.channels; c++) { const x = one((i * p.channels + c) * wide); out[c][i] = Number.isFinite(x) ? x : 0 }
  return out
}
