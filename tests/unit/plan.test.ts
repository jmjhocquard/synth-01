import { describe, expect, it } from 'vitest'
import { whySilent } from '../../src/audio/audible.ts'
import { OUT, bytesFor, cleanOut, goalOf, lengthText, meets, noteOf, notesOf, planOf, ringsOn, settled, sizeText } from '../../src/audio/plan.ts'
import { USER_SAMPLE } from '../../src/dsp/samples.ts'
import { RATES, holds } from '../../src/files/formats.ts'
import { type Project, newPart, newProject } from '../../src/project/schema.ts'
import { wholeZone } from '../../src/sampling/zone.ts'

const note = (id: number, start: number) => ({ id, start, length: 1, pitch: 60, velocity: 0.8, accent: false, probability: 1 })
const two = (a = 16, b = 12): Project => {
  const p = newProject('Two')
  p.parts = [a, b].map((length, i) => ({ ...newPart(i), patterns: [{ length, lanes: [], notes: [note(1, 0)] }, { length: 16, lanes: [], notes: [] }] }))
  p.scenes = [{ steps: 32, patterns: [0, -1] }, { steps: 24, patterns: [1, 0] }]
  return p
}
describe('settings', () => {
  it('what another version wrote is taken over only where it fits', () => {
    expect(cleanOut(undefined)).toEqual(OUT)
    expect(cleanOut({ format: 'opus', bits: 20, kbps: 320, rate: 22050, held: Number.NaN, force: 3, loops: 5, peak: null, chord: 'toString', extra: 1 })).toEqual({ ...OUT, kbps: 320 })
    expect(cleanOut({ ...OUT, format: 'mp3', peak: -1, held: 0.5 })).toEqual({ ...OUT, format: 'mp3', peak: -1, held: 0.5 })
  })
  it('a format never gets a rate or a width it cannot hold, and never becomes another one', () => {
    for (const format of ['wav', 'aiff', 'flac', 'mp3'] as const) for (const rate of [44100, 48000, 88200, 96000]) for (const bits of [16, 24, 32] as const) {
      const o = settled({ ...OUT, format, rate, bits }), g = goalOf(o)
      expect(RATES[format]).toContain(o.rate)
      expect(g.format).toBe(format)
      if ('bits' in g) expect(g.bits).toBe(o.bits)
    }
    expect([settled({ ...OUT, format: 'mp3', rate: 88200 }).rate, settled({ ...OUT, format: 'mp3', rate: 96000 }).rate]).toEqual([44100, 48000])
    // The library holds every rate, whatever format was chosen for files.
    expect(settled({ ...OUT, to: 'library', format: 'mp3', rate: 96000 }).rate).toBe(96000)
  })
  it('a live recording at an odd rate fits into WAV and AIFF, and is refused by the others', () => expect((['wav', 'aiff', 'flac', 'mp3'] as const).map((f) => holds(f, 16000))).toEqual([true, true, false, false]))
})
describe('what is exported', () => {
  it('bars are counted from one, across scenes, and end with the song', () => {
    const p = two(), at = (from: number, to: number) => { const x = planOf(p, { of: 'bars', from, to }, 1); return [x.start, x.steps, x.score.scenes.map((s) => s.steps), x.asked.scenes.map((s) => s.steps), x.suffix] }
    expect(at(1, 1)).toEqual([0, 16, [16], [16], '-bars-1-1'])
    expect(at(2, 3)).toEqual([16, 32, [32, 16], [16, 16], '-bars-2-3'])
    expect(at(4, 4)).toEqual([48, 8, [32, 24], [8], '-bars-4-4'])
    expect(planOf(p, { of: 'scene', scene: 1 }, 1)).toMatchObject({ start: 32, steps: 24, suffix: '-scene-2', score: { mode: 'song' } })
    expect(planOf({ ...p, meter: '3/4' }, { of: 'bars', from: 2, to: 2 }, 1)).toMatchObject({ start: 12, steps: 12 })
  })
  it('only the stretch is looked at when silence is foretold', () => {
    const p = two()
    expect(whySilent(planOf(p, { of: 'scene', scene: 0 }, 1).asked, 1)[0]).toContain('no notes')
    expect(whySilent(planOf(p, { of: 'scene', scene: 1 }, 1).asked, 1)).toEqual([])
  })
  it('the open patterns are played as often as asked, also when the project is set to its song', () => expect(planOf({ ...two(), mode: 'song' }, { of: 'pattern' }, 3)).toMatchObject({ steps: 48, loops: 3, suffix: '-patterns', score: { mode: 'pattern' } }))
  it('patterns of unlike lengths meet after some repeats, or never within reach', () => {
    expect(meets(two(), [0, 1], 1)).toEqual({ fits: false, lengths: [12, 16], after: 3 })
    expect(meets(two(), [0, 1], 6).fits).toBe(true)
    expect(meets(two(), [0], 1).fits).toBe(true)
    expect(meets(two(16, 13), [0, 1], 2).after).toBeNull()
  })
  it('a chord stops where the keys do, and its file is named after it', () => {
    expect(notesOf(120, 'major7')).toEqual([120, 124, 127])
    expect(noteOf(two(), 1, 61, { chord: 'minor7', held: 1, force: 0.5 }).suffix).toBe('-cs4-minor-seventh')
  })
  it('a recording that plays to its end counts in the size, about as long as it rings on', () => {
    const p = two()
    Object.assign(p.parts[0], { params: { ...p.parts[0].params, 'sampler.sample': USER_SAMPLE }, sampling: { pick: 'turn', zones: [wholeZone({ key: 'a'.repeat(64), name: 'Rain', frames: 48000 * 60 }, { whole: true })] } })
    const x = planOf(p, { of: 'pattern' }, 1)
    expect(ringsOn(x, [0, 1])).toBeCloseTo(60 - x.seconds, 3)
    expect([ringsOn(x, [1]), ringsOn(planOf(two(), { of: 'pattern' }, 1), [0, 1])]).toEqual([2, 2])
  })
  it('sizes and lengths are told beforehand', () => {
    expect(bytesFor({ ...OUT, bits: 16 }, 10)).toBe(1920000)
    expect(bytesFor({ ...OUT, format: 'mp3', kbps: 128, channels: 1 }, 10)).toBe(160000)
    expect([sizeText(1920000), sizeText(23e6), sizeText(2.5e9), sizeText(400)]).toEqual(['1.9 MB', '23 MB', '2.5 GB', '1 kB'])
    expect([lengthText(4.25), lengthText(60), lengthText(112.4)]).toEqual(['4.3 s', '1 min', '1 min 52 s'])
  })
})
