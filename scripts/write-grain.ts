/** Writes `src/ui/grain.png`, the blasted surface of the plates: single points a little lighter or darker than the plate, so few shades that the file is small enough to travel inside the style sheet. Always the same. */
import { writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'

const N = 96, rows: Buffer[] = []
let seed = 20270101
const next = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
// Four shades in two bits: nothing, a dark point, a darker one, a light one.
for (let y = 0; y < N; y++) { const row = Buffer.alloc(1 + N / 4); for (let x = 0; x < N; x++) { const r = next(), v = r < 0.52 ? 0 : r < 0.72 ? 1 : r < 0.8 ? 2 : 3; row[1 + (x >> 2)] |= v << (6 - 2 * (x & 3)) } rows.push(row) }
const part = (type: string, data: Buffer) => { const body = Buffer.concat([Buffer.from(type), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4); len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(body)); return Buffer.concat([len, body, crc]) }
const head = Buffer.alloc(13)
head.writeUInt32BE(N, 0); head.writeUInt32BE(N, 4); head.set([2, 3, 0, 0, 0], 8)
writeFileSync(new URL('../src/ui/grain.png', import.meta.url), Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('PLTE', Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 255, 255])), part('tRNS', Buffer.from([0, 6, 11, 7])), part('IDAT', deflateSync(Buffer.concat(rows), { level: 9 })), part('IEND', Buffer.alloc(0))]))
