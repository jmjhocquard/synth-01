import { expect, it } from 'vitest'
import { soften } from '../../src/audio/edges.ts'

it('a stretch heard on its own has both fades in itself, however late it starts', () => {
  const x = new Float32Array(1000).fill(1)
  soften(x, 96)
  expect(x[0]).toBe(0)
  expect(x[999]).toBe(0)
  expect(x[48]).toBeCloseTo(0.5)
  expect(x[951]).toBeCloseTo(0.5)
  expect([...x.subarray(96, 904)].every((v) => v === 1)).toBe(true)
  for (let i = 1; i < 1000; i++) expect(Math.abs(x[i] - x[i - 1])).toBeLessThan(0.011)
})
it('a very short stretch is softened and not silenced', () => {
  for (const n of [1, 2, 3, 50]) {
    const x = new Float32Array(n).fill(1)
    soften(x, 96)
    expect(x.every(Number.isFinite), `${n}`).toBe(true)
    if (n > 2) expect(Math.max(...x), `${n}`).toBeGreaterThan(0.9)
  }
})
