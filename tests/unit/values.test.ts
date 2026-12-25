import { expect, it } from 'vitest'
import { PARAMS, mustParam } from '../../src/spec/instrument.ts'
import { formatValue, fromNorm, parseValue, toNorm } from '../../src/spec/values.ts'

it('reads what people type for a control', () => {
  const cut = mustParam('filter.cutoff'), wave = mustParam('oscA.wave'), tune = mustParam('oscA.tune'), res = mustParam('filter.res'), time = mustParam('delay.time')
  expect(parseValue(cut, '2.4k', 100)).toBeCloseTo(2400)
  expect(parseValue(cut, '2,4 kHz', 100)).toBeCloseTo(2400)
  expect(parseValue(cut, '800', 100)).toBe(800)
  // A phone's number pad has no k.
  expect(parseValue(cut, '2.4', 1200)).toBeCloseTo(2400)
  expect(parseValue(mustParam('lfo1.rate'), '2.4', 1)).toBeCloseTo(2.4)
  expect(parseValue(cut, '999999', 100)).toBe(cut.max)
  expect(parseValue(wave, 'saw', 0)).toBe(2)
  expect(parseValue(wave, 'pu', 0)).toBe(3)
  expect(parseValue(tune, '\u22127 st', 0)).toBe(-7)
  expect(parseValue(tune, '+3', 0)).toBe(3)
  expect(parseValue(res, '45%', 0)).toBeCloseTo(0.45)
  expect(parseValue(res, '45', 0)).toBeCloseTo(0.45)
  expect(parseValue(time, '350', 0.2)).toBeCloseTo(0.35)
  expect(parseValue(time, '0.5 s', 0.2)).toBeCloseTo(0.5)
  expect(parseValue(time, '1/8', 0.2, true)).not.toBeNull()
  for (const bad of ['', 'loud', '1.2.3', '--4']) expect(parseValue(cut, bad, 100), bad).toBeNull()
})
it('reads back the text every control shows, close to where it stood', () => {
  for (const p of PARAMS) for (const n of [0, 0.13, 0.5, 0.77, 1]) {
    const v = fromNorm(p, n), text = formatValue(p, v), back = parseValue(p, text, v)
    expect(back, `${p.id} "${text}"`).not.toBeNull()
    expect(Math.abs(toNorm(p, back!) - toNorm(p, v)), `${p.id} "${text}"`).toBeLessThan(0.02)
  }
})
