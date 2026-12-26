import { describe, expect, it } from 'vitest'
import { fill, trim, type Told } from '../../src/audio/protocol.ts'
import { BLOCK } from '../../src/dsp/math.ts'
import { Rack } from '../../src/dsp/rack.ts'
import { MAX_PARTS, type Score } from '../../src/dsp/score.ts'
import { type Project, newPart, newProject } from '../../src/project/schema.ts'
import { note } from './rigs.ts'
import { PLAIN, db, peak } from './util.ts'

const RATE = 24000, HZ = [48, 55, 64, 72, 40, 52, 59, 67]
/** Instruments that each play their own note on every beat. */
const band = (n: number, edit: (p: Project) => void = () => {}) => {
  const p = newProject()
  p.parts = Array.from({ length: n }, (_, i) => ({ ...newPart(i), level: 0.5, params: { ...newPart(i).params, ...PLAIN, 'env2.release': 0.05 }, patterns: [{ length: 16, lanes: [], notes: [0, 4, 8, 12].map((s) => note(s, 2, HZ[i])) }] }))
  edit(p)
  return p
}
const go = (r: Rack, seconds: number) => {
  const n = Math.ceil((seconds * RATE) / BLOCK), out = new Float32Array(n * BLOCK)
  for (let i = 0; i < n; i++) { r.render(); out.set(r.L, i * BLOCK) }
  return out
}
const without = (s: Score, slot: number): Score => ({ ...s, parts: s.parts.filter((p, i) => (p.slot ?? i) !== slot) })
/** The sharpest corner, as a share of the peak: a note cut off within one sample stands far above what the notes themselves have. */
const corner = (x: Float32Array) => { let m = 0; for (let i = 3; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - 3 * x[i - 1] + 3 * x[i - 2] - x[i - 3])); return m / peak(x) }

describe('seats in the engine', () => {
  it('a song with its instruments in another order sounds the same', () => {
    const p = band(4, (q) => { for (const x of q.parts) { x.params['mixer.noise'] = 0.2; x.patterns[0].notes[1].probability = 0.5 } })
    const a = new Rack(RATE, p), b = new Rack(RATE, { ...p, parts: [p.parts[2], p.parts[0], p.parts[3], p.parts[1]] })
    a.play(0)
    b.play(0)
    const x = go(a, 3), y = go(b, 3)
    expect(db(Math.max(...x.map((v, i) => Math.abs(v - y[i]))))).toBeLessThan(-120)
  })
  it('changing the order while it plays is not heard, and scenes go with their instruments', () => {
    const p = band(3, (q) => { q.mode = 'song'; q.scenes = [{ steps: 32, patterns: [0, -1, 0] }] })
    const a = new Rack(RATE, p, MAX_PARTS), b = new Rack(RATE, p, MAX_PARTS)
    a.play(0)
    b.play(0)
    go(a, 0.7)
    go(b, 0.7)
    b.setArrangement({ ...p, parts: [p.parts[1], p.parts[2], p.parts[0]], scenes: [{ steps: 32, patterns: [-1, 0, 0] }] })
    const x = go(a, 2), y = go(b, 2)
    expect(db(Math.max(...x.map((v, i) => Math.abs(v - y[i]))))).toBeLessThan(-120)
  })
  it('one taken out is silent within a few milliseconds, without a click, and leaves nothing behind', () => {
    const p = band(3), r = new Rack(RATE, p, MAX_PARTS)
    r.play(0)
    r.liveOn(1, 80, 0.8)
    r.setCue([null, { at: 64, pattern: 0 }])
    go(r, 0.6)
    const before = go(r, 0.05)
    r.setArrangement(without(p, 1))
    const after = go(r, 0.05), all = new Float32Array(before.length + after.length)
    all.set(before)
    all.set(after, before.length)
    const plain = new Rack(RATE, p)
    plain.play(0)
    expect(corner(all)).toBeLessThan(corner(go(plain, 0.7)) * 1.5)
    expect(r.parts[1].voiceCount).toBe(0)
    expect(r.parts[1].heldCount).toBe(0)
    go(r, 3)
    expect(r.parts[1].voiceCount).toBe(0)
    expect(r.partPeak[2]).toBeGreaterThan(0)
  })
  it('a note let go after its instrument has left does nothing, also when another has the seat', () => {
    const p = band(2), r = new Rack(RATE, p, MAX_PARTS)
    r.liveOn(1, 60, 0.8)
    go(r, 0.2)
    r.setArrangement(without(p, 1))
    go(r, 0.1)
    r.swap(1, newPart(1))
    r.setArrangement(p)
    r.liveOn(1, 60, 0.8)
    go(r, 0.1)
    expect(r.parts[1].voiceCount).toBe(1)
    r.liveOff(1, 60)
    go(r, 2)
    expect(r.parts[1].voiceCount).toBe(0)
  })
  it('one put in while the song plays joins at the right place, and is as loud as in an export', () => {
    const p = band(2), r = new Rack(RATE, without(p, 1), MAX_PARTS), all = new Rack(RATE, p, MAX_PARTS)
    for (const x of [r, all]) { x.play(0); go(x, 0.9) }
    r.swap(1, p.parts[1])
    r.setArrangement(p)
    go(r, 1.5)
    go(all, 1.5)
    for (const x of [r, all]) { x.partPeak.fill(0); go(x, 1) }
    expect(Math.abs(db(r.partPeak[1] / all.partPeak[1]))).toBeLessThan(0.5)
  })
  it('eight play together', () => {
    const r = new Rack(RATE, band(8), MAX_PARTS)
    r.play(0)
    go(r, 1)
    expect([...r.partPeak].every((x) => x > 0.05)).toBe(true)
  })
})

describe('what is sent when the arrangement changes', () => {
  const p = band(2, (q) => { q.parts[0].patterns = [0, 1, 2].map((k) => ({ length: 16, lanes: [], notes: [note(k, 1, 60 + k)] })) })
  it('names patterns the engine has already, wherever they went, and comes out whole on the other side', () => {
    const told: Told = new Map(), first = trim(p, told)
    expect(first.parts.every((x) => x.patterns.every((q) => typeof q === 'object'))).toBe(true)
    let there = fill(structuredClone(first), { ...p, parts: [] })
    const [a, b, c] = p.parts[0].patterns, changed = { ...b, length: 8 }
    for (const next of [{ ...p, parts: [{ ...p.parts[0], patterns: [c, changed, a] }, p.parts[1]] }, { ...p, parts: [p.parts[1], { ...p.parts[0], patterns: [c, a] }] }, p]) {
      const lean = trim(next, told)
      there = fill(structuredClone(lean), there)
      expect(there).toEqual({ ...next, parts: next.parts })
    }
    expect(trim(p, told).parts.flatMap((x) => x.patterns)).toEqual([0, 1, 2, 0])
  })
})
