import { describe, expect, it } from 'vitest'
import type { Note, Pattern } from '../../src/dsp/score.ts'
import { clip, doubled, placed, reversed, shifted, tied, transposed } from '../../src/music/phrase.ts'
import { parseProject, newProject } from '../../src/project/schema.ts'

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
    expect(starts(shifted(x, two, 40, 16)).slice(0, 2).map((v) => Math.round(v * 100) / 100)).toEqual([13.95, 15.95])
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
    const p = newProject()
    p.parts[0].patterns[0].notes = [n(1, 0, 1, 60, { repeat: 4 }), n(2, 4)]
    const back = parseProject(JSON.parse(JSON.stringify(p)))
    expect(back.parts[0].patterns[0].notes).toEqual(p.parts[0].patterns[0].notes)
    expect(back.parts[0].patterns[0].notes[1]).not.toHaveProperty('repeat')
    p.parts[0].patterns[0].notes[0].repeat = 9
    expect(() => parseProject(JSON.parse(JSON.stringify(p)))).toThrow(/damaged/)
  })
})
