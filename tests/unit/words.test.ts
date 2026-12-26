import { expect, test } from 'vitest'
import { bare, clock, place, rate, sides, size, time } from '../../src/ui/samples/words.ts'

test('a time is written so that it can be read back', () => {
  for (const s of [0, 0.05, 7.25, 59.99, 60, 65.5, 599.99, 600.5, 3599.99, 3600, 3725.04]) expect(place(clock(s))).toBeCloseTo(s, 6)
  expect(clock(65.5)).toBe('1:05.50')
  expect(clock(59.999)).toBe('1:00')
})
test('typed times: what is no time is refused, not guessed at', () => {
  expect([place('90'), place('1:30'), place(' 1:30,5 '), place('1:02:05'), place('300:00')]).toEqual([90, 90, 90.5, 3725, 18000])
  for (const x of ['', 'x', '-5', '1:75', '1:60:00', '10:005:04', '1:2:3:4', '1::2', '1e3', '.']) expect(place(x), x).toBeNull()
})
test('lengths, sizes, rates and names in plain words', () => {
  expect([time(0.5), time(3.21), time(9.97), time(65), time(3725)]).toEqual(['0.50 s', '3.2 s', '0:10', '1:05', '1:02:05'])
  expect([size(10), size(64044), size(4.8e6), size(1.92e7), size(2.5e9)]).toEqual(['1 KB', '64 KB', '4.8 MB', '19 MB', '2.5 GB'])
  expect([rate(44100), rate(8000), rate(11025)]).toEqual(['44.1 kHz', '8 kHz', '11.03 kHz'])
  expect([sides(1), sides(2), sides(8)]).toEqual(['mono', 'stereo', '8 channels'])
  expect([bare('Rain_on tin.wav'), bare('v1.2 take.flac'), bare('.wav'), bare('plain')]).toEqual(['Rain on tin', 'v1.2 take', 'Recording', 'plain'])
})
