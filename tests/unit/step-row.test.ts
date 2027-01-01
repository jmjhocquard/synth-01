import { expect, it } from 'vitest'
import { addNotes, pattern, removeNotes, toggleStepOf } from '../../src/state/store.ts'

it('a step of one row leaves the other notes of a chord alone', () => {
  removeNotes(new Set(pattern().notes.map((n) => n.id)))
  addNotes([60, 64, 67].map((pitch) => ({ start: 0, pitch, length: 1, velocity: 0.8 }) as never))
  toggleStepOf(0, 62)
  expect(pattern().notes.map((n) => n.pitch).sort()).toEqual([60, 62, 64, 67])
  toggleStepOf(0, 64)
  expect(pattern().notes.map((n) => n.pitch).sort()).toEqual([60, 62, 67])
})
