import { describe, expect, it } from 'vitest'
import { type Note, type Pattern, space, strikeGap } from '../../src/dsp/score.ts'
import { inScale, voicing } from '../../src/music/theory.ts'
import { clip, doubled, euclid, inverted, lastPlace, loosened, placed, reversed, rhythm, shifted, tied, transposed, varied, onGrid, cellOf } from '../../src/music/phrase.ts'
import { parseProject } from '../../src/project/schema.ts'
import { four } from '../four.ts'

const n = (id: number, start: number, length = 0.9, pitch = 60, more: Partial<Note> = {}): Note => ({ id, start, length, pitch, velocity: 0.8, accent: false, probability: 1, ...more })
const all = (x: readonly Note[]) => new Set(x.map((y) => y.id))
const starts = (x: readonly Note[]) => x.map((y) => y.start)

describe('phrases', () => {
  it('moves by semitone, octave and scale step, and only the chosen notes', () => {
    const x = [n(1, 0, 1, 60), n(2, 1, 1, 64)]
    expect(transposed(x, all(x), 1, 'semitone', 0, 'major')!.map((y) => y.pitch)).toEqual([61, 65])
    expect(transposed(x, all(x), -1, 'octave', 0, 'major')!.map((y) => y.pitch)).toEqual([48, 52])
    // C E in C major becomes D F: the shape of the chord follows the scale.
    expect(transposed(x, all(x), 1, 'scale', 0, 'major')!.map((y) => y.pitch)).toEqual([62, 65])
    expect(transposed(x, new Set([2]), 1, 'semitone', 0, 'major')!.map((y) => y.pitch)).toEqual([60, 65])
  })
  it('refuses to squash a chord against the end of the range', () => {
    const x = [n(1, 0, 1, 127), n(2, 0, 1, 120)]
    expect(transposed(x, all(x), 1, 'semitone', 0, 'major')).toBeNull()
    expect(transposed([n(1, 0, 1, 5)], new Set([1]), -1, 'octave', 0, 'major')).toBeNull()
  })
  it('turns a whole pattern like a wheel, also in thirds of a step, and comes back exactly', () => {
    const x = [n(1, 0), n(2, 4), n(3, 15.5)]
    expect(starts(shifted(x, all(x), 1, 16))).toEqual([1, 5, 0.5])
    expect(starts(shifted(x, all(x), -1, 16))).toEqual([15, 3, 14.5])
    let y = [...x]
    for (let i = 0; i < 24; i++) y = shifted(y, all(y), 2 / 3, 16)
    starts(y).forEach((v, i) => { expect(v).toBeCloseTo(starts(x)[i], 4) })
  })
  it('stops a selection at the edges as a group', () => {
    const x = [n(1, 1), n(2, 3), n(3, 8)], two = new Set([1, 2])
    expect(starts(shifted(x, two, -4, 16))).toEqual([0, 2, 8])
    expect(starts(shifted(x, two, 40, 16)).slice(0, 2).map((v) => Math.round(v * 100) / 100)).toEqual([13, 15])
    // One more press on Later must not push it off the grid, not in thirds of a step either.
    expect(starts(shifted([n(1, 15), n(2, 3)], new Set([1]), 1, 16))[0]).toBe(15)
    expect(starts(shifted([n(1, 46 / 3), n(2, 3)], new Set([1]), 2 / 3, 16))[0]).toBeCloseTo(46 / 3, 6)
  })
  it('leaves notes that a shorter pattern hides where they are', () => {
    const x = [n(1, 2), n(2, 20)]
    expect(starts(shifted(x, all(x), 1, 16))).toEqual([3, 20])
    expect(starts(reversed(x, all(x), 16))[1]).toBe(20)
  })
  it('reverses on the grid, and twice gives the original', () => {
    const x = [n(1, 0), n(2, 1), n(3, 3)], once = reversed(x, all(x), 16)
    expect(starts(once)).toEqual([3, 2, 0])
    expect(starts(reversed(once, all(x), 16))).toEqual(starts(x))
  })
  it('reverses triplets in time', () => {
    const t = 2 / 3, x = [n(1, 0, t * 0.95), n(2, t, t * 0.95), n(3, 2 * t, t * 0.95)]
    starts(reversed(x, all(x), 16)).forEach((v, i) => { expect(v).toBeCloseTo([2 * t, t, 0][i], 5) })
  })
  it('knows the grid space of notes as they are drawn, tied and stretched', () => {
    for (const grid of [0.5, 2 / 3, 1, 4 / 3, 1.5, 2, 3, 4]) for (const drawn of [grid * 0.95, grid, grid + 0.08]) expect(space(drawn), `${drawn}`).toBeCloseTo(grid, 6)
    expect(strikeGap({ length: (4 / 3) * 0.95, repeat: 2 })).toBeCloseTo(2 / 3, 6)
  })
  it('never writes a note that a project file may not hold', () => {
    const p = four(), lens = [1, 2, 3, 4, 6, 8, 12, 16, 48, 64]
    for (const len of lens) for (const at of [len - 0.05, len - 0.01, Math.max(0, len - 1)]) {
      const x = [n(1, 0), n(2, at)]
      for (const notes of [tied(x, all(x), len), reversed(x, all(x), len), shifted(x, all(x), -0.25, len), shifted(x, new Set([2]), 1, len)]) {
        p.parts[0].patterns[0] = { length: len, notes, lanes: [] }
        expect(() => parseProject(JSON.parse(JSON.stringify(p))), `${len} ${at}`).not.toThrow()
      }
    }
  })
  it('opens projects in which rounding had left a note a hair too short', () => {
    const p = four()
    p.parts[2].patterns[0].notes = [n(1, 7.95, 8 - 7.95), n(2, 1)]
    expect(p.parts[2].patterns[0].notes[0].length).toBeLessThan(0.05)
    expect(parseProject(JSON.parse(JSON.stringify(p))).parts[2].patterns[0].notes.map((x) => x.length)).toEqual([0.05, 0.9])
  })
  it('ties notes a little past the next start, chords together and the last to the end', () => {
    const x = [n(1, 0, 0.5, 60), n(2, 0, 0.5, 64), n(3, 4, 0.5, 67)], t = tied(x, all(x), 16)
    expect(t[0].length).toBeCloseTo(4.08)
    expect(t[1].length).toBe(t[0].length)
    expect(t[2].length).toBe(12)
    expect(tied(x, new Set([1]), 16)[2].length).toBe(0.5)
  })
  it('doubles notes and automation with fresh ids, and refuses what does not fit', () => {
    const p: Pattern = { length: 16, notes: [n(1, 0), n(7, 15), n(9, 30)], lanes: [{ param: 'filter.cutoff', smooth: true, values: [0.2, null, 0.4] }] }, d = doubled(p, 512)!
    expect(d.length).toBe(32)
    expect(starts(d.notes)).toEqual([0, 15, 16, 31])
    expect(new Set(d.notes.map((x) => x.id)).size).toBe(4)
    expect(d.lanes[0].values.slice(16, 19)).toEqual([0.2, null, 0.4])
    expect(d.lanes[0].values).toHaveLength(64)
    expect(doubled({ ...p, length: 48 }, 512)).toBeNull()
    expect(doubled(p, 3)).toBeNull()
  })
  it('copies from the beginning of a step, keeps the feel, and drops what does not fit', () => {
    const c = clip([n(1, 5.1, 0.9, 60, { repeat: 3 }), n(2, 8, 1.5, 62)])!
    expect(c.span).toBe(5)
    expect(starts(placed(c, 0, 16) as Note[])).toEqual([expect.closeTo(0.1), 3])
    expect(placed(c, 0, 16)[0]).toMatchObject({ repeat: 3 })
    expect(placed(c, 14, 16)).toHaveLength(1)
    expect(clip([])).toBeNull()
  })
  it('projects keep repeats, open without them, and refuse impossible ones', () => {
    const p = four()
    p.parts[0].patterns[0].notes = [n(1, 0, 1, 60, { repeat: 4 }), n(2, 4)]
    const back = parseProject(JSON.parse(JSON.stringify(p)))
    expect(back.parts[0].patterns[0].notes).toEqual(p.parts[0].patterns[0].notes)
    expect(back.parts[0].patterns[0].notes[1]).not.toHaveProperty('repeat')
    p.parts[0].patterns[0].notes[0].repeat = 9
    expect(() => parseProject(JSON.parse(JSON.stringify(p)))).toThrow(/damaged/)
  })
})
describe('ideas', () => {
  it('the last place on a grid is reached by every step before it', () => {
    for (const [len, unit, last] of [[4, 0.5, 3.5], [16, 1, 15], [6, 4, 4], [16, 2 / 3, 46 / 3], [16, 4 / 3, 44 / 3], [2, 4, 0]]) expect(lastPlace(len, unit), `${len}, ${unit}`).toBeCloseTo(last, 6)
  })
  const n = (id: number, start: number, pitch: number, o: Partial<Note> = {}): Note => ({ id, start, pitch, length: 0.9, velocity: 0.7, accent: false, probability: 1, ...o })
  const tune = [n(1, 0, 60), n(2, 2, 63), n(3, 3, 65), n(4, 4, 67), n(5, 7, 70), n(6, 8, 72), n(7, 10, 67), n(8, 14, 63)], all = new Set(tune.map((x) => x.id))
  it('an even rhythm has as many hits as asked for, however it is turned', () => {
    expect(euclid(3, 8).map(Number).join('')).toBe('10010010')
    expect(euclid(5, 16).filter(Boolean)).toHaveLength(5)
    for (let steps = 1; steps <= 16; steps++) for (let hits = 0; hits <= steps; hits++) for (const turn of [0, 1, 5]) {
      const on = euclid(hits, steps, turn)
      expect(on.filter(Boolean)).toHaveLength(hits)
      // As even as it goes: gaps differ by one step at most.
      const at = on.flatMap((x, i) => (x ? [i] : [])), gaps = at.map((x, i) => ((at[(i + 1) % at.length] - x + steps - 1) % steps) + 1)
      if (hits) expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1)
    }
  })
  it('a rhythm takes the place of its own row only', () => {
    const p = rhythm({ length: 32, lanes: [], notes: [...tune, n(9, 40, 60)] }, 60, 3, 8, 0)
    expect(p.notes.filter((x) => x.pitch !== 60)).toEqual(tune.filter((x) => x.pitch !== 60))
    expect(p.notes.filter((x) => x.pitch === 60 && x.start < 32).map((x) => x.start)).toEqual([0, 3, 6, 8, 11, 14, 16, 19, 22, 24, 27, 30])
    expect(p.notes.some((x) => x.id === 9)).toBe(true)
    expect(new Set(p.notes.map((x) => x.id)).size).toBe(p.notes.length)
  })
  it('upside down stays between the same notes and in key', () => {
    const up = inverted(tune, all, 0, 'minor')
    expect(up.map((x) => x.pitch).slice(0, 2)).toEqual([72, 68])
    for (const x of up) { expect(inScale(x.pitch, 0, 'minor')).toBe(true); expect(x.pitch).toBeGreaterThanOrEqual(59); expect(x.pitch).toBeLessThanOrEqual(73) }
    expect(inverted(tune, new Set([1]), 0, 'chromatic')).toEqual(tune)
  })
  it('loosening is small, bounded, repeatable, and nothing at zero', () => {
    expect(loosened(tune, all, 0, 3, 16)).toEqual(tune)
    const a = loosened(tune, all, 1, 3, 16)
    expect(a).toEqual(loosened(tune, all, 1, 3, 16))
    expect(a).not.toEqual(loosened(tune, all, 1, 4, 16))
    a.forEach((x, i) => { expect(Math.abs(x.start - tune[i].start)).toBeLessThanOrEqual(0.25); expect(x.start).toBeGreaterThanOrEqual(0); expect(Math.abs(x.velocity - tune[i].velocity)).toBeLessThanOrEqual(0.2001); expect(x.pitch).toBe(tune[i].pitch) })
  })
  it('a variation changes no more than asked, keeps the beats and the key, and comes back with its number', () => {
    expect(varied(tune, all, 0, 1, 0, 'minor', false)).toEqual(tune)
    let changed = 0
    for (let seed = 1; seed <= 200; seed++) {
      const v = varied(tune, all, 0.4, seed, 0, 'minor', false)
      expect(v).toEqual(varied(tune, all, 0.4, seed, 0, 'minor', false))
      for (const b of tune.filter((x) => x.start % 4 === 0)) expect(v.some((x) => x.id === b.id)).toBe(true)
      for (const x of v) expect(inScale(x.pitch, 0, 'minor')).toBe(true)
      changed += tune.filter((t) => JSON.stringify(v.find((x) => x.id === t.id)) !== JSON.stringify(t)).length
    }
    expect(changed / (200 * tune.length)).toBeGreaterThan(0.3)
    expect(changed / (200 * tune.length)).toBeLessThan(0.45)
    for (const x of varied(tune, all, 1, 5, 0, 'chromatic', true)) expect(tune.find((t) => t.id === x.id)!.pitch).toBe(x.pitch)
    expect(varied(tune, new Set([2]), 1, 9, 0, 'minor', false).filter((x) => x.id !== 2)).toEqual(tune.filter((x) => x.id !== 2))
  })
})
describe('chords', () => {
  it('turned over keep their notes, and a remembered chord is the same on every key', () => {
    expect(voicing(60, 'triad', false, 0, 'major')).toEqual([60, 64, 67])
    expect(voicing(60, 'triad', false, 0, 'major', 'first')).toEqual([64, 67, 72])
    expect(voicing(60, 'triad', false, 0, 'major', 'second')).toEqual([67, 72, 76])
    expect(voicing(60, 'seventh', false, 0, 'major', 'spread')).toEqual([60, 67, 71, 76])
    expect(voicing(61, 'off', false, 0, 'major', 'second')).toEqual([61])
    expect(voicing(61, 'own', false, 0, 'major', 'root', [0, 3, 10])).toEqual([61, 64, 71])
    expect(voicing(61, 'own', true, 0, 'major', 'root', [0, 3, 10])).toEqual([60, 63, 70])
    expect(voicing(126, 'own', false, 0, 'major', 'first', [0, 3, 10]).every((x) => x <= 127)).toBe(true)
  })
})

it('Quantize brings each note to its nearest place, and what belongs to the end to the first step', () => {
  expect([15.9, 15.4, 0.6, 3].map((x) => onGrid(x, 1, 16))).toEqual([0, 15, 1, 3])
  expect([4, 5.9, 1.9, 2.1].map((x) => onGrid(x, 4, 6))).toEqual([4, 4, 0, 4])
  expect([0, 0.8, 3.7, 15.9].map((x) => cellOf(x, 16))).toEqual([0, 1, 3, 15])
})
