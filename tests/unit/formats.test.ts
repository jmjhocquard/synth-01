import { describe, expect, it } from 'vitest'
import { encodeWav } from '../../src/audio/wav.ts'
import { extended, readAiff, readCaf, readPlain, readWav } from '../../src/files/pcm.ts'
import { FileProblem } from '../../src/files/problem.ts'
import { look, scan, stretch } from '../../src/files/read.ts'
import { Peaks, fold, shapeOf } from '../../src/files/shape.ts'
import { DESKTOP, PHONE, longest } from '../../src/files/limits.ts'
import { COMPUTER, PHONE as SMALL, roomFor } from '../../src/sampling/zone.ts'
import { containerOf, sniff, tagSize } from '../../src/files/sniff.ts'
import { RATES, encodeAiff, write } from '../../src/files/write.ts'

const wave = (n: number, by = 7) => Float32Array.from({ length: n }, (_, i) => 0.5 * Math.sin(i / by))
const bytes = (...x: (string | number[] | ArrayBuffer)[]) => new Blob(x.map((v) => (Array.isArray(v) ? new Uint8Array(v) : v)))
const text = (s: string) => new TextEncoder().encode(s)
const why = async (p: Promise<unknown>) => p.then(() => 'nothing', (e: unknown) => (e instanceof FileProblem ? e.why : `${e}`))
/** A CAF file with one stretch of plain samples. */
function caf(kind: string, flags: number, bits: number, channels: number, data: number[], size = data.length + 4) {
  const v = new DataView(new ArrayBuffer(68)), tag = (at: number, s: string) => { for (let i = 0; i < 4; i++) v.setUint8(at + i, s.charCodeAt(i)) }
  tag(0, 'caff'); v.setUint16(4, 1); tag(8, 'desc'); v.setBigInt64(12, 32n); v.setFloat64(20, 44100); tag(28, kind); v.setUint32(32, flags)
  v.setUint32(36, (bits / 8) * channels); v.setUint32(40, 1); v.setUint32(44, channels); v.setUint32(48, bits); tag(52, 'data'); v.setBigInt64(56, BigInt(size))
  return bytes(v.buffer, data)
}

describe('what a file is', () => {
  it.each([
    ['wav', 'RIFF\0\0\0\0WAVE'], ['aiff', 'FORM\0\0\0\0AIFF'], ['aiff', 'FORM\0\0\0\0AIFC'], ['caf', 'caff\0\x01\0\0'], ['flac', 'fLaC\0\0\0\0'], ['ogg', 'OggS\0\x02'], ['mp4', '\0\0\0 ftypM4A '],
  ] as const)('%s is known by its first bytes', (kind, s) => expect(containerOf(text(s))).toBe(kind))
  it('MP3 and AAC frames are told apart, and nothing else passes for one', () => {
    expect(containerOf(new Uint8Array([0xff, 0xfb, 0x90, 0x64]))).toBe('mp3')
    expect(containerOf(new Uint8Array([0xff, 0xf1, 0x50, 0x80]))).toBe('aac')
    for (const b of [[0xff, 0xff, 0xff, 0xff], [0xff, 0xe8, 0x90, 0x64], [0xff, 0xfb, 0xf0, 0x64], [0, 0, 0, 0], [0xff]]) expect(containerOf(new Uint8Array(b))).toBeNull()
    expect(containerOf(text('RIFF\0\0\0\0AVI '))).toBeNull()
  })
  it('a tag in front is passed over, and the ending of the name does not matter', async () => {
    const tag = [0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 1, 2, ...Array<number>(130).fill(0)]
    expect(tagSize(new Uint8Array(tag))).toBe(140)
    expect(await sniff(bytes(tag, 'fLaC'))).toBe('flac')
    expect(await sniff(bytes(tag, [0xff, 0xfb, 0x90, 0x64]))).toBe('mp3')
    expect(await sniff(new File(['fLaC'], 'song.mp3'))).toBe('flac')
  })
})
describe('AIFF and CAF', () => {
  it.each([[16, 1], [16, 2], [24, 1], [24, 2]] as const)('what is written as AIFF, %i bits and %i channels, is read back', async (bits, ch) => {
    const x = Array.from({ length: ch }, (_, c) => wave(1001, 7 + c)), f = new Blob([encodeAiff(x, 48000, bits)]), p = await readAiff(f)
    expect([p.rate, p.channels, p.frames, f.size % 2]).toEqual([48000, ch, 1001, 0])
    const back = await readPlain(f, p, 0, 5000)
    back.forEach((d, c) => { expect(d.length).toBe(1001); d.forEach((y, i) => { expect(Math.abs(y - x[c][i])).toBeLessThan(2.1 / 2 ** (bits - 1)) }) })
    const part = await readPlain(f, p, 100, 110)
    expect(part.map((d) => [...d])).toEqual(back.map((d) => [...d.slice(100, 110)]))
  })
  it('its odd way of writing the sample rate is exact', async () => {
    for (const rate of [8000, 22050, 44100, 48000, 88200, 96000]) {
      const b = encodeAiff([wave(4)], rate, 16)
      expect(extended(new DataView(b.buffer), 28)).toBe(rate)
    }
  })
  it('a file that was cut off gives what is there, and says so when nothing is', async () => {
    const whole = encodeAiff([wave(1000)], 44100, 16)
    expect((await readAiff(new Blob([whole.subarray(0, 54 + 401)]))).frames).toBe(200)
    expect(await why(readAiff(new Blob([whole.subarray(0, 54)])))).toBe('empty')
    expect(await why(readAiff(new Blob([whole.subarray(0, 30)])))).toBe('damaged')
    expect(await why(stretch(new Blob([whole]), 5, 6))).toBe('empty')
  })
  it('CAF is read in every plain form, also when its length was never filled in', async () => {
    const f32 = new Uint8Array(new Float32Array([0.5, -0.25]).buffer)
    const read = async (f: Blob) => { const p = await readCaf(f); return (await readPlain(f, p, 0, 99)).map((d) => [...d]) }
    expect(await read(caf('lpcm', 3, 32, 1, [...f32]))).toEqual([[0.5, -0.25]])
    expect(await read(caf('lpcm', 0, 16, 2, [0x40, 0, 0xc0, 0]))).toEqual([[0.5], [-0.5]])
    expect(await read(caf('lpcm', 2, 24, 1, [0, 0, 0x40, 0, 0, 0xc0], -1))).toEqual([[0.5, -0.5]])
    expect(await why(readCaf(caf('alac', 0, 0, 1, [1, 2])))).toBe('browser')
    expect(await why(readCaf(caf('lpcm', 0, 16, 0, [1, 2])))).toBe('damaged')
  })
  it('samples that are no numbers become silence', async () => {
    const f = caf('lpcm', 3, 32, 1, [...new Uint8Array(new Float32Array([Number.NaN, Number.POSITIVE_INFINITY, 1]).buffer)])
    expect([...(await readPlain(f, await readCaf(f), 0, 3))[0]]).toEqual([0, 0, 1])
  })
})
describe('WAV files that are not what they say', () => {
  /** A header of 44 bytes that says whatever it is told to, and the sound after it. */
  const wav = (o: { kind?: number; ch?: number; rate?: number; bits?: number; riff?: number; size?: number; block?: number }, data: ArrayBuffer | number[]) => {
    const { kind = 1, ch = 1, rate = 44100, bits = 16 } = o, n = Array.isArray(data) ? data.length : data.byteLength, v = new DataView(new ArrayBuffer(44)), tag = (at: number, s: string) => { for (let i = 0; i < 4; i++) v.setUint8(at + i, s.charCodeAt(i)) }
    tag(0, 'RIFF'); v.setUint32(4, o.riff ?? 36 + n, true); tag(8, 'WAVE'); tag(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, kind, true); v.setUint16(22, ch, true); v.setUint32(24, rate, true)
    v.setUint32(28, 0, true); v.setUint16(32, o.block ?? (ch * bits) / 8, true); v.setUint16(34, bits, true); tag(36, 'data'); v.setUint32(40, o.size ?? n, true)
    return bytes(v.buffer, data)
  }
  const s16 = (n: number) => Int16Array.from({ length: n }, (_, i) => Math.round(9000 * Math.sin(i / 9))).buffer
  it('one that was cut off gives what is there, and says how much is gone', async () => {
    const f = wav({ size: 44100 * 2 * 3 }, s16(44100)), l = await look(f)
    expect([l.seconds, l.cut]).toEqual([1, 2])
    expect((await look(wav({}, s16(44100)))).cut).toBeNull()
    expect((await look(new Blob([encodeAiff([wave(1000)], 1000, 16).subarray(0, 54 + 1000)]))).cut).toBe(0.5)
  })
  it.each([['sizes of nothing', 0, 0], ['the largest sizes there are', 0xffffffff, 0xffffffff], ['a size of 4 GB for the sound alone', 36, 0xfffffff0]])('%s do not lose the sound', async (_, riff, size) => {
    const l = await look(wav({ riff, size }, s16(4410)))
    expect(l.seconds).toBe(0.1)
    // Only the last one claims to be longer than it is; the others were never finished.
    expect(l.cut === null).toBe(size !== 0xfffffff0)
  })
  it.each([['no channel', { ch: 0 }], ['no rate', { rate: 0 }], ['a rate of 4 GHz', { rate: 4e9 }], ['100 channels', { ch: 100 }], ['no bits', { bits: 0, block: 0 }], ['99 bits', { bits: 99 }], ['a float of 16 bits', { kind: 3 }]])('%s is damage, not a sound', async (_, o) => expect(await why(look(wav(o, s16(4410))))).toBe('damaged'))
  it('nothing after the header is no sound, and neither is a list of names after an empty one', async () => {
    expect(await why(look(wav({}, [])))).toBe('empty')
    expect(await why(look(wav({ riff: 60, size: 0 }, [...text('LIST'), 12, 0, 0, 0, ...text('INFOISFTabcd')])))).toBe('empty')
  })
  it('eight channels at 192 kHz come down to two, and every plain width is read right', async () => {
    const eight = Float32Array.from({ length: 8 * 19200 }, () => 0.25), s = await stretch(wav({ kind: 3, ch: 8, rate: 192000, bits: 32 }, eight.buffer), 0, 9)
    expect([s.data.length, s.rate, s.data[0].length, s.data[0][19000], s.data[1][5]]).toEqual([2, 192000, 19200, 0.25, 0.25])
    const one = async (o: object, d: number[] | ArrayBuffer) => { const f = wav(o, d), p = (await readWav(f))!; return [...(await readPlain(f, p, 0, 9))[0]] }
    expect(await one({ bits: 8 }, [0, 128, 192])).toEqual([-1, 0, 0.5])
    expect(await one({ bits: 24 }, [0, 0, 0x40, 0, 0, 0xc0])).toEqual([0.5, -0.5])
    expect(await one({ bits: 24, block: 4 }, [0, 0, 0, 0x40, 0, 0, 0, 0xc0])).toEqual([0.5, -0.5])
    expect(await one({ kind: 3, bits: 64 }, new Float64Array([0.5, Number.NaN, -0.5]).buffer)).toEqual([0.5, 0, -0.5])
    expect(await readWav(wav({ kind: 7, bits: 8 }, [1, 2]))).toBeNull()
  })
  it('a rate with a fraction, as old computers had it, can be stored', async () => {
    const b = encodeAiff([wave(500)], 22254, 16)
    new DataView(b.buffer).setUint32(30 + 4, 0x45d1745d)
    expect((await stretch(new Blob([b]), 0, 1)).rate).toBe(22254)
  })
})
describe('the picture of a long file', () => {
  it('drawn piece by piece it is the same as drawn at once, wherever the pieces end', () => {
    const x = [wave(10000), wave(10000, 31)], p = new Peaks(10000, 256), out = new Int8Array(512)
    let told = 0
    for (let at = 0; at < 10000; at += 777) {
      p.add(x.map((d) => d.subarray(at, at + 777)), at)
      const got = p.take(at + 777 >= 10000)
      if (got) { expect(got.from).toBe(told); told += got.peaks.length / 2; out.set(got.peaks, got.from * 2) }
    }
    expect(told).toBe(256)
    // Where one stretch ends inside a sample the two may differ by that sample.
    const all = shapeOf(x)
    out.forEach((v, i) => { expect(Math.abs(v - all[i])).toBeLessThan(4) })
  })
  it('of a file comes in order and ends with its length', async () => {
    const got: number[] = []
    let bins = 0
    expect(await scan(new Blob([encodeWav([wave(44100 * 3)], 44100, 16)]), 1000, (from, peaks, of) => { got.push(from); bins += peaks.length / 2; expect(of).toBe(1000) })).toBe(3)
    expect([bins, got[0]]).toEqual([1000, 0])
  })
})
describe('how much is taken in at once', () => {
  it('depends on the rate and the channels as they are stored, not on the time alone', () => {
    expect([longest({ rate: 48000, channels: 2 }, DESKTOP), longest({ rate: 192000, channels: 8 }, DESKTOP), longest({ rate: 192000, channels: 1 }, DESKTOP), longest({ rate: 48000, channels: 2 }, PHONE)]).toEqual([300, 150, 150, 120])
  })
  it('nothing is taken in that the instruments of the device then refuse to play', () => {
    for (const [here, most] of [[COMPUTER, DESKTOP], [SMALL, DESKTOP], [SMALL, PHONE]] as const) for (const rate of [44100, 48000, 96000, 192000]) for (const channels of [1, 2]) expect(longest({ rate, channels }, most, here) * rate).toBeLessThanOrEqual(roomFor(0, here))
    // A tablet: as much room as a phone, and a larger screen.
    expect([longest({ rate: 48000, channels: 1 }, DESKTOP, SMALL), longest({ rate: 96000, channels: 1 }, PHONE, SMALL)]).toEqual([180, 90])
  })
  it('a file of nothing but empty parts is given up at once', async () => {
    const parts = new Uint8Array(2e6), riff = (head: string) => { const b = parts.slice(); b.set(new TextEncoder().encode(head)); return new Blob([b]) }, from = performance.now()
    expect([await why(look(riff('RIFF----WAVE'))), await why(look(riff('FORM----AIFF')))]).toEqual(['damaged', 'damaged'])
    expect(performance.now() - from).toBeLessThan(5000)
  })
})
describe('reading and writing', () => {
  it('a WAV file is looked into and read in part', async () => {
    const l = wave(44100), f = new Blob([encodeWav([l, wave(44100, 9)], 44100, 32)])
    expect(await look(f)).toMatchObject({ container: 'wav', rate: 44100, channels: 2, seconds: 1, direct: true })
    const s = await stretch(f, 0.25, 0.5)
    expect([s.data.length, s.data[0].length, s.missing]).toEqual([2, 11025, 0])
    expect([...s.data[0]]).toEqual([...l.slice(11025, 22050)])
  })
  it('what is no sound is refused with its reason', async () => {
    expect(await why(look(new Blob([])))).toBe('empty')
    expect(await why(look(new Blob(['hello'])))).toBe('unknown')
    expect(await why(look(new Blob(['RIFF\0\0\0\0WAVE'])))).toMatch(/empty|damaged/)
  })
  it('a rate that a format cannot hold is refused, not changed', async () => {
    expect(await why(write([wave(100)], 96000, { format: 'mp3', kbps: 192 }))).toBe('refused')
    expect(await why(write([wave(100)], 12345, { format: 'flac', bits: 16 }))).toBe('refused')
    expect(await why(write([new Float32Array(0)], 44100, { format: 'wav', bits: 16 }))).toBe('empty')
    expect(RATES.flac).toContain(96000)
  })
  it('more than two channels come down to two without changing the level of a voice in front', () => {
    const one = Float32Array.of(1), no = Float32Array.of(0)
    expect(fold([one]).length).toBe(1)
    expect(fold([one, no, no, no, no, no]).map((d) => d[0])).toEqual([1, 0])
    expect(fold([no, no, one, no, no, no]).map((d) => d[0])).toEqual([Math.fround(Math.SQRT1_2), Math.fround(Math.SQRT1_2)])
    expect(fold([one, one, one]).map((d) => d[0])).toEqual([1, 1])
  })
})
