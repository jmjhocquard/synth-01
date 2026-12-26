import { expect, it, vi } from 'vitest'
import { renderJob } from '../../src/audio/render.ts'
import { newProject } from '../../src/project/schema.ts'
import { set, sound, zone } from '../dsp/zoned.ts'

vi.mock('../../src/audio/host.ts', () => ({ FIREFOX: false, host: { onTele: () => () => {}, configure() {} } }))
const { alone } = await import('../../src/state/sampling.ts')

it('a recording put on the keys is about as loud as the sounds that come with the instrument, and has room left', () => {
  // A mastered recording: loud, 6 dB below full scale on average.
  const s = sound(Float32Array.from({ length: 96000 }, (_, i) => 0.7 * Math.sin((i * 440 * 2 * Math.PI) / 48000))), score = newProject()
  score.parts[0] = { ...score.parts[0], params: alone(), cables: [] }
  score.parts[0].patterns = [{ length: 16, lanes: [], notes: [{ id: 1, start: 0, length: 16, pitch: 60, velocity: 0.8, accent: false, probability: 1 }] }]
  const { l } = renderJob({ score, samples: [set([s], [zone(s, { lo: 0, hi: 127, root: 60 })])] as never, rate: 48000, loops: 1, solo: -1, tail: 0 }), peak = l.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  expect(peak).toBeGreaterThan(0.25)
  expect(peak).toBeLessThan(0.63)
})
