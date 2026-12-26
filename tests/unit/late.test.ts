import { expect, it } from 'vitest'
import { lateness } from '../../src/ui/Sound.tsx'

/** Feeds loads, one every 100 ms, and gives the times at which the warning came or went. */
const turns = (loads: number[]) => {
  const watch = lateness(), all: [number, boolean][] = []
  let was = false
  loads.forEach((load, k) => { const now = watch(load, k * 100); if (now !== was) all.push([k * 100, now]); was = now })
  return all
}
const for_ = (seconds: number, load: number) => Array.from({ length: seconds * 10 }, () => load)

it('warns when the engine stays late, and not for a moment of work', () => {
  expect(turns([...for_(2, 1.4), ...for_(1, 0.4), ...for_(2, 1.4)])).toEqual([])
  expect(turns(for_(4, 0.95))).toEqual([[2500, true]])
})
it('goes on warning until there has been room for a while', () => {
  expect(turns([...for_(3, 1.1), ...for_(30, 0.8)])).toEqual([[2500, true]])
  expect(turns([...for_(3, 1.1), ...for_(3, 0.5), ...for_(1, 0.8), ...for_(5, 0.5)])).toEqual([[2500, true], [11000, false]])
})
