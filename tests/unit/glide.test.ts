import { expect, it } from 'vitest'
import { glide } from '../../src/ui/graphs.ts'

it('a gliding lane is drawn towards the next step, as the sound engine plays it', () => {
  expect(glide([0, 1, 0.5, 0.25], 0, 4, 4)).toEqual([[[0, 1], [1, 0], [2, 0.5], [3, 0.75], [4, 1]]])
})
it('a step left alone ends a stretch: the value before it holds', () => {
  expect(glide([0.5, null, 0.2, 0.4], 0, 4, 4)).toEqual([[[0, 0.5], [1, 0.5]], [[2, 0.8], [3, 0.6], [4, 0.5]]])
})
it('a page shows the way into the next one, and a pattern of few steps leaves out what lies behind its end', () => {
  const values = Array.from({ length: 64 }, (_, i) => i / 64)
  expect(glide(values, 16, 16, 32)[0].at(-1)).toEqual([16, 1])
  expect(glide(values, 0, 16, 32)[0].at(-1)).toEqual([16, 1 - 16 / 64])
  expect(glide([null, null], 0, 2, 2)).toEqual([])
})
