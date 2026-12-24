import { builtinSample } from '../../src/dsp/samples.ts'
import type { Cable } from '../../src/patch/rules.ts'
import { mustParam } from '../../src/spec/instrument.ts'
import { PLAIN, RATE, rig, rms, run } from './util.ts'

const wire = (s: string): Cable[] => s.split(' ').filter(Boolean).map((w, i) => { const [from, to] = w.split('>'); return { id: `${i}`, from, to, amount: 1, color: 0 } })
interface Scene { p?: Record<string, number>; w?: string; notes?: [number, number][]; vel?: number; bend?: number; wheel?: number; late?: [number, number]; seconds?: number; hold?: number }
/** Plays a short phrase: notes together, one optional late note, then the release. */
export function play(s: Scene, set: Record<string, number> = {}, extra = '') {
  const params: Record<string, number> = { ...PLAIN, ...s.p, ...set }
  const extraTo = wire(extra).map((c) => c.to)
  const r = rig((p) => { p.parts[0].cables = [...wire(s.w ?? '').filter((c) => !extraTo.includes(c.to)), ...wire(extra)] }, params)
  if ((params['mixer.sampler'] ?? 0) + (params['mixer.grains'] ?? 0) > 0 || `${s.w} ${extra}`.match(/sampler\.out|grains\.out/)) r.setSample(0, builtinSample(params['sampler.sample'] ?? 0), true)
  const part = r.parts[0]
  part.bend = s.bend ?? 0
  part.wheel = s.wheel ?? 0
  const notes = s.notes ?? [[60, 0]]
  for (const [n] of notes) part.noteOn(n, s.vel ?? 0.7, 0)
  const a = run(r, 0.22)
  if (s.late) part.noteOn(s.late[0], 0.7, 0)
  const b = run(r, s.hold ?? 0.2)
  for (const [n] of notes) part.noteOff(n, 0)
  if (s.late) part.noteOff(s.late[0], 0)
  const c = run(r, s.seconds ?? 0.2)
  const join = (k: 'l' | 'r') => Float32Array.from([...a[k], ...b[k], ...c[k]])
  return { l: join('l'), r: join('r') }
}
/** How different two renders are, relative to their level. 0 is identical, about 1.4 unrelated. */
export function distance(x: ReturnType<typeof play>, y: ReturnType<typeof play>) {
  let most = 0
  for (const k of ['l', 'r'] as const) {
    const d = new Float32Array(x[k].length)
    for (let i = 0; i < d.length; i++) d[i] = x[k][i] - y[k][i]
    most = Math.max(most, rms(d) / Math.max(1e-6, (rms(x[k]) + rms(y[k])) / 2))
  }
  return most
}
export const loud = (x: ReturnType<typeof play>) => Math.max(rms(x.l), rms(x.r))
const CHORD: [number, number][] = [[60, 0], [64, 0], [67, 0]]

/** A situation in which each control ought to be heard. */
export function sceneFor(id: string): Scene {
  const [m, k] = id.split('.')
  switch (m) {
    case 'oscA': return { p: { 'mixer.a': k === 'sub' ? 0 : 0.7, 'mixer.sub': k === 'sub' ? 0.8 : 0, ...(k === 'width' || k === 'pwm' ? { 'oscA.wave': 3 } : {}), 'lfo1.rate': 6 } }
    case 'oscB': return { p: { 'mixer.a': 0, 'mixer.b': 0.8, 'lfo2.rate': 6, ...(k === 'sync' ? { 'oscB.tune': 7 } : {}) }, w: k === 'fm' ? 'oscA.out>oscB.fm' : '' }
    case 'noise': return k === 'slew' ? { p: { 'filter.cutoff': 900 }, w: 'noise.hold>filter.cv lfo1.out>noise.trig', } : { p: { 'mixer.a': 0, 'mixer.noise': 0.8 } }
    case 'sampler': return { p: { 'mixer.a': 0, 'mixer.sampler': 0.8, 'sampler.length': k === 'mode' ? 0.02 : 0.12, 'sampler.sample': k === 'sample' ? 0 : 1 } }
    case 'grains': return { p: { 'mixer.a': 0, 'mixer.grains': 0.9, 'sampler.sample': 1, 'grains.density': 40, 'grains.size': 0.06 }, notes: CHORD }
    case 'mixer': return { p: { 'mixer.a': k === 'a' ? 0 : 0.2, 'sampler.sample': 1, 'grains.density': 40 } }
    case 'filter': return { p: { 'filter.cutoff': 700, 'env1.decay': 0.1, 'env1.sustain': 0.4, ...(k === 'mode' ? { 'filter.res': 0.3 } : {}) }, notes: [[72, 0]] }
    case 'env1': return { p: { 'filter.cutoff': 300, 'filter.env': 0.8, 'env2.release': 0.5, 'env1.attack': 0.01, 'env1.decay': 0.1, 'env1.sustain': 0.4 } }
    case 'env2': return { p: { 'env2.attack': 0.01, 'env2.decay': 0.1, 'env2.sustain': 0.4 } }
    case 'vca': return { vel: 0.3, notes: CHORD }
    case 'lfo1': case 'lfo2': return { p: { [`${m}.rate`]: 6 }, w: `${m}.out>vca.am`, seconds: 0.6 }
    case 'util': return { p: { 'filter.cutoff': 800, 'lfo1.rate': 7 }, w: 'util.sum>filter.cv' }
    case 'control': return k === 'mode' ? { notes: CHORD, late: [72, 0], p: { 'env2.decay': 0.1, 'env2.sustain': 0.3 } } : k === 'glide' ? { p: { 'control.mode': 1 }, late: [72, 0] } : k === 'detune' ? { p: { 'control.mode': 3 } } : { bend: 1 }
    case 'arp': return { p: k === 'on' ? {} : { 'arp.on': 1, 'env2.decay': 0.1 }, notes: [[64, 0], [60, 0], [67, 0]], hold: k === 'rate' || k === 'octaves' ? 1.7 : 0.5, seconds: 0.05 }
    case 'master': return {}
    default: return { p: k === 'on' ? {} : { [`${m}.on`]: 1 }, notes: CHORD, seconds: 0.8 }
  }
}
/** Values worth comparing: every option of a switch, or both ends and the middle of a knob. */
export function settings(id: string): number[] {
  const p = mustParam(id)
  // Lengths beyond the phrase would all sound the same.
  if (id === 'sampler.length') return [0.01, 0.03, 0.08]
  if (p.options || p.id === 'arp.octaves') return Array.from({ length: p.max - p.min + 1 }, (_, i) => p.min + i)
  if (p.curve === 'exp') return [p.min, Math.sqrt(p.min * p.max), p.max]
  return [p.min, p.curve === 'int' ? Math.round((p.min + p.max) / 2) : (p.min + p.max) / 2, p.max]
}
export { RATE }
