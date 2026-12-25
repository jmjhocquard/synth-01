import { expect, it } from 'vitest'
import { renderJob } from '../../src/audio/render.ts'
import { PRESETS } from '../../src/content/presets.ts'
import { newProject } from '../../src/project/schema.ts'
import { note } from './rigs.ts'

/** Every second sound, from `first`: a sound leans neither left nor right. */
export const middle = (first: 0 | 1) => it.each(PRESETS.filter((p, i) => i % 2 === first && !(p.params['mixer.sampler'] > 0 || p.params['mixer.grains'] > 0)).map((p) => [p.name, p] as const))('%s sits near the middle', (_, p) => {
  const q = newProject()
  Object.assign(q.parts[0].params, p.params)
  q.parts[0].cables = p.cables
  q.parts[0].patterns = [{ length: 32, lanes: [], notes: p.try.map((n, i) => note(p.params['arp.on'] ? 0 : (i * 6) % 24, 8, n)) }]
  const { l, r } = renderJob({ score: q, samples: [null, null, null, null], rate: 24000, loops: 1, solo: -1, tail: 1 })
  const e = (x: Float32Array) => x.reduce((s, v) => s + v * v, 0)
  expect(Math.abs(10 * Math.log10(e(l) / e(r)))).toBeLessThan(3)
})
