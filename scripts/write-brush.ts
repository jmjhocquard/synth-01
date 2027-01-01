/**
 * Writes `src/ui/brush.png`, the strokes of the brushed plates, from a photographed map: "Metal009" by ambientCG.com (https://ambientcg.com/a/Metal009), CC0 1.0.
 * Run with the path of its colour map: `node scripts/write-brush.ts Metal009_1K-JPG_Color.jpg`. Only the strokes are kept, as light and dark over whatever colour
 * the plate has: what is broader than a stroke (stains, uneven light) is taken out, because it would show where the tile repeats, and the page has its own lamp.
 */
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { crc32, deflateSync } from 'node:zlib'

const sharp = createRequire(createRequire(import.meta.url).resolve('astro'))('sharp')
const { data, info } = await sharp(process.argv[2]).greyscale().raw().toBuffer({ resolveWithObject: true })
const W: number = info.width, H: number = info.height, ROWS = 512, JOIN = 64
/** The mean of a window around every point. The map closes in itself on all sides, and so does this. */
const mean = (src: Float32Array, rx: number, ry: number) => {
  const a = new Float32Array(W * H), b = new Float32Array(W * H)
  for (let y = 0; y < H; y++) for (let x = 0, s = 0; x < W; x++) { if (!x) for (let i = -rx; i <= rx; i++) s += src[y * W + ((i + W) % W)]; a[y * W + x] = s / (2 * rx + 1); s += src[y * W + ((x + rx + 1) % W)] - src[y * W + ((x - rx + W) % W)] }
  for (let x = 0; x < W; x++) for (let y = 0, s = 0; y < H; y++) { if (!y) for (let i = -ry; i <= ry; i++) s += a[((i + H) % H) * W + x]; b[y * W + x] = s / (2 * ry + 1); s += a[((y + ry + 1) % H) * W + x] - a[((y - ry + H) % H) * W + x] }
  return b
}
const all = Float32Array.from(data), broad = mean(all, 24, 3), fine = mean(all, 14, 0)
const stroke = fine.map((v, i) => v - broad[i])
// The last rows turn into those that come before the first, so the tile closes from top to bottom too.
const tile = new Float32Array(W * ROWS)
for (let y = 0; y < ROWS; y++) { const k = Math.max(0, (y - (ROWS - JOIN)) / JOIN), a = Math.sqrt(1 - k), b = Math.sqrt(k); for (let x = 0; x < W; x++) tile[y * W + x] = stroke[(y + JOIN) * W + x] * a + (k ? stroke[(y + JOIN - ROWS + H) % H * W + x] * b : 0) }
const spread = Math.sqrt(tile.reduce((s, v) => s + v * v, 0) / tile.length)
// Seven shades: nothing, three dark, three light. As much light as dark, so the plate keeps its colour.
const ALPHA = [0, 3, 6, 10, 5, 11, 18], rows: Buffer[] = []
const shade = (z: number) => { const k = Math.min(3, Math.floor((Math.abs(z) + 0.35) / 0.6)); return !k ? 0 : z < 0 ? k : 3 + k }
for (let y = 0; y < ROWS; y++) { const row = Buffer.alloc(1 + W / 2); for (let x = 0; x < W; x++) row[1 + (x >> 1)] |= shade(tile[y * W + x] / spread) << (x & 1 ? 0 : 4); rows.push(row) }
const part = (type: string, body: Buffer) => { const d = Buffer.concat([Buffer.from(type), body]), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(body.length); crc.writeUInt32BE(crc32(d)); return Buffer.concat([len, d, crc]) }
const head = Buffer.alloc(13)
head.writeUInt32BE(W, 0); head.writeUInt32BE(ROWS, 4); head.set([4, 3, 0, 0, 0], 8)
const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('PLTE', Buffer.from(ALPHA.flatMap((_, i) => Array(3).fill(i > 3 ? 255 : 0)))), part('tRNS', Buffer.from(ALPHA)), part('IDAT', deflateSync(Buffer.concat(rows), { level: 9 })), part('IEND', Buffer.alloc(0))])
writeFileSync(new URL('../src/ui/brush.png', import.meta.url), png)
console.log(`${W} x ${ROWS}, ${png.length} bytes`)
