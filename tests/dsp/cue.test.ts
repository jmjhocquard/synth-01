import { describe, expect, it } from 'vitest'
import { BLOCK } from '../../src/dsp/math.ts'
import type { Rack } from '../../src/dsp/rack.ts'
import { emptyPattern } from '../../src/project/schema.ts'
import { note, rig } from './rigs.ts'

/** Four quarter notes on 60 in the first pattern and on 72 in the second, in both of the first two parts. */
const two = () => rig({}, '', (p) => {
  const at = (pitch: number) => ({ ...emptyPattern(16), notes: [0, 4, 8, 12].map((s) => note(s, 1, pitch)) })
  for (const x of p.parts.slice(0, 2)) x.patterns = [at(60), at(72)]
})
/** Every note the sequencer strikes, with its place in the song in steps. */
function struck(r: Rack, part = 0) {
  const out: [number, number][] = [], p = r.parts[part], on = p.noteOn.bind(p)
  p.noteOn = (n: number, v: number, o?: number, off = 0) => { out.push([Math.round((r.pos + (off / BLOCK) * (r.score.tempo / 15 / r.rate) * BLOCK) * 1000) / 1000, n]); return on(n, v, o as never, off) }
  return out
}
const until = (r: Rack, pos: number) => { for (let i = 0; i < 2e5 && r.pos < pos; i++) r.render() }

describe('a pattern waiting for its turn', () => {
  it('comes in exactly at its place, for the parts that were asked only', () => {
    const r = two(), a = struck(r), b = struck(r, 1)
    r.play(0)
    until(r, 9)
    r.setCue([{ at: 16, pattern: 1 }, null, null, null])
    until(r, 25)
    expect(a.map((x) => x[1])).toEqual([60, 60, 60, 60, 72, 72, 72])
    expect(b.map((x) => x[1])).toEqual([60, 60, 60, 60, 60, 60, 60])
    expect(a.map((x) => x[0])).toEqual(b.map((x) => x[0]))
    expect(a[4][0]).toBeCloseTo(16, 2)
  })
  it('survives other changes to the song, and ends when the project itself changes pattern', () => {
    const r = two(), a = struck(r)
    r.play(0)
    r.setCue([{ at: 16, pattern: 1 }, null, null, null])
    until(r, 5)
    r.setArrangement({ ...r.score, tempo: 140 })
    until(r, 21)
    // The page has noticed, and says the same.
    r.setArrangement({ ...r.score, parts: r.score.parts.map((p, i) => (i ? p : { ...p, active: 1 })) })
    until(r, 33)
    r.setArrangement({ ...r.score, parts: r.score.parts.map((p, i) => (i ? p : { ...p, active: 0 })) })
    until(r, 37)
    expect(a.map((x) => x[1])).toEqual([60, 60, 60, 60, 72, 72, 72, 72, 72, 60])
  })
  it('is dropped by Stop, by Panic and by another project, and leaves no note behind', () => {
    for (const end of [(r: Rack) => r.stop(), (r: Rack) => r.panic(), (r: Rack) => r.setScore(r.score, true)]) {
      const r = two(), a = struck(r)
      r.play(0)
      r.setCue([0, 1, 2, 3].map(() => ({ at: 16, pattern: 1 })))
      until(r, 6)
      end(r)
      r.play(0)
      until(r, 21)
      expect(new Set(a.map((x) => x[1]))).toEqual(new Set([60]))
      r.stop()
      for (let i = 0; i < 1000; i++) r.render()
      expect(r.parts[0].voiceCount).toBe(0)
    }
  })
  it('waits for its own place in each part', () => {
    const r = two(), a = struck(r), b = struck(r, 1)
    r.play(0)
    r.setCue([{ at: 8, pattern: 1 }, { at: 12, pattern: 1 }, null, null])
    until(r, 15)
    expect([a, b].map((x) => x.map((y) => y[1]))).toEqual([[60, 60, 72, 72], [60, 60, 60, 72]])
  })
  it('may ask for a pattern that has no notes, or does not exist yet', () => {
    const r = two(), a = struck(r)
    r.play(0)
    r.setCue([{ at: 8, pattern: 7 }, null, null, null])
    until(r, 20)
    expect(a).toHaveLength(2)
  })
  it('leaves out only the note of the pattern it was told of', () => {
    const r = two(), a = struck(r)
    r.play(0)
    r.setCue([{ at: 16, pattern: 1 }, null, null, null])
    r.skip(0, 0, r.score.parts[0].patterns[1].notes[0].id, 16)
    until(r, 17)
    expect(a.filter((x) => x[1] === 72)).toHaveLength(1)
  })
})
