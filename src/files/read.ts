/** Reads audio files a stretch at a time, so that a long one never has to fit into memory whole. Runs in a worker. */
import { ADTS, AudioSampleSink, BlobSource, FLAC, Input, type InputAudioTrack, MP3, MP4, OGG, QTFF, WAVE, WEBM } from 'mediabunny'
import { type Plain, readAiff, readCaf, readPlain } from './pcm.ts'
import { FileProblem } from './problem.ts'
import { type Look, type Stretch, fold, nameOf } from './shape.ts'
import { type Container, sniff } from './sniff.ts'

const nothing = () => new FileProblem('empty', 'There is no sound in that stretch of the file.')
const FORMATS = [WAVE, MP3, FLAC, OGG, ADTS, MP4, QTFF, WEBM]
async function plain(file: Blob, c: Container): Promise<Plain | null> {
  return c === 'aiff' ? readAiff(file) : c === 'caf' ? readCaf(file) : null
}
async function kind(file: Blob): Promise<Container> {
  if (!file.size) throw new FileProblem('empty', 'That file is empty.')
  const c = await sniff(file)
  if (!c) throw new FileProblem('unknown', 'That is not an audio file SYNTH-01 knows. It reads WAV, AIFF, FLAC, MP3 and Ogg.')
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
/** What a file holds, without decoding it. */
export async function look(file: Blob): Promise<Look> {
  const container = await kind(file), p = await plain(file, container)
  if (p) return { container, codec: p.codec, rate: p.rate, channels: p.channels, seconds: p.frames / p.rate, direct: true }
  return withTrack(file, container, async (t) => {
    const codec = (await t.getCodec()) ?? String((await t.getInternalCodecId()) ?? 'unknown'), rate = await t.getSampleRate(), channels = await t.getNumberOfChannels(), seconds = await t.computeDuration()
    if (!(rate > 0) || !(channels > 0) || !(seconds > 0)) throw new FileProblem('empty', `This ${nameOf(container)} file has no sound in it.`)
    return { container, codec, rate, channels, seconds, direct: await t.canDecode() }
  })
}
/** The sound between two moments, in seconds. */
export async function stretch(file: Blob, from: number, to: number, progress?: (f: number) => void): Promise<Stretch> {
  const container = await kind(file), p = await plain(file, container)
  if (p) {
    const data = fold(await readPlain(file, p, from * p.rate, to * p.rate))
    if (!data[0].length) throw nothing()
    return { data, rate: p.rate, missing: 0 }
  }
  return withTrack(file, container, async (t) => {
    const rate = await t.getSampleRate(), count = await t.getNumberOfChannels(), end = Math.min(to, await t.computeDuration()), start = Math.max(0, Math.min(from, end)), n = Math.round((end - start) * rate)
    if (n < 1) throw nothing()
    if (!(await t.canDecode())) throw new FileProblem('browser', `This browser cannot read ${nameOf(container)} files of this kind.`)
    const data = Array.from({ length: count }, () => new Float32Array(n))
    let last = 0
    try {
      for await (const s of new AudioSampleSink(t).samples(start, end)) {
        try {
          const at = Math.round((s.timestamp - start) * rate), skip = Math.max(0, -at), take = Math.min(s.numberOfFrames, n - at) - skip
          if (take <= 0) continue
          for (let c = 0; c < Math.min(count, s.numberOfChannels); c++) s.copyTo(data[c].subarray(at + skip, at + skip + take), { planeIndex: c, format: 'f32-planar', frameOffset: skip, frameCount: take })
          last = Math.max(last, at + skip + take)
          progress?.(last / n)
        } finally { s.close() }
      }
    } catch (e) { if (!last) throw e }
    if (!last) throw new FileProblem('damaged', `This ${nameOf(container)} file is damaged and cannot be read.`)
    // Codecs work in frames, so the last one may end a little early without anything being lost.
    const missing = (n - last) / rate, cut = missing > 0.1
    return { data: fold(cut ? data.map((d) => d.slice(0, last)) : data), rate, missing: cut ? missing : 0 }
  })
}
