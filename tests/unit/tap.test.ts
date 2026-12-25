import { expect, test } from 'vitest'
import { Tap } from '../../src/music/tap.ts'

const run = (gaps: number[], t = new Tap()) => { let now = 1000, out = t.tap(now); for (const g of gaps) { now += g; out = t.tap(now) } return out }

test('three taps give a tempo', () => { expect(run([500])).toBeNull(); expect(run([500, 500])).toBe(120) })
test('uneven taps are averaged', () => { expect(run([490, 512, 495, 505, 498])).toBeCloseTo(120, 0) })
test('a missed or doubled tap changes nothing', () => {
  expect(run([500, 500, 1000, 500, 500])).toBe(120)
  expect(run([500, 500, 500, 90, 500, 500])).toBe(120)
})
test('a pause starts over', () => { expect(run([500, 500, 500, 2500])).toBeNull(); expect(run([500, 500, 2500, 400, 400])).toBe(150) })
test('a new tempo is followed after three beats', () => { expect(run([500, 500, 500, 500, 500, 400, 400, 400])).toBe(150); expect(run([500, 500, 500, 500, 500, 750, 750, 750, 750])).toBe(80) })
test('stays between 40 and 240', () => { expect(run([100, 100, 100])).toBe(240); expect(run([1900, 1900])).toBe(40) })
