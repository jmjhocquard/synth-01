import { describe, expect, it } from 'vitest'
import { DEMOS } from '../../src/content/demos.ts'
import { MAX_PARTS, slotOf } from '../../src/dsp/score.ts'
import { MAX_FILE, MAX_NOTES, MAX_PATTERNS, type Project, ProjectError, emptyPattern, newPart, newProject, parseProject, seated, toFile, written as fileText } from '../../src/project/schema.ts'
import { PARAMS } from '../../src/spec/instrument.ts'
import { four } from '../four.ts'
import { openIn22 } from '../schema-2.2.ts'
import { parseProject as openIn23, toFile as writtenBy23 } from '../schema-2.3.ts'

const written = (p: Project) => JSON.parse(JSON.stringify(toFile(p)))
const band = (parts: number, patterns = 1): Project => ({ ...newProject('Band'), parts: Array.from({ length: parts }, (_, i) => ({ ...newPart(i), patterns: Array.from({ length: patterns }, (_, k) => ({ ...emptyPattern(), notes: [{ id: 1, start: k % 16, length: 1, pitch: 60, velocity: 0.8, accent: false, probability: 1 }] })) })) })

describe('the project file', () => {
  it('comes back as it was, for every number of instruments and patterns', () => {
    for (let n = 1; n <= MAX_PARTS; n++) for (const k of [1, 8, 9, MAX_PATTERNS]) {
      const p = band(n, k)
      p.mode = 'song'
      p.scenes = [{ steps: 16, patterns: p.parts.map((_, i) => (i % 2 ? -1 : k - 1)) }]
      p.parts[0].label = 'Mine'
      p.parts[0].patterns[0].name = 'Verse'
      expect(parseProject(written(p))).toEqual(p)
    }
  })
  it('opens in 2.2.1 where that can hold it, and is refused there as newer where it cannot', () => {
    for (let n = 1; n <= MAX_PARTS; n++) for (const k of [1, 8, 9]) {
      const f = written(band(n, k))
      if (n > 4 || k > 8) expect(() => openIn22(f)).toThrow('newer version of SYNTH-01')
      else {
        const there = openIn22(f)
        expect(there.parts).toHaveLength(4)
        // What 2.2.1 then writes has lost nothing it can play. The empty ones beside a smaller project come along.
        const back = parseProject(JSON.parse(JSON.stringify(there)))
        expect(back.parts.slice(0, n).map((x) => x.patterns)).toEqual(band(n, k).parts.map((x) => x.patterns))
      }
    }
    for (const d of DEMOS) expect(openIn22(written(seated(d.build()))).parts, d.id).toHaveLength(4)
  })
  it('opens in 2.3.2 with everything that version knows, and comes back from there', () => {
    const mine = [...DEMOS.map((d) => seated(d.build())), ...[1, 4, MAX_PARTS].map((n) => band(n, MAX_PATTERNS)), newProject()]
    for (const p of mine) {
      const there = openIn23(written(p)), { fine, ...rest } = parseProject(written(p))
      expect(fine, p.name).toBe(true)
      expect(there, p.name).toEqual(rest)
      // Saved there, it has lost the new DRIVE, and nothing else.
      expect(parseProject(JSON.parse(JSON.stringify(writtenBy23(there)))), p.name).toEqual(rest)
    }
  })
  it('tuned to another A4 opens in 2.3.2, which plays it at 440, and refuses what is no tuning', () => {
    const p = { ...newProject(), a4: 432 }
    expect(parseProject(written(p)).a4).toBe(432)
    expect(openIn23(written(p))).not.toHaveProperty('a4')
    for (const a4 of [0, 414, 467, Number.NaN, '440']) expect(() => parseProject({ ...JSON.parse(JSON.stringify(newProject())), a4 })).toThrow()
  })
  it('from an earlier version keeps the DRIVE it had', () => {
    const old = JSON.parse(JSON.stringify(writtenBy23(openIn23(written(newProject())))))
    expect(parseProject(old).fine).toBeUndefined()
  })
  it('keeps the order, and the seat each instrument has in the engine', () => {
    const p = seated(four())
    p.parts.reverse()
    expect(parseProject(written(p)).parts.map((_, i, all) => slotOf({ parts: all }, i))).toEqual([3, 2, 1, 0])
  })
  it('opens a file from before with its four, also when some of them are empty', () => {
    const { ...old } = JSON.parse(JSON.stringify({ ...four('Old'), version: 2 }))
    for (const x of old.parts) delete x.slot
    const p = parseProject(old)
    expect(p.parts.map((x) => [x.name, x.slot])).toEqual([['Part A', 0], ['Part B', 1], ['Part C', 2], ['Part D', 3]])
  })
  it('never drops notes because of a wrong count', () => {
    const f = written(band(2))
    f.parts[3].patterns[0].notes = band(1).parts[0].patterns[0].notes
    expect(parseProject(f).parts).toHaveLength(4)
    for (const count of [0, -1, 9, 1.5, 'two', null]) expect(parseProject({ ...written(band(4)), count }).parts).toHaveLength(4)
  })
  it('refuses sizes the engine has no room for', () => {
    const p = JSON.parse(JSON.stringify(band(2)))
    const bad: [string, (x: typeof p) => void][] = [
      ['no instrument', (x) => { x.parts = [] }],
      ['nine instruments', (x) => { x.parts = Array(9).fill(x.parts[0]) }],
      ['a million instruments', (x) => { x.parts = Array(1e6).fill(0) }],
      ['no pattern', (x) => { x.parts[0].patterns = [] }],
      ['33 patterns', (x) => { x.parts[1].patterns = Array(33).fill(x.parts[0].patterns[0]) }],
      ['a seat that is not there', (x) => { x.parts[1].slot = 8 }],
      ['half a seat', (x) => { x.parts[1].slot = 0.5 }],
      ['a scene for another number of instruments', (x) => { x.scenes = [{ steps: 16, patterns: [0] }] }],
      ['a scene that names pattern 32', (x) => { x.scenes = [{ steps: 16, patterns: [0, 32] }] }],
      ['a long name', (x) => { x.parts[0].label = 'x'.repeat(41) }],
      ['an old file with five', (x) => { x.version = 2; x.parts = Array(5).fill(x.parts[0]) }],
      ['an old file with one', (x) => { x.version = 2; x.parts.pop() }],
      ['an old file with nine patterns', (x) => { x.version = 2; x.parts = Array(4).fill({ ...x.parts[0], patterns: Array(9).fill(x.parts[0].patterns[0]) }) }],
    ]
    for (const [name, spoil] of bad) { const x = structuredClone(p); spoil(x); expect(() => parseProject(x), name).toThrow(ProjectError) }
  })
  it('gives every instrument a seat of its own when a file gives two the same', () => {
    const p = JSON.parse(JSON.stringify(band(3)))
    for (const x of p.parts) x.slot = 5
    expect(parseProject(p).parts.map((x) => x.slot)).toEqual([0, 1, 2])
  })
})

it('the largest project there can be is written to a file that opens again', () => {
  const third = 1 / 3, p = newProject('Full')
  const notes = (from: number) => Array.from({ length: MAX_NOTES }, (_, k) => ({ id: from + k, start: third + (k % 60), length: 1 + third, pitch: 100, velocity: third, accent: false, probability: third, repeat: 4 }))
  const lanes = PARAMS.map((x) => ({ param: x.id, values: Array.from({ length: 64 }, () => third as number | null), smooth: false }))
  p.parts = [{ ...newPart(0), patterns: Array.from({ length: MAX_PATTERNS }, (_, i) => ({ ...emptyPattern(), length: 64, notes: notes(1e8 + i * MAX_NOTES), lanes })) }]
  const text = fileText(p)
  expect(text.length * MAX_PARTS).toBeLessThan(MAX_FILE)
  const back = parseProject(JSON.parse(text))
  expect(back.parts[0].patterns).toHaveLength(MAX_PATTERNS)
  expect(back.parts[0].patterns[31].notes).toEqual(p.parts[0].patterns[31].notes)
  // An ordinary one stays readable.
  expect(fileText(newProject()).split('\n').length).toBeGreaterThan(50)
})
