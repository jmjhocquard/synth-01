import { MAX_PARTS } from '../../dsp/score.ts'
import { paramById } from '../../spec/instrument.ts'

/** Where the notes of a keyboard go. Several that fit the same note make a layer, ranges beside each other a split. */
export interface Route {
  id: number
  /** Id of the device; empty for any. */
  device: string
  /** 1 to 16; 0 for any. */
  channel: number
  lo: number
  hi: number
  /** Softest and hardest touch it answers to, 1 to 127. */
  soft: number
  hard: number
  /** Seat of the instrument; -1 for the one in focus. */
  to: number
  transpose: number
}
export const SOURCES = ['cc', 'cc14', 'nrpn', 'note', 'pressure', 'bend'] as const
export type Source = (typeof SOURCES)[number]
export const HOWS = ['absolute', 'twos', 'offset', 'sign', 'toggle', 'momentary'] as const
export type How = (typeof HOWS)[number]
export const CURVES = ['soft', 'linear', 'hard'] as const
/** One knob, slider, button or pad of a device, and what it moves. */
export interface Mapping {
  device: string
  channel: number
  source: Source
  number: number
  /** A control, `macro:0` to `macro:3`, or a deed: `do:play`. */
  to: string
  how: How
  /** Where the control stands at the two ends of the way, 0 to 1. From above till turns it round. */
  from: number
  till: number
  curve: (typeof CURVES)[number]
  /** Waits until the knob passes the place where the control stands, so that it does not jump. */
  pickup: boolean
}
export const DEEDS = {
  play: 'Play or stop', stop: 'Stop', record: 'Record', panic: 'Stop all sound', hold: 'Hold', tap: 'Tap the tempo',
  'next-pattern': 'Next pattern', 'previous-pattern': 'Previous pattern', 'next-sound': 'Next sound', 'previous-sound': 'Previous sound', 'next-instrument': 'Next instrument', 'previous-instrument': 'Previous instrument',
} as const
export type Deed = keyof typeof DEEDS
export interface Device { id: string; name: string; maker: string; /** It listens, as an output of the computer. */ out?: boolean }
export interface MidiConfig {
  /** Id of the only device listened to; empty for all. */
  device: string
  channel: number
  /** `lo` and `hi`: the softest and hardest touch this keyboard really sends. */
  velocity: { curve: 'soft' | 'linear' | 'hard' | 'own' | 'fixed'; gamma: number; lo: number; hi: number; fixed: number }
  routes: Route[]
  mappings: Mapping[]
  mpe: { on: boolean; zone: 'lower' | 'upper'; members: number; range: number }
  /** Whether start, continue, stop and position are obeyed. `from`: the device whose clock sets the tempo; empty for none. */
  clock: { transport: boolean; from: string }
  out: { device: string; channel: number; notes: boolean; clock: boolean }
  /** Devices met before, so that one can be found again when the browser gives it another id. */
  devices: Device[]
}
export const newConfig = (): MidiConfig => ({
  device: '', channel: 0, velocity: { curve: 'linear', gamma: 1, lo: 1, hi: 127, fixed: 100 }, routes: [], mappings: [],
  mpe: { on: false, zone: 'lower', members: 15, range: 48 }, clock: { transport: true, from: '' }, out: { device: '', channel: 1, notes: false, clock: false }, devices: [],
})
export const route = (x: Partial<Route>): Route => ({ id: 0, device: '', channel: 0, lo: 0, hi: 127, soft: 1, hard: 127, to: -1, transpose: 0, ...x })
export const mapping = (x: Partial<Mapping>): Mapping => ({ device: '', channel: 0, source: 'cc', number: 0, to: '', how: 'absolute', from: 0, till: 1, curve: 'linear', pickup: false, ...x })

/** The highest number each source has. The last eight controllers are messages about the channel itself. */
const TOP: Record<Source, number> = { cc: 119, cc14: 31, nrpn: 16382, note: 127, pressure: 0, bend: 0 }
const deedOf = (to: string): Deed | null => (to.startsWith('do:') && Object.hasOwn(DEEDS, to.slice(3)) ? (to.slice(3) as Deed) : null)
export { deedOf }
const canReach = (to: string) => /^macro:[0-3]$/.test(to) || paramById.has(to) || deedOf(to) !== null
const MOST = 256

type Loose = Record<string, unknown>
const obj = (x: unknown): Loose => (typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Loose) : {})
const list = (x: unknown): Loose[] => (Array.isArray(x) ? x.slice(0, MOST).filter((o) => typeof o === 'object' && o !== null).map(obj) : [])
const num = (x: unknown, def: number, lo: number, hi: number) => (typeof x === 'number' && x >= lo && x <= hi ? x : def)
const int = (x: unknown, def: number, lo: number, hi: number) => Math.round(num(x, def, lo, hi))
const text = (x: unknown) => (typeof x === 'string' ? x.slice(0, 200) : '')
const flag = (x: unknown, def: boolean) => (typeof x === 'boolean' ? x : def)
const one = <T extends string>(x: unknown, of: readonly T[], def: T): T => (of.includes(x as T) ? (x as T) : def)
/** A pair of ends, or the whole way when they are the wrong way round. */
const ends = (a: unknown, b: unknown, lo: number, hi: number) => { const x = int(a, lo, lo, hi), y = int(b, hi, lo, hi); return x < y ? [x, y] : [lo, hi] }

/** Takes over whatever makes sense in settings that came from a file, another version or a damaged store. Never throws. */
export function cleanConfig(x: unknown): MidiConfig {
  const def = newConfig(), o = obj(x), v = obj(o.velocity), m = obj(o.mpe), c = obj(o.clock), out = obj(o.out)
  const [lo, hi] = ends(v.lo, v.hi, 1, 127), routes: Route[] = [], mappings: Mapping[] = [], devices: Device[] = []
  for (const r of list(o.routes)) {
    const n = route({ id: int(r.id, 0, 0, 1e6), device: text(r.device), channel: int(r.channel, 0, 0, 16), lo: int(r.lo, 0, 0, 127), hi: int(r.hi, 127, 0, 127), soft: int(r.soft, 1, 1, 127), hard: int(r.hard, 127, 1, 127), to: int(r.to, -2, -1, MAX_PARTS - 1), transpose: int(r.transpose, 0, -48, 48) })
    if (n.lo > n.hi || n.soft > n.hard || (r.to !== undefined && n.to === -2)) continue
    if (n.to === -2) n.to = -1
    if (!n.id || routes.some((q) => q.id === n.id)) n.id = Math.max(0, ...routes.map((q) => q.id)) + 1
    routes.push(n)
  }
  for (const r of list(o.mappings)) {
    const source = one(r.source, SOURCES, 'cc'), number = int(r.number, source === 'pressure' || source === 'bend' ? 0 : -1, 0, TOP[source]), to = text(r.to)
    if (number < 0 || !canReach(to)) continue
    mappings.push(mapping({ device: text(r.device), channel: int(r.channel, 0, 0, 16), source, number, to, how: one(r.how, HOWS, 'absolute'), from: num(r.from, 0, 0, 1), till: num(r.till, 1, 0, 1), curve: one(r.curve, CURVES, 'linear'), pickup: flag(r.pickup, false) }))
  }
  for (const d of list(o.devices)) if (text(d.id) && !devices.some((q) => q.id === d.id)) devices.push({ id: text(d.id), name: text(d.name), maker: text(d.maker), ...(d.out === true ? { out: true } : {}) })
  return {
    device: text(o.device), channel: int(o.channel, 0, 0, 16), routes, mappings, devices,
    velocity: { curve: one(v.curve, ['soft', 'linear', 'hard', 'own', 'fixed'], def.velocity.curve), gamma: num(v.gamma, 1, 0.25, 4), lo, hi, fixed: int(v.fixed, 100, 1, 127) },
    mpe: { on: flag(m.on, false), zone: one(m.zone, ['lower', 'upper'], 'lower'), members: int(m.members, 15, 1, 15), range: int(m.range, 48, 1, 96) },
    clock: { transport: flag(c.transport, true), from: text(c.from) },
    out: { device: text(out.device), channel: int(out.channel, 1, 1, 16), notes: flag(out.notes, false), clock: flag(out.clock, false) },
  }
}
const FORMAT = 'synth-01-midi'
export const configToFile = (c: MidiConfig) => JSON.stringify({ format: FORMAT, version: 1, ...c }, null, 1)
export function configFromFile(s: string): MidiConfig {
  let o: Loose = {}
  try { o = obj(JSON.parse(s)) } catch { /* said below */ }
  if (o.format !== FORMAT) throw new Error('This file does not hold MIDI settings of SYNTH-01.')
  if (typeof o.version === 'number' && o.version > 1) throw new Error('These MIDI settings come from a newer version of SYNTH-01.')
  return cleanConfig(o)
}
/** Puts a learned controller in the place of whatever moved the same thing, and of whatever it moved itself. */
export function withLearned(c: MidiConfig, x: Pick<Mapping, 'source' | 'number'>, to: string): MidiConfig {
  return { ...c, mappings: [...c.mappings.filter((m) => m.to !== to && !(m.source === x.source && m.number === x.number && !m.device && !m.channel)), mapping({ ...x, to })] }
}
const alike = (a: Device, b: Device) => a.name === b.name && (a.maker === b.maker || !b.maker) && !a.out === !b.out
/** The same settings with other devices in them. */
const moved = (c: MidiConfig, now: ReadonlyMap<string, string>): MidiConfig => {
  const id = (x: string) => now.get(x) ?? x
  return {
    ...c, device: id(c.device), routes: c.routes.map((r) => ({ ...r, device: id(r.device) })), // The same object where nothing changes: a button that is held is known by it.
    mappings: c.mappings.map((m) => (id(m.device) === m.device ? m : { ...m, device: id(m.device) })),
    clock: { ...c.clock, from: id(c.clock.from) }, out: { ...c.out, device: id(c.out.device) },
  }
}
/** Every device that settings name, as an input or as an output. */
export const chosen = (c: MidiConfig) => [...new Set([c.device, c.clock.from, c.out.device, ...c.routes.map((r) => r.device), ...c.mappings.map((m) => m.device)])].filter(Boolean)
/**
 * Settings from a file, which may come from another computer: there the same device has another id. Each one is looked for by its name among the
 * devices `known` here, those plugged in first, and moved over when there is only one it can be.
 */
export function bringIn(file: MidiConfig, known: readonly Device[], here: ReadonlySet<string>): MidiConfig {
  const used = new Set(chosen(file)), now = new Map<string, string>()
  for (const d of file.devices) {
    if (!used.has(d.id) || known.some((k) => k.id === d.id) || file.devices.filter((x) => used.has(x.id) && alike(x, d)).length > 1) continue
    const may = known.filter((k) => alike(k, d)), near = may.filter((k) => here.has(k.id)), is = near.length ? near : may
    if (is.length === 1) now.set(d.id, is[0].id)
  }
  const c = moved(file, now)
  return { ...c, devices: [...file.devices.filter((d) => !now.has(d.id) && !known.some((k) => k.id === d.id)), ...known].slice(-MOST) }
}
/** What stands for a device that came back under another id moves over to it, when there is only one it can be. New devices are noted down. */
export function adopt(c: MidiConfig, present: readonly Device[]): MidiConfig {
  const here = new Set(present.map((d) => d.id))
  const gone = c.devices.filter((d) => !here.has(d.id)), fresh = present.filter((d) => !c.devices.some((k) => k.id === d.id))
  if (!fresh.length) return c
  const now = new Map<string, string>()
  for (const d of gone) {
    const may = fresh.filter((x) => alike(x, d))
    if (may.length === 1 && gone.filter((x) => alike(x, d)).length === 1) now.set(d.id, may[0].id)
  }
  return { ...moved(c, now), devices: [...c.devices.filter((d) => !now.has(d.id)), ...fresh].slice(-MOST) }
}
