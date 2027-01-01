import 'fake-indexeddb/auto'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { checkConnection } from '../../src/patch/rules.ts'
import { parseProject, toFile } from '../../src/project/schema.ts'
import { INPUTS, OUTPUTS, PARAMS } from '../../src/spec/instrument.ts'
import { addNote, changeNotes, choosePattern, dismiss, endGesture, gone, notify, openProject, part, pattern, plug, redo, removeNotes, setCable, setFocus, setLane, setParam, setPatternLength, state, toggleStep, undo, unplug } from '../../src/state/store.ts'
import { four } from '../four.ts'

const pick = <T>(list: readonly T[], n: number) => list[n % list.length]
/** Anything a person can do to a project, with any numbers. */
const act = (kind: number, a: number, b: number, x: number) => {
  switch (kind) {
    case 0: return setParam(pick(PARAMS, a).id, x * 1000)
    case 1: return void plug(pick(OUTPUTS, a).id, pick(INPUTS, b).id)
    case 2: { const c = pick(part().cables, a); return c && unplug(c.id) }
    case 3: { const c = pick(part().cables, a); return c && setCable(c.id, { amount: Math.max(-1, Math.min(1, x)), color: b % 6 }) }
    case 4: return toggleStep(a % pattern().length, 24 + (b % 72))
    case 5: return void addNote({ start: a % pattern().length, pitch: 24 + (b % 72), length: 0.25 + (b % 8) })
    case 6: { const n = pick(pattern().notes, a); return n && changeNotes(new Set([n.id]), (m) => ({ ...m, velocity: 0.05 + (b % 90) / 100, accent: !m.accent, probability: (b % 10) / 10 }), 'k') }
    case 7: { const n = pick(pattern().notes, a); return n && removeNotes(new Set([n.id])) }
    case 8: return setLane(pick(PARAMS, a).id, b % 64, b % 3 ? Math.abs(x) % 1 : null)
    case 9: return setPatternLength(pick([16, 32, 48, 64], a))
    case 10: return choosePattern(a % 8)
    case 11: return setFocus(a % 4)
    case 12: return undo()
    case 13: return redo()
    default: return endGesture()
  }
}
const acts = fc.array(fc.tuple(fc.nat(14), fc.nat(500), fc.nat(500), fc.double({ min: -2, max: 2, noNaN: true })), { minLength: 1, maxLength: 60 })

describe('whatever is edited', () => {
  it('can be saved and opened again unchanged', () => {
    return fc.assert(fc.property(acts, (list) => {
      openProject(four('P'), null)
      for (const a of list) act(...a)
      const p = state().project
      expect(parseProject(JSON.parse(JSON.stringify(toFile(p))))).toEqual(p)
    }), { numRuns: 150, examples: [[[[0, 0, 0, -0], [0, 1, 0, -0.0004]]], [[[1, 0, 0, 0], [3, 0, 0, -0]]]] })
  })
  it('keeps every cable legal, with one plug to an input', () => {
    return fc.assert(fc.property(acts, (list) => {
      openProject(four('P'), null)
      for (const a of list) act(...a)
      for (const { cables } of state().project.parts) {
        expect(new Set(cables.map((c) => c.to)).size).toBe(cables.length)
        for (const [i, c] of cables.entries()) expect(checkConnection(c.from, c.to, cables.filter((_, k) => k !== i)).ok).toBe(true)
      }
    }), { numRuns: 150 })
  })
  it('undoes back to the start and redoes to the end', () => {
    return fc.assert(fc.property(acts, (list) => {
      openProject(four('P'), null)
      const first = state().project
      for (const a of list) if (a[0] < 11) { act(...a); endGesture() }
      const last = state().project
      while (state().past.length) undo()
      expect(state().project).toEqual(first)
      while (state().future.length) redo()
      expect(state().project).toEqual(last)
    }), { numRuns: 80 })
  })
})
it('a message that repeats is shown once', () => {
  for (let i = 0; i < 3; i++) notify('info', 'Same thing')
  expect(state().notices.filter((n) => n.text === 'Same thing')).toHaveLength(1)
})
it('one message at a time, and a fault stays beside it', () => {
  for (const n of state().notices) dismiss(n.id)
  notify('error', 'A fault')
  notify('info', 'First')
  notify('info', 'Second')
  expect(state().notices.map((n) => n.text)).toEqual(['A fault', 'Second'])
})
it('what Undo promises goes with the next change', () => {
  toggleStep(2, 60)
  gone('The step is cleared.')
  const offer = () => state().notices.some((n) => n.after)
  expect(offer()).toBe(true)
  setParam('filter.cutoff', 900)
  expect(offer()).toBe(false)
})
