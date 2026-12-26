/**
 * Writes finished sound into a file. The container always holds what its name says. Runs in a worker.
 * Only formats that come out the same in every browser are here. Opus is not: its encoder is the browser's own, and WebKit's loses 13 ms.
 */
import { AudioSample, AudioSampleSource, BufferTarget, FlacOutputFormat, Mp3OutputFormat, Output, Quality } from 'mediabunny'
import { type WavFormat, encodeWav, rounder } from '../audio/wav.ts'
import { FileProblem } from './problem.ts'
import { type Container, containerOf } from './sniff.ts'

export type Goal = { format: 'wav'; bits: WavFormat } | { format: 'aiff' | 'flac'; bits: 16 | 24 } | { format: 'mp3'; kbps: number }
export type Format = Goal['format']
/** Sample rates each format can hold. The sound is never turned into another one on the way. */
export const RATES: Readonly<Record<Format, readonly number[]>> = {
  wav: [44100, 48000, 88200, 96000], aiff: [44100, 48000, 88200, 96000], flac: [44100, 48000, 88200, 96000], mp3: [44100, 48000],
}
export const KINDS: Readonly<Record<Format, { ending: string; mime: string; container: Container }>> = {
  wav: { ending: 'wav', mime: 'audio/wav', container: 'wav' }, aiff: { ending: 'aiff', mime: 'audio/aiff', container: 'aiff' }, flac: { ending: 'flac', mime: 'audio/flac', container: 'flac' },
  mp3: { ending: 'mp3', mime: 'audio/mpeg', container: 'mp3' },
}

export function encodeAiff(channels: readonly Float32Array[], rate: number, bits: 16 | 24): Uint8Array<ArrayBuffer> {
  const ch = channels.length, n = channels[0]?.length ?? 0, wide = bits / 8, size = n * ch * wide, buf = new ArrayBuffer(54 + size + (size & 1)), v = new DataView(buf)
  const tag = (at: number, s: string) => { for (let i = 0; i < 4; i++) v.setUint8(at + i, s.charCodeAt(i)) }
  tag(0, 'FORM'); v.setUint32(4, buf.byteLength - 8); tag(8, 'AIFF')
  tag(12, 'COMM'); v.setUint32(16, 18); v.setUint16(20, ch); v.setUint32(22, n); v.setUint16(26, bits)
  // The rate as an 80-bit number: an exponent, then the digits with the first one in front.
  const e = Math.floor(Math.log2(rate))
  v.setUint16(28, 16383 + e); v.setUint32(30, rate * 2 ** (31 - e)); v.setUint32(34, 0)
  tag(38, 'SSND'); v.setUint32(42, size + 8)
  const round = rounder(bits)
  for (let i = 0, at = 54; i < n; i++) for (let c = 0; c < ch; c++, at += wide) { const y = round(channels[c][i]); if (wide === 2) v.setInt16(at, y); else { v.setInt8(at, y >> 16); v.setUint16(at + 1, y & 65535) } }
  return new Uint8Array(buf)
}
const ready = new Set<string>()
/** The encoders that come with the app are used even where the browser says it has one: some lose the end of the sound, others fail. */
async function prepare(format: 'mp3' | 'flac') {
  if (ready.has(format)) return
  if (format === 'mp3') (await import('@mediabunny/mp3-encoder')).registerMp3Encoder()
  else (await import('@mediabunny/flac-encoder')).registerFlacEncoder()
  ready.add(format)
}
export async function write(channels: readonly Float32Array[], rate: number, goal: Goal, progress?: (f: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const { format } = goal, n = channels[0]?.length ?? 0, ch = channels.length
  if (!n) throw new FileProblem('empty', 'There is no sound to write.')
  if (!RATES[format].includes(rate)) throw new FileProblem('refused', `${format.toUpperCase()} files cannot hold ${rate / 1000} kHz.`)
  if (goal.format === 'wav') return encodeWav(channels, rate, goal.bits)
  if (goal.format === 'aiff') return encodeAiff(channels, rate, goal.bits)
  await prepare(goal.format)
  const target = new BufferTarget(), out = new Output({ format: format === 'mp3' ? new Mp3OutputFormat() : new FlacOutputFormat(), target })
  const source = new AudioSampleSource({ codec: goal.format, ...(goal.format === 'mp3' ? { quality: new Quality({ bitrate: goal.kbps * 1000 }) } : {}) })
  out.addAudioTrack(source)
  await out.start()
  const bits = goal.format === 'flac' ? goal.bits : 0, round = bits ? rounder(bits) : null, value = round ? (bits === 16 ? round : (x: number) => round(x) << 8) : (x: number) => Math.max(-1, Math.min(1, x))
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
  if (containerOf(bytes) !== KINDS[format].container) throw new FileProblem('refused', 'The file did not come out right, so it was not saved.')
  return bytes
}
