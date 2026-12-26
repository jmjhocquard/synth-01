import { expect, it } from 'vitest'
import { PIANO, typedBase } from '../../src/input/keyboard.ts'
import { guess, learn, legends, useLearned } from '../../src/input/layout.ts'

it('knows the letters of French, German and English keyboards', () => {
  expect(['fr', 'fr-FR', 'fr-BE', 'fr-CA', 'fr-CH', 'de-AT', 'en-GB', 'ja'].map(guess)).toEqual(['azerty', 'azerty', 'azerty', 'qwerty', 'qwertz', 'qwertz', 'qwerty', 'qwerty'])
  const row = (id: 'azerty' | 'qwerty' | 'qwertz') => Object.keys(PIANO).map((c) => legends(id, {}, '')[c]).join('')
  expect(row('qwerty')).toBe('AWSEDFTGYHUJKOLP;')
  expect(row('azerty')).toBe('QZSEDFTGYHUJKOLPM')
  expect(row('qwertz')).toBe('AWSEDFTGZHUJKOLPÖ')
})
it('learns the letters from what is pressed, and a choice by hand wins', () => {
  learn('KeyA', 'q')
  learn('KeyA', 'Dead')
  learn('F1', 'F1')
  expect(useLearned.getState().names).toEqual({ KeyA: 'Q' })
  expect(legends('auto', useLearned.getState().names, 'en').KeyA).toBe('Q')
  expect(legends('qwerty', useLearned.getState().names, 'en').KeyA).toBe('A')
})
it('plays every note with the letters, and none that does not exist', () => {
  const all = new Set<number>()
  for (let o = -5; o <= 6; o++) for (const n of Object.values(PIANO)) if (typedBase(o) + n < 128) all.add(typedBase(o) + n)
  expect([...all].sort((a, b) => a - b)).toEqual(Array.from({ length: 128 }, (_, i) => i))
})
