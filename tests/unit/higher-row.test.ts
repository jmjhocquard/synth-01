import { expect, test } from 'vitest'
import { higher } from '../../src/ui/Keys.tsx'

const white = (n: number) => ![1, 3, 6, 8, 10].includes(n % 12)
test('the higher row of the large keyboard is always full, begins on a white key, and leaves no note out', () => {
  for (const count of [13, 17, 18, 24, 25, 37, 49, 61]) for (let from = 0; from <= 108; from += 12) {
    const step = Math.max(12, Math.floor((count + 1) / 12) * 12), row = higher({ from, count }, step), end = row.from + row.count
    expect(row.count, `${count} keys from ${from}`).toBeGreaterThanOrEqual(count)
    expect(end).toBeLessThanOrEqual(128)
    expect(white(row.from)).toBe(true)
    expect(row.from, 'no gap between the rows').toBeLessThanOrEqual(from + count)
    if (from + step + count >= 128) expect(end, 'the last note can be played').toBe(128)
  }
})
