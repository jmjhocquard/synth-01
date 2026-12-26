import { hash01 } from '../dsp/math.ts'
import { type Cable, cleanCables } from '../patch/rules.ts'
import type { Sampling } from '../sampling/zone.ts'
import { PARAMS, paramById } from '../spec/instrument.ts'
import { fromNorm, isStepped, sanitize, toNorm } from '../spec/values.ts'

type Params = Record<string, number>
/** One knob that moves several controls, each between two places of its travel. `from` above `to` moves it the other way. */
export interface Macro { name: string; value: number; to: { param: string; from: number; to: number }[] }
/** A state of the sound that was put aside. `sound` is the sound it was made from. */
export interface Snap { name: string; sound: string; params: Params; cables: Cable[]; sampleKey: string | null; sampleName: string | null; sampling?: Sampling }
export const MACROS = 4
export const REACH = 8
export const SNAPS = 8

/** Every macro begins where the sound is, so turning one from zero never makes a jump. */
export function macrosFor(v: Params): Macro[] {
  const n = (id: string) => toNorm(paramById.get(id)!, v[id] ?? paramById.get(id)!.def)
  const up = (param: string, by: number, most = 1) => ({ param, from: n(param), to: Math.max(n(param), Math.min(most, n(param) + by)) })
  const open = n('filter.cutoff') > 0.85, wet = v['reverb.on'] > 0.5
  return [
    open ? { name: 'Darker', value: 0, to: [{ param: 'filter.cutoff', from: n('filter.cutoff'), to: 0.35 }] } : { name: 'Brighter', value: 0, to: [up('filter.cutoff', 0.35), up('filter.res', 0.15, 0.7)] },
    { name: 'Harder', value: 0, to: [...(v['drive.on'] > 0.5 ? [up('drive.amount', 0.4)] : []), up('filter.drive', 0.6)] },
    { name: 'Longer', value: 0, to: [up('env2.decay', 0.2), up('env2.release', 0.3)] },
    // A reverb that was off is switched on by the first bit of travel.
    { name: 'Further away', value: 0, to: [...(wet ? [] : [{ param: 'reverb.on', from: 0.49, to: 1 }]), { param: 'reverb.mix', from: wet ? n('reverb.mix') : 0, to: Math.min(1, (wet ? n('reverb.mix') : 0) + 0.45) }, up('reverb.size', 0.2)] },
  ]
}
/** Where a macro puts its controls. */
export const reached = (m: Pick<Macro, 'to'>, value: number): Params =>
  Object.fromEntries(m.to.flatMap((d) => { const p = paramById.get(d.param); return p ? [[d.param, sanitize(p, fromNorm(p, d.from + (d.to - d.from) * value))]] : [] }))
export const cleanMacros = (all?: readonly Macro[]): Macro[] | undefined =>
  all?.length === MACROS ? all.map((m) => ({ ...m, to: m.to.filter((d) => paramById.has(d.param)) })) : undefined

/** A state between two states of a sound. Knobs travel evenly over their own scale, switches change halfway, cables fade. */
export function between(a: { params: Params; cables: readonly Cable[] }, b: { params: Params; cables: readonly Cable[] }, t: number): { params: Params; cables: Cable[] } {
  if (t >= 1) return { params: { ...b.params }, cables: b.cables.map((c) => ({ ...c })) }
  const params: Params = {}
  for (const p of PARAMS) {
    const x = a.params[p.id] ?? p.def, y = b.params[p.id] ?? p.def
    params[p.id] = x === y ? x : isStepped(p) ? (t < 0.5 ? x : y) : sanitize(p, fromNorm(p, toNorm(p, x) + (toNorm(p, y) - toNorm(p, x)) * t))
  }
  // An input holds one plug. Where both states use the same input, one cable fades out and then the other one in.
  const cables = [...new Set([...a.cables, ...b.cables].map((c) => c.to))].flatMap((to) => {
    const x = a.cables.find((c) => c.to === to), y = b.cables.find((c) => c.to === to)
    if (x && y && x.from === y.from) return [{ ...x, amount: x.amount + (y.amount - x.amount) * t }]
    if (x && y) return [t < 0.5 ? { ...x, amount: x.amount * (1 - 2 * t) } : { ...y, amount: y.amount * (2 * t - 1) }]
    return [x ? { ...x, amount: x.amount * (1 - t) } : { ...y!, amount: y!.amount * t }]
  })
  return { params, cables: cleanCables(cables) }
}

/** Left alone by a variation: loudness, tuning, switches, wiring helpers, and which file is played. A wrong step there is never a happy accident. */
const FIXED = /^(master|mixer|arp|control|util)\.|\.(on|octave|tune|fine|sample|sync|level|mode|track)$/
/** Places on the knob a variation does not go beyond, unless the sound is there already: beyond them a note howls, comes too late or is not heard at all. */
const SAFE: [RegExp, number, number][] = [[/\.(res|feedback)$/, 0, 0.7], [/attack|\.pre$/, 0, 0.45], [/^filter\.cutoff$/, 0.4, 1], [/^env2\.decay$/, 0.3, 1], [/^sampler\.start$/, 0, 0.4], [/^sampler\.length$/, 0.35, 1], [/^grains\.(density|size)$/, 0.25, 1]]
/** Another sound close to this one. `amount` is how far each control may go. The same number gives the same sound. */
export function variation(v: Params, amount: number, seed: number, modules: readonly string[]): Params {
  const out = { ...v }
  PARAMS.forEach((p, i) => {
    if (!modules.includes(p.module) || FIXED.test(p.id)) return
    const roll = (k: number) => hash01(seed, i, k), now = v[p.id] ?? p.def
    if (isStepped(p)) { if (roll(1) < amount * 0.35) out[p.id] = p.min + Math.floor(roll(2) * (p.max - p.min + 1)); return }
    if (roll(1) > 0.35 + amount * 0.5) return
    // Two throws added together stay near the middle more often than one.
    const n = toNorm(p, now), to = n + (roll(2) + roll(3) - 1) * amount * 0.6
    const [least, most] = SAFE.find(([ids]) => ids.test(p.id))?.slice(1) as [number, number] | undefined ?? [0, 1]
    out[p.id] = sanitize(p, fromNorm(p, Math.max(Math.min(n, least), Math.min(Math.max(n, most), to))))
  })
  return out
}
