import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { encodeWav, rounder } from '../../src/audio/wav.ts'
import { look, stretch } from '../../src/files/read.ts'
import { type Goal, KINDS, write } from '../../src/files/write.ts'

const dir = mkdtempSync(join(tmpdir(), 'synth-export-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
/** FFmpeg reads the files by its own rules. A machine without it runs everything else. */
const has = (() => { try { execFileSync('ffprobe', ['-version']); return true } catch { return false } })()
const N = 100003
/** A tone from the very first sample, another one on the right. */
const tone = (rate: number, hz: number, level = 0.5, n = N) => Float32Array.from({ length: n }, (_, i) => level * Math.cos((2 * Math.PI * hz * i) / rate))
/** Level and phase of a tone in a stretch of whole periods, so nothing else leaks in. */
function part(x: Float32Array, hz: number, rate: number, from: number, n = rate / 10) {
  let re = 0, im = 0
  for (let i = 0; i < n; i++) { const w = (2 * Math.PI * hz * (from + i)) / rate; re += x[from + i] * Math.cos(w); im -= x[from + i] * Math.sin(w) }
  return { level: (2 * Math.hypot(re, im)) / n, late: (-Math.atan2(im, re) / (2 * Math.PI * hz)) * rate }
}
const probe = (f: string) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', f], { encoding: 'utf8' })) as { streams: Record<string, string | number>[]; format: { format_name: string; tags?: Record<string, string> } }
const decode = (f: string) => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) }

const all: [string, Goal, number[], Record<string, unknown>, number, number][] = [
  ...([16, 24, 32] as const).map((bits): (typeof all)[number] => [`WAV ${bits}`, { format: 'wav', bits }, [44100, 48000, 88200, 96000], { codec_name: bits === 32 ? 'pcm_f32le' : `pcm_s${bits}le`, bits_per_sample: bits }, 1e-3, 1e-3]),
  ...([16, 24] as const).map((bits): (typeof all)[number] => [`AIFF ${bits}`, { format: 'aiff', bits }, [44100, 48000, 88200, 96000], { codec_name: `pcm_s${bits}be`, bits_per_sample: bits }, 1e-3, 1e-3]),
  ...([16, 24] as const).map((bits): (typeof all)[number] => [`FLAC ${bits}`, { format: 'flac', bits }, [44100, 48000, 88200, 96000], { codec_name: 'flac', bits_per_raw_sample: `${bits}` }, 1e-3, 1e-3]),
  // LAME turns the sound down a little at low rates, which the dialog says. The start is kept to a tenth of a frame.
  ...([128, 192, 256, 320] as const).map((kbps): (typeof all)[number] => [`MP3 ${kbps}`, { format: 'mp3', kbps }, [44100, 48000], { codec_name: 'mp3', bit_rate: `${kbps * 1000}` }, { 128: 0.06, 192: 0.04, 256: 0.02, 320: 0.01 }[kbps], 0.1]),
]
describe('what is written is what was asked for', () => {
  for (const [name, goal, rates, facts, off, late] of all) for (const rate of rates) for (const ch of rate === 44100 || rate === 96000 ? [1, 2] : [2]) {
    it(`${name}, ${rate} Hz, ${ch === 1 ? 'mono' : 'stereo'}`, async () => {
      const hz = [1000, 700], bytes = await write(hz.slice(0, ch).map((f) => tone(rate, f)), rate, { ...goal, title: 'Où est-ce ♪' }), kind = KINDS[goal.format]
      const check = (data: Float32Array[]) => {
        expect(data.map((d) => d.length)).toEqual(Array(ch).fill(N))
        data.forEach((d, c) => {
          const p = part(d, hz[c], rate, rate / 2)
          expect(Math.abs(p.level / 0.5 - 1), 'level').toBeLessThan(off)
          expect(Math.abs(p.late), 'frames late').toBeLessThan(late)
        })
      }
      // The way in: the app's own reader. Node has no decoder for MP3 and FLAC; e2e/export.spec.ts reads those back in a browser.
      const l = await look(new Blob([bytes]))
      expect(l).toMatchObject({ container: kind.container, rate, channels: ch })
      // The length of an MP3 is counted in blocks here; how much of the last one is sound is known once it is read.
      expect(Math.round(l.seconds * rate) - N).toBeGreaterThanOrEqual(0)
      expect(Math.round(l.seconds * rate) - N).toBeLessThan(goal.format === 'mp3' ? 1152 : 1)
      if (l.direct) check((await stretch(new Blob([bytes]), 0, l.seconds)).data)
      if (!has) return
      const f = join(dir, `x.${kind.ending}`)
      writeFileSync(f, bytes)
      const p = probe(f)
      expect(p.streams).toHaveLength(1)
      expect(p.streams[0]).toMatchObject({ ...facts, sample_rate: `${rate}`, channels: ch })
      expect(p.format.format_name).toBe(kind.container)
      expect(Object.fromEntries(Object.entries(p.format.tags ?? {}).filter(([k]) => k.toLowerCase() !== 'encoder').map(([k, v]) => [k.toLowerCase(), v]))).toEqual({ title: 'Où est-ce ♪' })
      const raw = decode(f)
      check(Array.from({ length: ch }, (_, c) => Float32Array.from({ length: raw.length / ch }, (_, i) => raw[i * ch + c])))
    })
  }
})
describe('rounding', () => {
  it('without dither a sample is the nearest number, and silence and quiet tones hold no noise', () => {
    const r = rounder(16, false)
    expect([0, 0.4 / 32767, 0.6 / 32767, 1, 2, -2].map(r)).toEqual([0, 0, 1, 32767, 32767, -32768])
    const quiet = tone(48000, 1000, 0.3 / 32767, 4800), read = (b: Uint8Array) => new Int16Array(b.buffer, 44, 4800)
    expect(read(encodeWav([quiet], 48000, 16, { dither: false })).every((x) => x === 0)).toBe(true)
    // With dither a tone below the last bit is still in there.
    expect(part(Float32Array.from(read(encodeWav([quiet], 48000, 16))), 1000, 48000, 0, 4800).level).toBeCloseTo(0.3, 1)
  })
  it('says how far it is, so that a long file is not taken for one that hangs', async () => {
    for (const goal of [{ format: 'wav', bits: 16 }, { format: 'aiff', bits: 24 }, { format: 'flac', bits: 16 }] as const) {
      const seen: number[] = []
      await write([new Float32Array(1200000)], 48000, goal, (f) => seen.push(f))
      expect(seen.length).toBeGreaterThan(1)
      expect(seen).toEqual([...seen].sort((a, b) => a - b))
    }
  })
})
