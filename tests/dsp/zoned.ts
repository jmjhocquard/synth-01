/** Instruments with zones, for the tests. */
import { copies } from '../../src/dsp/copies.ts'
import type { Rack } from '../../src/dsp/rack.ts'
import { USER_SAMPLE } from '../../src/dsp/samples.ts'
import type { Played, Sound, ZoneSet } from '../../src/dsp/zones.ts'
import type { Project } from '../../src/project/schema.ts'
import type { Choice } from '../../src/sampling/zone.ts'
import { rig } from './rigs.ts'

export const HZ = 261.6255653
export const wave = (n: number, f: (i: number) => number) => Float32Array.from({ length: n }, (_, i) => f(i))
export const sine = (n: number, hz = HZ, rate = 48000, amp = 0.5) => wave(n, (i) => amp * Math.sin((2 * Math.PI * hz * i) / rate))
export const sound = (data: Float32Array, id = 0, rate = 48000): Sound => ({ id, rate, levels: copies(data) })
export const zone = (s: Sound, more: Partial<Played> = {}): Played => ({ id: s.id, sound: s.id, from: 0, to: s.levels[0].length, lo: 0, hi: 127, root: 60, tune: 0, gain: 0, pan: 0, fadeIn: 0, fadeOut: 0, reverse: false, whole: false, ...more })
export const set = (sounds: Sound[], zones = sounds.map((s) => zone(s)), pick: Choice = 'turn'): ZoneSet => ({ pick, zones, sounds })
export const ONLY = { 'mixer.a': 0, 'mixer.sampler': 1, 'sampler.sample': USER_SAMPLE, 'sampler.level': 1 }
export const GRAINS = { 'mixer.a': 0, 'mixer.grains': 1, 'sampler.sample': USER_SAMPLE }
export function zoned(z: ZoneSet, params: Record<string, number> = {}, cables = '', edit: (p: Project) => void = () => {}, rate?: number): Rack {
  const r = rig({ ...ONLY, ...params }, cables, edit, rate)
  r.setSample(0, z, true)
  return r
}
