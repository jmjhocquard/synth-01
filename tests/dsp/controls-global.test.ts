import { describe, expect, it } from 'vitest'
import { PARAMS, moduleById } from '../../src/spec/instrument.ts'
import { distance, loud, play, sceneFor, settings } from './panel.ts'

/** Every control on the panel must be heard: no two of its settings may sound the same. */
describe('all modulation, arpeggiator, effect and output controls change the sound', () => {
  it.each(PARAMS.filter((p) => moduleById.get(p.module)!.domain === 'global').map((p) => [p.id]))('%s', (id) => {
    const s = sceneFor(id), v = settings(id), out = v.map((x) => play(s, { [id]: x }))
    expect(Math.max(...out.map(loud)), 'the scene is audible').toBeGreaterThan(0.003)
    for (let i = 0; i < v.length; i++) for (let k = i + 1; k < v.length; k++) expect(distance(out[i], out[k]), `${v[i]} against ${v[k]}`).toBeGreaterThan(0.02)
  })
})
