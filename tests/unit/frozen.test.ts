import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { DECK, DIVISION_STEPS, DIVISIONS, INPUTS, MODULES, OCTAVES, OUTPUTS, PARAMS, SAMPLES, TABLES } from '../../src/spec/instrument.ts'

/**
 * What projects, patches, MIDI maps and the sound engine count on since 2.4.0. Places, sizes, forms and printed labels may change,
 * nothing in this file may: a new order alone would send a stored cable to another jack. New entries only go at the end.
 */
const was = JSON.parse(readFileSync(new URL('../frozen-2.4.json', import.meta.url), 'utf8'))
const pick = (now: object, like: object) => Object.fromEntries(Object.keys(like).map((k) => [k, (now as Record<string, unknown>)[k]]))

for (const [name, now] of [['params', PARAMS], ['inputs', INPUTS], ['outputs', OUTPUTS]] as const) test(`${name} keep their ids, order, ranges, curves and defaults`, () => {
  expect(was[name].length).toBeGreaterThan(10)
  expect(now.length).toBeGreaterThanOrEqual(was[name].length)
  for (const [i, p] of was[name].entries()) { expect(pick(now[i], p)).toEqual(p); expect(now[i].index).toBe(i) }
})
test('modules keep their ids, order and contents', () => {
  expect(MODULES.map((m) => ({ id: m.id, name: m.name, domain: m.domain, params: m.params.map((p) => p.id), inputs: m.inputs.map((p) => p.id), outputs: m.outputs.map((p) => p.id) }))).toEqual(was.modules)
})
test('lists of choices and the controls of the deck are the same', () => {
  expect({ OCTAVES, TABLES, SAMPLES, DIVISIONS, DIVISION_STEPS }).toEqual(was.lists)
  expect({ keys: { first: DECK.keys.first, count: DECK.keys.count }, steps: DECK.steps.count, buttons: DECK.buttons.map((b) => b.id), knobs: DECK.knobs.map((b) => b.id), wheels: DECK.wheels.map((b) => b.id) }).toEqual(was.deck)
})
