import { describe, expect, it } from 'vitest'
import { checkConnection } from '../../src/patch/rules.ts'
import { INPUTS, OUTPUTS } from '../../src/spec/instrument.ts'
import { distance, play, sceneFor } from './panel.ts'

const FX = { 'drive.on': 1, 'phaser.on': 1, 'chorus.on': 1, 'delay.on': 1, 'reverb.on': 1 }
describe('every input jack is wired to the sound', () => {
  it.each(INPUTS.map((i) => [i.id]))('%s', (id) => {
    const [m, k] = id.split('.')
    const need: Record<string, number> = { 'oscA.fm': 0.6, 'oscA.pwm': 0.8, 'oscB.fm': 0.6, 'oscB.scan': 0.8, 'filter.env': 0.6, 'util.a': 1, 'util.b': 1 }
    const base = m === 'mixer' ? { p: { [id]: 0.8, 'sampler.sample': 1 } } : m === 'noise' ? sceneFor('noise.slew') : m === 'env1' ? sceneFor('env1.attack') : sceneFor(`${m}.level`)
    const scene = { ...base, p: { 'lfo1.rate': 9, 'lfo2.rate': 7, 'lfo2.shape': 3, ...base.p, ...(id in need ? { [id]: need[id] } : {}), ...(k === 'pwm' ? { 'oscA.wave': 3 } : {}), ...(m in { drive: 1, phaser: 1, chorus: 1, delay: 1, reverb: 1 } ? FX : {}) } }
    // A cable that repeats the built-in connection would prove nothing.
    const own = INPUTS.find((i) => i.id === id)!.normal
    const from = ['noise.out', 'oscB.out', 'lfo2.out', 'control.clock', 'lfo1.out'].find((o) => o !== own && checkConnection(o, id, []).ok)!
    expect(from).toBeDefined()
    expect(distance(play(scene), play(scene, {}, `${from}>${id}`))).toBeGreaterThan(0.02)
  })
})
describe('every output jack carries its signal', () => {
  it.each(OUTPUTS.map((o) => [o.id]))('%s', (id) => {
    const o = OUTPUTS.find((x) => x.id === id)!, [m] = id.split('.')
    const to = o.type === 'audio' ? (['drive', 'phaser', 'chorus', 'delay'].includes(m) ? 'master.in' : m === 'reverb' ? 'drive.in' : m === 'grains' ? 'mixer.noise' : m === 'mixer' || m === 'filter' || m === 'vca' ? 'vca.am' : 'mixer.grains') : 'filter.cv'
    const scene = { p: { 'mixer.a': 0.3, 'mixer.b': 0.3, 'filter.cutoff': 900, 'sampler.sample': 1, 'grains.density': 40, 'lfo1.rate': 7, 'lfo2.rate': 9, ...(to === 'mixer.grains' ? { 'mixer.grains': 0.8 } : {}), ...(to === 'mixer.noise' ? { 'mixer.noise': 0.8 } : {}), ...(to === 'master.in' || to === 'drive.in' ? FX : {}) }, wheel: 0.8, notes: [[64, 0]] as [number, number][] }
    expect(distance(play(scene), play(scene, {}, `${id}>${to}`))).toBeGreaterThan(0.02)
  })
})
