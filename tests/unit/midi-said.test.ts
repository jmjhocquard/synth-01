import { expect, it } from 'vitest'
import { type MidiConfig, newConfig } from '../../src/input/midi/config.ts'
import { type Hands, Interpreter } from '../../src/input/midi/interpret.ts'
import { heard, said } from '../../src/ui/midi/said.ts'

it('the line of the touch is the one the engine follows', () => {
  const nothing = () => {}
  let vel = -1
  for (const v of [{ curve: 'linear' }, { curve: 'soft' }, { curve: 'hard' }, { curve: 'own', gamma: 2.5 }, { curve: 'fixed', fixed: 33 }, { curve: 'linear', lo: 20, hi: 96 }, { curve: 'soft', lo: 20, hi: 96 }] as Partial<MidiConfig['velocity']>[]) {
    const base = newConfig(), config = { ...base, velocity: { ...base.velocity, ...v } }
    const hands: Hands = { on: (_, __, x) => { vel = x }, off: nothing, rest: nothing, cut: nothing, touch: nothing, bend: nothing, wheel: nothing, range: nothing, drop: nothing, set: nothing, read: () => 0, deed: nothing, program: nothing, transport: nothing, clock: nothing, learning: () => null, learned: nothing, ride: nothing, unride: nothing, endless: nothing }
    const midi = new Interpreter(hands, () => config)
    for (const raw of [1, 20, 64, 96, 127]) { midi.receive('k', [0x90, 60, raw], 0); expect(vel, `${JSON.stringify(v)} ${raw}`).toBeCloseTo(heard(config.velocity, raw), 6) }
  }
})
it('a message is taken apart into channel, what and value', () => {
  const all = (...b: number[]) => Object.values(said(b))
  expect(all(0x90, 60, 90)).toEqual(['notes', '1', 'Note C4', '90'])
  expect(all(0x90, 60, 0)).toEqual(['notes', '1', 'Note C4', 'let go'])
  expect(all(0x8f, 61, 3)).toEqual(['notes', '16', 'Note C#4', 'let go'])
  expect(all(0xb2, 7, 99)).toEqual(['controls', '3', 'CC 7 (volume)', '99'])
  expect(all(0xe0, 0, 64)).toEqual(['controls', '1', 'Pitch bend', '0'])
  expect(all(0xc0, 4)).toEqual(['other', '1', 'Program 5', ''])
  expect(all(0xf2, 4, 0)).toEqual(['other', '', 'Song position', 'step 5'])
  expect(all(0xfa)).toEqual(['other', '', 'Start', ''])
})
