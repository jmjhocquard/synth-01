/** Reads audio files a stretch at a time, so that a long one never has to fit into memory whole. Runs in a worker. */
import { ADTS, AudioSampleSink, BlobSource, FLAC, Input, type InputAudioTrack, MP3, MP4, OGG, QTFF, WAVE, WEBM } from 'mediabunny'
import { READS } from './formats.ts'
import { type Plain, readAiff, readCaf, readPlain, readWav } from './pcm.ts'
import { FileProblem } from './problem.ts'
import { type Look, Peaks, type Stretch, fold, nameOf } from './shape.ts'
import { type Container, sniff, tagSize } from './sniff.ts'

const nothing = () => new FileProblem('empty', 'There is no sound in that stretch of the file.')
const FORMATS = [WAVE, MP3, FLAC, OGG, ADTS, MP4, QTFF, WEBM]
async function plain(file: Blob, c: Container): Promise<Plain | null> {
  return c === 'wav' ? readWav(file) : c === 'aiff' ? readAiff(file) : c === 'caf' ? readCaf(file) : null
}
async function kind(file: Blob): Promise<Container> {
  if (!file.size) throw new FileProblem('empty', 'That file is empty.')
  const c = await sniff(file)
  if (!c) throw new FileProblem('unknown', `That is not an audio file SYNTH-01 knows. It reads ${READS}.`)
  return c
}
/** Runs `work` with the sound of a file, and lets go of the file whatever happens. */
async function withTrack<T>(file: Blob, c: Container, work: (t: InputAudioTrack) => Promise<T>): Promise<T> {
  const input = new Input({ formats: FORMATS, source: new BlobSource(file) })
  try {
    const t = await input.getPrimaryAudioTrack()
    if (!t) throw new FileProblem('empty', `This ${nameOf(c)} file has no sound in it.`)
    return await work(t)
  } catch (e) {
    throw e instanceof FileProblem ? e : new FileProblem('damaged', `This ${nameOf(c)} file is damaged and cannot be read.`)
  } finally { input.dispose() }
}
const text = async (file: Blob, from: number, to: number) => new TextDecoder('latin1').decode(await file.slice(Math.max(0, from), to).arrayBuffer())
/**
 * How much of the sound is gone from a file that was cut off, in seconds, where the file says how long it was meant to be. An MP3 says so
 * only in a frame of its own at the start; an Ogg file does not, but marks its last page.
 */
async function cutOff(file: Blob, c: Container, t: InputAudioTrack, seconds: number): Promise<number | null> {
  if (c === 'ogg') {
    const end = await text(file, file.size - 70000, file.size), page = end.lastIndexOf('OggS')
    return page >= 0 && !(end.charCodeAt(page + 5) & 4) ? 0 : null
  }
  if (c === 'mp3') { const at = tagSize(new Uint8Array(await file.slice(0, 10).arrayBuffer())); if (!/Xing|Info|VBRI/.test(await text(file, at, at + 2048))) return null }
  else if (c !== 'flac') return null
  const meant = await t.getDurationFromMetadata()
  return meant !== null && Number.isFinite(meant) && meant - seconds > 0.1 ? meant - seconds : null
}
/**
 * The seconds of sound in a file. An MP3 comes in blocks, and what fills the last one up is not part of the sound: LAME and those after it write
 * down how much that is, without which a loop would come back with a gap. A file that was cut off, or that another was stuck to, does not hold to it.
 */
async function lengthOf(file: Blob, c: Container, t: InputAudioTrack, rate: number): Promise<number> {
  const seconds = await t.computeDuration()
  if (c !== 'mp3') return seconds
  const at = tagSize(new Uint8Array(await file.slice(0, 10).arrayBuffer())), v = new DataView(await file.slice(at, at + 400).arrayBuffer()), head = String.fromCharCode(...new Uint8Array(v.buffer)), i = head.search(/Xing|Info/), flags = i < 0 || i + 12 > v.byteLength ? 0 : v.getUint32(i + 4)
  if (!(flags & 1)) return seconds
  const own = i + 12 + (flags & 2 ? 4 : 0) + (flags & 4 ? 100 : 0) + (flags & 8 ? 4 : 0)
  if (own + 24 > v.byteLength || !/^(LAME|Lavf|Lavc)/.test(head.slice(own, own + 4))) return seconds
  const block = rate >= 32000 ? 1152 : 576, sound = v.getUint32(i + 8) * block - (v.getUint16(own + 21) >> 4) - (v.getUint16(own + 22) & 4095), more = Math.round(seconds * rate) - sound
  return sound > 0 && more > 0 && more < 2 * block ? sound / rate : seconds
}
/** What a file holds, without decoding it. */
export async function look(file: Blob): Promise<Look> {
  const container = await kind(file), p = await plain(file, container)
  if (p) return { container, codec: p.codec, rate: p.rate, channels: p.channels, seconds: p.frames / p.rate, direct: true, cut: p.lost ? p.lost / p.rate : null }
  return withTrack(file, container, async (t) => {
    const codec = (await t.getCodec()) ?? String((await t.getInternalCodecId()) ?? 'unknown'), rate = await t.getSampleRate(), channels = await t.getNumberOfChannels(), seconds = await lengthOf(file, container, t, rate)
    if (!(rate > 0) || !(channels > 0) || !(seconds > 0)) throw new FileProblem('empty', `This ${nameOf(container)} file has no sound in it.`)
    if (!Number.isInteger(rate) || rate < 1000 || rate > 768000 || channels > 64 || !Number.isFinite(seconds)) throw new FileProblem('damaged', `This ${nameOf(container)} file is damaged and cannot be read.`)
    return { container, codec, rate, channels, seconds, direct: await t.canDecode(), cut: await cutOff(file, container, t, seconds) }
  })
}
/** Bytes read at a time from a file with plain samples. */
const PIECE = 4 * 1024 * 1024
interface Passage { rate: number; /** One or two. */ channels: number; /** Frames asked for. */ n: number }
/**
 * Goes through the sound between two moments, a piece at a time, so that neither a long stretch nor eight channels ever stand in memory as
 * a whole. `start` is told what to expect, `each` gets one or two channels and where they belong. Gives the first frame nothing came for.
 */
async function pass(file: Blob, from: number, to: number, start: (p: Passage) => void, each: (piece: Float32Array<ArrayBuffer>[], at: number) => void): Promise<Passage & { last: number }> {
  const container = await kind(file), p = await plain(file, container)
  if (p) {
    const a = Math.max(0, Math.min(p.frames, Math.round(from * p.rate))), n = Math.max(0, Math.min(p.frames, Math.round(to * p.rate)) - a), step = Math.max(1, Math.floor(PIECE / (p.wide * p.channels))), about = { rate: p.rate, channels: Math.min(2, p.channels), n }
    if (!n) throw nothing()
    start(about)
    for (let at = 0; at < n; at += step) each(fold(await readPlain(file, p, a + at, a + Math.min(n, at + step))), at)
    return { ...about, last: n }
  }
  return withTrack(file, container, async (t) => {
    const rate = await t.getSampleRate(), count = await t.getNumberOfChannels(), end = Math.min(to, await lengthOf(file, container, t, rate)), begin = Math.max(0, Math.min(from, end)), n = Math.round((end - begin) * rate), about = { rate, channels: Math.min(2, count), n }
    if (n < 1) throw nothing()
    if (!(await t.canDecode())) throw new FileProblem('browser', `This browser cannot read ${nameOf(container)} files of this kind.`)
    start(about)
    const first = Math.round(begin * rate)
    let last = 0
    try {
      for await (const s of new AudioSampleSink(t).samples(begin, end)) {
        try {
          // Both in whole frames of the file: rounded together, blocks could end up one frame apart or over each other.
          const at = Math.round(s.timestamp * rate) - first, skip = Math.max(0, -at), take = Math.min(s.numberOfFrames, n - at) - skip
          if (take <= 0) continue
          const piece = Array.from({ length: count }, () => new Float32Array(take))
          for (let c = 0; c < Math.min(count, s.numberOfChannels); c++) { s.copyTo(piece[c], { planeIndex: c, format: 'f32-planar', frameOffset: skip, frameCount: take }); for (let i = 0; i < take; i++) if (!Number.isFinite(piece[c][i])) piece[c][i] = 0 }
          each(fold(piece), at + skip)
          last = Math.max(last, at + skip + take)
        } finally { s.close() }
      }
    } catch (e) { if (!last) throw e }
    if (!last) throw new FileProblem('damaged', `This ${nameOf(container)} file is damaged and cannot be read.`)
    return { ...about, last }
  })
}
/** The sound between two moments, in seconds. */
export async function stretch(file: Blob, from: number, to: number, progress?: (f: number) => void): Promise<Stretch> {
  let data: Float32Array<ArrayBuffer>[] = []
  const { rate, n, last } = await pass(file, from, to, (p) => { data = Array.from({ length: p.channels }, () => new Float32Array(p.n)) }, (piece, at) => {
    data.forEach((d, c) => { d.set(piece[c], at) })
    progress?.((at + piece[0].length) / data[0].length)
  })
  // Codecs work in frames, so the last one may end a little early without anything being lost.
  const missing = (n - last) / rate, cut = missing > 0.1
  return { data: cut ? data.map((d) => d.slice(0, last)) : data, rate, missing: cut ? missing : 0 }
}
/** Reads a file from beginning to end and draws it on the way. Gives the seconds that could be read. */
export async function scan(file: Blob, bins: number, piece: (from: number, peaks: Int8Array<ArrayBuffer>, of: number) => void): Promise<number> {
  let peaks: Peaks | null = null, told = 0
  const tell = (last = false) => { const x = peaks?.take(last); if (x) piece(x.from, x.peaks, peaks!.bins); told = performance.now() }
  const { rate, last } = await pass(file, 0, Number.POSITIVE_INFINITY, (p) => { peaks = new Peaks(p.n, bins) }, (d, at) => { peaks!.add(d, at); if (performance.now() - told > 120) tell() })
  tell(true)
  return last / rate
}
