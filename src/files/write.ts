/**
 * Writes finished sound into a file. The container always holds what its name says. Runs in a worker.
 * Only formats that come out the same in every browser are here. Opus is not: its encoder is the browser's own, and WebKit's loses 13 ms.
 */
import { LATE } from '../late.ts'
import { AudioSample, AudioSampleSource, BufferTarget, FlacOutputFormat, Mp3OutputFormat, Output, Quality } from 'mediabunny'
import { type Extras, TELL, encodeWav, rounder, titleBytes } from '../audio/wav.ts'
import { type Format, type Goal, KINDS, RATES, holds } from './formats.ts'
import { FileProblem } from './problem.ts'
import { containerOf, tagSize } from './sniff.ts'

export { type Format, type Goal, KINDS, RATES, holds }

export function encodeAiff(channels: readonly Float32Array[], rate: number, bits: 16 | 24, { dither, title, progress }: Extras = {}): Uint8Array<ArrayBuffer> {
  const ch = channels.length, n = channels[0]?.length ?? 0, wide = bits / 8, size = n * ch * wide, name = titleBytes(title, false), end = 54 + size + (size & 1), buf = new ArrayBuffer(end + (name.size ? 8 + name.text.length : 0)), v = new DataView(buf)
  const tag = (at: number, s: string) => { for (let i = 0; i < 4; i++) v.setUint8(at + i, s.charCodeAt(i)) }
  tag(0, 'FORM'); v.setUint32(4, buf.byteLength - 8); tag(8, 'AIFF')
  tag(12, 'COMM'); v.setUint32(16, 18); v.setUint16(20, ch); v.setUint32(22, n); v.setUint16(26, bits)
  // The rate as an 80-bit number: an exponent, then the digits with the first one in front.
  const e = Math.floor(Math.log2(rate))
  v.setUint16(28, 16383 + e); v.setUint32(30, rate * 2 ** (31 - e)); v.setUint32(34, 0)
  tag(38, 'SSND'); v.setUint32(42, size + 8)
  if (name.size) { tag(end, 'NAME'); v.setUint32(end + 4, name.size); new Uint8Array(buf).set(name.text, end + 8) }
  const round = rounder(bits, dither)
  for (let i = 0, at = 54; i < n; i++) { if (progress && i % TELL === TELL - 1) progress(i / n); for (let c = 0; c < ch; c++, at += wide) { const y = round(channels[c][i]); if (wide === 2) v.setInt16(at, y); else { v.setInt8(at, y >> 16); v.setUint16(at + 1, y & 65535) } } }
  return new Uint8Array(buf)
}
const ready = new Set<string>()
/** The encoders that come with the app are used even where the browser says it has one: some lose the end of the sound, others fail. */
async function prepare(format: 'mp3' | 'flac') {
  if (ready.has(format)) return
  const late = () => { throw new Error(LATE) }
  if (format === 'mp3') (await import('@mediabunny/mp3-encoder').catch(late)).registerMp3Encoder()
  else (await import('@mediabunny/flac-encoder').catch(late)).registerFlacEncoder()
  ready.add(format)
}
/**
 * MP3 codes whole blocks, so there is silence before and after the sound. How much there is in front stands in the file already; this adds
 * how much there is behind, and players that read it give back exactly the length that went in. Without it the sound ends some milliseconds late.
 */
function markEnd(b: Uint8Array, n: number) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), start = tagSize(b), mono = b[start + 3] >> 6 === 3, x = start + (mono ? 21 : 36), word = (at: number) => v.getUint32(at)
  if ((word(x) !== 0x496e666f && word(x) !== 0x58696e67) || word(x + 116) !== 0x4c414d45) return
  const lame = x + 116, blocks = word(x + 8), before = (b[lame + 21] << 4) | (b[lame + 22] >> 4), after = blocks * 1152 - before - n
  if (after < 0 || after > 4095) return
  b[lame + 22] = (b[lame + 22] & 0xf0) | (after >> 8)
  b[lame + 23] = after & 255
  let sum = 0
  for (let i = start; i < lame + 34; i++) { sum ^= b[i]; for (let k = 0; k < 8; k++) sum = (sum >>> 1) ^ (sum & 1 ? 0xa001 : 0) }
  v.setUint16(lame + 34, sum)
}
export async function write(channels: readonly Float32Array[], rate: number, goal: Goal, progress?: (f: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const { format } = goal, n = channels[0]?.length ?? 0, ch = channels.length
  if (!n) throw new FileProblem('empty', 'There is no sound to write.')
  if (!holds(format, rate)) throw new FileProblem('refused', `${format.toUpperCase()} files cannot hold ${rate / 1000} kHz.`)
  if (goal.format === 'wav') return encodeWav(channels, rate, goal.bits, { ...goal, progress })
  if (goal.format === 'aiff') return encodeAiff(channels, rate, goal.bits, { ...goal, progress })
  await prepare(goal.format)
  const target = new BufferTarget(), out = new Output({ format: format === 'mp3' ? new Mp3OutputFormat() : new FlacOutputFormat(), target })
  const source = new AudioSampleSource({ codec: goal.format, ...(goal.format === 'mp3' ? { quality: new Quality({ bitrate: goal.kbps * 1000 }) } : {}) })
  out.addAudioTrack(source)
  if (goal.title) out.setMetadataTags({ title: goal.title.slice(0, 200) })
  await out.start()
  const bits = goal.format === 'flac' ? goal.bits : 0, round = bits ? rounder(bits, goal.dither) : null, value = round ? (bits === 16 ? round : (x: number) => round(x) << 8) : (x: number) => Math.max(-1, Math.min(1, x))
  for (let from = 0; from < n; from += rate) {
    const count = Math.min(rate, n - from), data = new (bits === 16 ? Int16Array : bits ? Int32Array : Float32Array)(count * ch)
    for (let i = 0; i < count; i++) for (let c = 0; c < ch; c++) data[i * ch + c] = value(channels[c][from + i])
    const s = new AudioSample({ data, format: bits === 16 ? 's16' : bits ? 's32' : 'f32', numberOfChannels: ch, sampleRate: rate, timestamp: from / rate })
    try { await source.add(s) } finally { s.close() }
    progress?.((from + count) / n)
  }
  source.close()
  await out.finalize()
  const bytes = new Uint8Array(target.buffer!)
  if (containerOf(bytes.subarray(tagSize(bytes))) !== KINDS[format].container) throw new FileProblem('refused', 'The file did not come out right, so it was not saved.')
  if (format === 'mp3') markEnd(bytes, n)
  return bytes
}
