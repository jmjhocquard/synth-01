/** Just enough of ZIP for a project with its recordings. Written without compression, which recordings hardly gain from; read with or without. */
import { FileProblem } from './problem.ts'

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
export function crc(b: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const LIMIT = 0xffffffff, broken = () => new FileProblem('damaged', 'This project file is damaged.')
/** Something to put into a ZIP. One that lies in a Blob already comes with its sum, worked out in a worker. */
export type Packed = { name: string; bytes: Uint8Array<ArrayBuffer> } | { name: string; bytes: Blob; sum: number }
/** Puts a file together. Each entry becomes a Blob at once, which a browser may keep on disk, so that many recordings need not stand in memory together. */
export class Packer {
  private readonly parts: BlobPart[] = []
  private readonly list: BlobPart[] = []
  private at = 0
  private width = 0
  private count = 0
  add(x: Packed) {
    const n = new TextEncoder().encode(x.name), sum = 'sum' in x ? x.sum : crc(x.bytes), body = 'sum' in x ? x.bytes : new Blob([x.bytes]), size = body.size, local = new DataView(new ArrayBuffer(30)), entry = new DataView(new ArrayBuffer(46))
    // Fixed date, the first that ZIP knows, so that the same project gives the same file.
    const both = (v: DataView, o: number) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 4, 0, true); v.setUint16(o + 6, 0, true); v.setUint16(o + 8, 33, true); v.setUint32(o + 10, sum, true); v.setUint32(o + 14, size, true); v.setUint32(o + 18, size, true); v.setUint16(o + 22, n.length, true) }
    local.setUint32(0, 0x04034b50, true); both(local, 4)
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); both(entry, 6); entry.setUint32(42, this.at, true)
    this.parts.push(local.buffer as ArrayBuffer, n, body); this.list.push(entry.buffer as ArrayBuffer, n)
    this.at += 30 + n.length + size; this.width += 46 + n.length
    if (this.at + this.width > LIMIT || ++this.count > 65535) throw new FileProblem('large', 'That is too much for one file.')
  }
  blob(): Blob {
    const end = new DataView(new ArrayBuffer(22))
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, this.count, true); end.setUint16(10, this.count, true); end.setUint32(12, this.width, true); end.setUint32(16, this.at, true)
    return new Blob([...this.parts, ...this.list, end.buffer as ArrayBuffer], { type: 'application/zip' })
  }
}
export function zip(files: readonly Packed[]): Blob {
  const p = new Packer()
  for (const f of files) p.add(f)
  return p.blob()
}
export interface Entry { name: string; size: number; /** Unpacks it, and checks that it is what was packed. */ bytes: () => Promise<Uint8Array<ArrayBuffer>> }
export const isZip = (head: Uint8Array) => head[0] === 0x50 && head[1] === 0x4b && head[2] === 3 && head[3] === 4
/** What is in a file. `most` is the largest size a single entry may unpack to: a small file can claim to hold any amount. */
export async function unzip(file: Blob, most: number): Promise<Entry[]> {
  const tail = Math.max(0, file.size - 65557), t = new DataView(await file.slice(tail).arrayBuffer())
  let e = t.byteLength - 22
  while (e >= 0 && t.getUint32(e, true) !== 0x06054b50) e--
  if (e < 0) throw broken()
  const count = t.getUint16(e + 10, true), size = t.getUint32(e + 12, true), from = t.getUint32(e + 16, true)
  if (from + size > tail + e) throw broken()
  // The list of a real project is some hundred bytes for each recording.
  if (size > 16 * 1024 * 1024) throw new FileProblem('large', 'There is too much in this file.')
  const v = new DataView(await file.slice(from, from + size).arrayBuffer()), out: Entry[] = [], spans: [number, number][] = [], text = new TextDecoder()
  for (let i = 0, p = 0; i < count; i++) {
    if (p + 46 > v.byteLength || v.getUint32(p, true) !== 0x02014b50) throw broken()
    const flags = v.getUint16(p + 8, true), way = v.getUint16(p + 10, true), sum = v.getUint32(p + 16, true), packed = v.getUint32(p + 20, true), full = v.getUint32(p + 24, true), n = v.getUint16(p + 28, true), skip = v.getUint16(p + 30, true) + v.getUint16(p + 32, true), at = v.getUint32(p + 42, true)
    if (p + 46 + n > v.byteLength) throw broken()
    const name = text.decode(new Uint8Array(v.buffer, p + 46, n))
    p += 46 + n + skip
    if (name.endsWith('/')) continue
    spans.push([at, at + 30 + (packed === LIMIT ? 0 : packed)])
    out.push({ name, size: full, bytes: async () => {
      if (flags & 1 || (way !== 0 && way !== 8) || packed === LIMIT || full === LIMIT) throw new FileProblem('damaged', 'This file is packed in a way SYNTH-01 cannot open.')
      // A small file that swells to hundreds of megabytes holds silence, and enough of them would fill the disk.
      if (full > most || (full > 16 * 1024 * 1024 && full > packed * 200)) throw new FileProblem('large', 'Something in this file is too large.')
      const h = new DataView(await file.slice(at, at + 30).arrayBuffer())
      if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw broken()
      const start = at + 30 + h.getUint16(26, true) + h.getUint16(28, true), body = file.slice(start, start + packed), b = way ? await inflate(body, full) : new Uint8Array(await body.arrayBuffer())
      if (b.length !== full || crc(b) !== sum) throw broken()
      return b
    } })
  }
  // Every entry has bytes of its own. Thousands of names for the same bytes would make a small file fill the disk.
  spans.sort((a, b) => a[0] - b[0])
  if (spans.some(([at], i) => i > 0 && at < spans[i - 1][1])) throw broken()
  return out
}
/** Stops as soon as more comes out than was announced. */
async function inflate(body: Blob, full: number): Promise<Uint8Array<ArrayBuffer>> {
  const out = new Uint8Array(full), r = body.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  let at = 0
  try {
    for (;;) {
      const { done, value } = await r.read()
      if (done) break
      if (at + value.length > full) { void r.cancel().catch(() => {}); throw broken() }
      out.set(value, at)
      at += value.length
    }
  } catch { throw broken() }
  return at === full ? out : out.slice(0, at)
}
