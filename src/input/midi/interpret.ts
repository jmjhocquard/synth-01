import { type Deed, type How, type Mapping, type MidiConfig, type Route, type Source, deedOf } from './config.ts'

/** What one finger does to its own note: bend in semitones, pressure 0 to 1, slide -1 to 1. */
export interface Touch { bend?: number; pressure?: number; slide?: number }
/** What the messages come to. A `source` names one press, so that its end always finds it. `to` is a seat, or -1 for the instrument in focus. */
export interface Hands {
  on(source: string, note: number, velocity: number, to: number, touch?: Touch): void
  off(source: string): void
  /** The finger has gone, and a pedal keeps the note. */
  rest(source: string): void
  /** Ends a note without its release. */
  cut(source: string): void
  touch(source: string, touch: Touch): void
  bend(value: number, to: number): void
  wheel(value: number, to: number): void
  /** A volume fader, an expression pedal (0 to 1) or a pan knob (-1 to 1) that nothing is assigned to. `line`: where it comes from. */
  ride(line: string, what: Ride, value: number, to: number): void
  /** They are back where they do nothing, for the lines whose names begin like this. `to`: one instrument only. */
  unride(line: string, to?: number): void
  /** The bend range, in semitones. */
  range(semitones: number, to: number): void
  /** Lets go of what was kept without a finger or a pedal, among the presses whose names begin like this. `cut`: without their release. */
  drop(prefix: string, cut: boolean): void
  set(to: string, value: number): void
  read(to: string): number
  deed(deed: Deed): void
  /** `to`: every instrument the line plays. */
  program(n: number, to: readonly number[]): void
  /** `at`: a place in the song, in sixteenths. */
  transport(kind: 'start' | 'continue' | 'stop' | 'position', device: string, at?: number): void
  clock(device: string, time: number): void
  /** What waits for a controller, if anything does. */
  learning(): string | null
  learned(source: { source: Source; number: number }): void
  /** What was learned last turns out to be a knob without an end, of this kind. */
  endless(number: number, how: How): void
}

/** What works without an assignment beside wheel and pedals. Handled like a mixer, never written into the project. */
export type Ride = 'volume' | 'expression' | 'pan'
export const RIDES: Readonly<Record<number, Ride>> = { 7: 'volume', 10: 'pan', 11: 'expression' }

interface Key { channel: number; note: number; sources: string[]; down: boolean; sostenuto: boolean }
interface Line {
  sustain: boolean; sostenuto: boolean; soft: boolean; bend: number; wheel: number; pressure: number; slide: number
  /** Volume, pan or expression came on this channel. */
  rode: boolean
  /** The parameter that data entry sets: registered, not registered, or none. */
  kind: '' | 'rpn' | 'nrpn'; msb: number; lsb: number; /** Its value, once a message has said it. */ data: number; range: number
  /** Coarse halves of the controllers of 14 bits, and which of them have sent a fine half. */
  coarse: number[]; fine: boolean[]
}
interface Port { lines: Line[]; keys: Map<number, Key>; lower: number; upper: number; pads: Set<number> }
/** What is known of a controller between two messages. */
interface Way { last: number; place: number; seen: number; caught: boolean; down: boolean }

const NONE = 127
const line = (): Line => ({ sustain: false, sostenuto: false, soft: false, bend: 0, wheel: 0, pressure: 0, slide: 0, rode: false, kind: '', msb: NONE, lsb: NONE, data: Number.NaN, range: 0, coarse: Array(32).fill(0), fine: Array(32).fill(false) })
const SOFT = 0.7
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
/** Never learned by moving them: the wheel, the three pedals and the halves of a parameter number. */
const SHY = new Set([1, 64, 66, 67, 98, 99, 100, 101])

/** Reads the bytes of every device. It knows neither the browser nor the instrument, and it always lets go. */
export class Interpreter {
  private ports = new Map<string, Port>()
  private ways = new WeakMap<Mapping, Way>()
  /** Controllers that are pressed, and on which device. */
  private pressed = new Map<Mapping, string>()
  private mpe: MidiConfig['mpe'] | null = null
  /** The controller just learned, while it may still turn out to have no end. `was`: where its control stood. */
  private fresh: { device: string; channel: number; cc: number; to: string; raw: number; at: number; was: number; how: How | ''; left: number } | null = null
  private hands: Hands
  private config: () => MidiConfig
  constructor(hands: Hands, config: () => MidiConfig) { this.hands = hands; this.config = config }

  receive(device: string, d: ArrayLike<number>, time: number) {
    const s = d[0], hands = this.hands
    if (s === undefined || s < 0x80) return
    if (s >= 0xf0) {
      if (s === 0xf8) hands.clock(device, time)
      else if (s === 0xfa) hands.transport('start', device)
      else if (s === 0xfb) hands.transport('continue', device)
      else if (s === 0xfc) hands.transport('stop', device)
      else if (s === 0xf2 && d[1] < 128 && d[2] < 128) hands.transport('position', device, d[1] | (d[2] << 7))
      return
    }
    const what = s & 0xf0, channel = s & 15, a = d[1], b = d[2], short = what === 0xc0 || what === 0xd0
    if (!(a < 128) || (!short && !(b < 128))) return
    const c = this.config(), port = this.port(device)
    // The first or last channel speaks for the others of its zone, so whoever listens to it hears them all.
    const speaker = this.speaker(port, channel), off = what === 0x80 || (what === 0x90 && b === 0)
    if (c.channel && c.channel !== speaker + 1 && !off) return
    const x: Line = port.lines[channel]
    switch (what) {
      case 0x90: if (off) this.up(device, port, channel, a); else this.down(device, port, channel, a, b); break
      case 0x80: this.up(device, port, channel, a); break
      case 0xa0:
        if (this.move(device, channel, 'pressure', 0, b / 127)) break
        for (const k of port.keys.get((channel << 7) | a)?.sources ?? []) hands.touch(k, { pressure: b / 127 })
        break
      case 0xd0:
        if (speaker !== channel) { x.pressure = a / 127; this.touch(port, channel, { pressure: x.pressure }) } else this.move(device, channel, 'pressure', 0, a / 127)
        break
      case 0xc0: { const to: number[] = []; this.toAll(device, speaker, (n) => to.push(n)); hands.program(a, to); break }
      case 0xe0: {
        const v = ((b << 7) | a) - 8192
        if (speaker !== channel) { x.bend = v < 0 ? v / 8192 : v / 8191; this.touch(port, channel, { bend: x.bend * this.range(port, channel) }); break }
        if (this.move(device, channel, 'bend', 0, (v + 8192) / 16383, v === 0)) break
        x.bend = v < 0 ? v / 8192 : v / 8191
        this.toAll(device, channel, (to) => hands.bend(x.bend, to))
        break
      }
      case 0xb0: this.controller(device, port, channel, a, b, time)
    }
  }
  /** Lets go of everything a device holds, or of everything. A device that `stays` keeps the zones and ranges it has set up. */
  release(device?: string, stays = false) {
    for (const [id, port] of this.ports) if (device === undefined || id === device) {
      for (const k of port.keys.values()) for (const s of k.sources) this.hands.off(s)
      port.lines.forEach((x, n) => { if (x.bend && this.speaker(port, n) === n) this.toAll(id, n, (to) => this.hands.bend(0, to)) })
      if (port.lines.some((x) => x.rode)) { this.hands.unride(`${id}:`); for (const x of port.lines) x.rode = false }
      if (!stays) { this.ports.delete(id); continue }
      port.keys.clear(); port.pads.clear()
      for (const x of port.lines) Object.assign(x, { sustain: false, sostenuto: false, soft: false, bend: 0, pressure: 0, slide: 0 })
    }
    for (const [m, by] of this.pressed) if (device === undefined || by === device) this.let(m)
  }
  /** Lets go of buttons whose assignment has been changed or removed while they were held. */
  home() { const { mappings } = this.config(); for (const m of [...this.pressed.keys()]) if (!mappings.includes(m)) this.let(m) }
  /** After a change of the rows: an instrument that a line no longer plays gets its wheels back in the middle. */
  rerouted(was: readonly Route[]) {
    const reach = (routes: readonly Route[], id: string, n: number) => (routes.length ? routes.filter((r) => this.fits(r, id, n)).map((r) => r.to) : [-1])
    for (const [id, port] of this.ports) port.lines.forEach((x, n) => {
      if ((!x.bend && !x.wheel && !x.rode) || this.speaker(port, n) !== n) return
      const now = new Set(reach(this.config().routes, id, n))
      for (const to of new Set(reach(was, id, n))) if (!now.has(to)) { if (x.bend) this.hands.bend(0, to); if (x.wheel) this.hands.wheel(0, to); if (x.rode) this.hands.unride(`${id}:${n}:`, to) }
    })
  }
  private let(m: Mapping) {
    const w = this.ways.get(m)
    this.pressed.delete(m)
    if (w) w.down = false
    if (m.how === 'momentary' && !deedOf(m.to)) this.hands.set(m.to, m.from)
  }

  private port(device: string): Port {
    const { mpe } = this.config()
    let p = this.ports.get(device)
    // Another setting made by hand replaces what the devices have set up by themselves.
    const set = (q: Port) => { q.lower = mpe.on && mpe.zone === 'lower' ? mpe.members : 0; q.upper = mpe.on && mpe.zone === 'upper' ? mpe.members : 0; for (const x of q.lines) x.range = 0 }
    if (mpe !== this.mpe) { this.mpe = mpe; for (const q of this.ports.values()) set(q) }
    if (!p) { p = { lines: Array.from({ length: 16 }, line), keys: new Map(), lower: 0, upper: 0, pads: new Set() }; set(p); this.ports.set(device, p) }
    return p
  }
  /** The channel that speaks for this one: another one inside a zone with a voice for every finger, or itself. */
  private speaker(p: Port, channel: number) { return channel >= 1 && channel <= p.lower ? 0 : channel <= 14 && channel >= 15 - p.upper ? 15 : channel }
  private range(p: Port, channel: number) { return p.lines[channel].range || p.lines[this.speaker(p, channel)].range || this.config().mpe.range }
  private touch(p: Port, channel: number, t: Touch) { for (const k of p.keys.values()) if (k.channel === channel) for (const s of k.sources) this.hands.touch(s, t) }

  private fits = (r: Route | Mapping, device: string, channel: number) => (!r.device || r.device === device) && (!r.channel || r.channel === channel + 1)
  /** Every instrument that a line plays, once each. */
  private toAll(device: string, channel: number, f: (to: number) => void) {
    const { routes } = this.config()
    if (!routes.length) return f(-1)
    for (const to of new Set(routes.filter((r) => this.fits(r, device, channel)).map((r) => r.to))) f(to)
  }
  private velocity(raw: number, soft: boolean) {
    const v = this.config().velocity
    const x = v.curve === 'fixed' ? v.fixed / 127 : v.lo === 1 && v.hi === 127 ? raw / 127 : clamp((raw - v.lo) / (v.hi - v.lo), 0, 1)
    const bent = v.curve === 'soft' ? Math.sqrt(x) : v.curve === 'hard' ? x * x : v.curve === 'own' ? x ** v.gamma : x
    return Math.max(0.02, bent * (soft ? SOFT : 1))
  }

  private down(device: string, p: Port, channel: number, note: number, raw: number) {
    const id = (channel << 7) | note, aim = this.hands.learning(), speaker = this.speaker(p, channel)
    if (aim && deedOf(aim)) { p.pads.add(id); return this.hands.learned({ source: 'note', number: note }) }
    if (this.move(device, speaker, 'note', note, raw / 127, false, true)) { p.pads.add(id); return }
    const x = p.lines[channel], { routes } = this.config(), name = `midi:${device}:${channel}:${note}`, before = p.keys.get(id), sources: string[] = []
    const vel = this.velocity(raw, x.soft || p.lines[speaker].soft)
    const touch = speaker === channel ? undefined : { bend: x.bend * this.range(p, channel), pressure: x.pressure, slide: x.slide }
    const strike = (source: string, n: number, to: number) => { sources.push(source); this.hands.on(source, n, vel, to, touch) }
    if (!routes.length) strike(name, note, -1)
    else for (const r of routes) {
      const n = note + r.transpose
      if (this.fits(r, device, speaker) && note >= r.lo && note <= r.hi && raw >= r.soft && raw <= r.hard && n >= 0 && n < 128) strike(`${name}:${r.id}`, n, r.to)
    }
    for (const s of before?.sources ?? []) if (!sources.includes(s)) this.hands.off(s)
    if (sources.length) p.keys.set(id, { channel, note, sources, down: true, sostenuto: !!before?.sostenuto }); else p.keys.delete(id)
  }
  private up(device: string, p: Port, channel: number, note: number) {
    const id = (channel << 7) | note, k = p.keys.get(id)
    if (p.pads.delete(id)) return void this.move(device, this.speaker(p, channel), 'note', note, 0)
    if (!k?.down) return
    k.down = false
    if (this.kept(p, k)) for (const s of k.sources) this.hands.rest(s)
    else this.end(p, id, k)
  }
  private kept(p: Port, k: Key) { return k.sostenuto || p.lines[k.channel].sustain || p.lines[this.speaker(p, k.channel)].sustain }
  private end(p: Port, id: number, k: Key) { p.keys.delete(id); for (const s of k.sources) this.hands.off(s) }
  /** Ends what no finger and no pedal keeps any more. */
  private settle(p: Port) { for (const [id, k] of p.keys) if (!k.down && !this.kept(p, k)) this.end(p, id, k) }

  private controller(device: string, p: Port, channel: number, cc: number, v: number, time: number) {
    const x = p.lines[channel], speaker = this.speaker(p, channel), on = v >= 64, hands = this.hands
    // The keys this channel speaks for.
    const mine = () => [...p.keys].filter(([, k]) => k.channel === channel || this.speaker(p, k.channel) === channel)
    switch (cc) {
      case 64: x.sustain = on; return this.settle(p)
      case 66:
        // Only the moment it goes down counts: a pedal that sends its whole way says so again and again.
        if (on === x.sostenuto) return
        x.sostenuto = on
        for (const [, k] of mine()) k.sostenuto = on && k.down
        return this.settle(p)
      case 67: x.soft = on; return
      case 98: case 99: x.kind = 'nrpn'; if (cc === 99) x.msb = v; else x.lsb = v; x.data = Number.NaN; return
      case 100: case 101: x.kind = 'rpn'; if (cc === 101) x.msb = v; else x.lsb = v; x.data = Number.NaN; return
      case 120: for (const [id, k] of mine()) { p.keys.delete(id); for (const s of k.sources) hands.cut(s) } return this.unhold(device, p, channel, true)
      case 121:
        Object.assign(x, { sustain: false, sostenuto: false, soft: false, pressure: 0, slide: 0, bend: 0, wheel: 0, kind: '', msb: NONE, lsb: NONE })
        for (const [, k] of mine()) k.sostenuto = false
        this.settle(p)
        if (speaker !== channel) return this.touch(p, channel, { bend: 0, pressure: 0, slide: 0 })
        if (x.rode) { x.rode = false; hands.unride(`${device}:${channel}:`) }
        return this.toAll(device, channel, (to) => { hands.bend(0, to); hands.wheel(0, to) })
    }
    // From 123 on every message also asks for all notes off.
    if (cc >= 123) { for (const [, k] of mine()) this.up(device, p, k.channel, k.note); return this.unhold(device, p, channel, false) }
    if (cc === 122) return
    if (cc === 6 || cc === 38 || cc === 96 || cc === 97) { if (x.kind) return this.entry(device, p, channel, cc, v) }
    if (speaker !== channel && cc === 74) { x.slide = v < 64 ? (v - 64) / 64 : (v - 64) / 63; return this.touch(p, channel, { slide: x.slide }) }
    const aim = hands.learning()
    if (aim && !SHY.has(cc)) {
      this.fresh = deedOf(aim) ? null : { device, channel, cc, to: aim, raw: v, at: time, was: hands.read(aim), how: '', left: 24 }
      return hands.learned({ source: 'cc', number: cc })
    }
    if (this.fresh?.cc === cc && this.fresh.device === device && this.fresh.channel === channel) this.endless(this.fresh, v, time)
    // The fine half of a knob of 14 bits: its coarse half repeats itself as well, and is no knob without an end.
    if (this.fresh && cc === this.fresh.cc + 32) this.fresh = null
    let used = false
    if (cc < 32) {
      x.coarse[cc] = v
      if (this.wanted(device, speaker, 'cc14', cc)) { used = true; if (!x.fine[cc]) this.move(device, speaker, 'cc14', cc, (v << 7) / 16383) }
    } else if (cc < 64 && this.wanted(device, speaker, 'cc14', cc - 32)) {
      used = x.fine[cc - 32] = true
      this.move(device, speaker, 'cc14', cc - 32, ((x.coarse[cc - 32] << 7) | v) / 16383)
    }
    if (this.move(device, speaker, 'cc', cc, v / 127, false, false, v) || used) return
    if (cc === 1) { x.wheel = v / 127; this.toAll(device, speaker, (to) => hands.wheel(x.wheel, to)) }
    const ride = RIDES[cc]
    // 64 is the middle of a pan knob, and both of its ends are reached.
    if (ride) { p.lines[speaker].rode = true; this.toAll(device, speaker, (to) => hands.ride(`${device}:${speaker}:`, ride, cc !== 10 ? v / 127 : v < 64 ? (v - 64) / 64 : (v - 64) / 63, to)) }
  }
  /**
   * A knob without an end says the same again and again while it turns one way, which one with ends never does: 1 or 127, or 65 or 63. So it is known after
   * two clicks, and its control goes back to where it stood. A button says the same too, but no finger is that quick. The other direction tells two kinds apart.
   */
  private endless(f: NonNullable<typeof this.fresh>, v: number, time: number) {
    const again = v === f.raw && time - f.at < 150, was = f.how
    f.raw = v
    f.at = time
    if (!f.how) {
      if (--f.left < 0) { this.fresh = null; return }
      if (!again) return
      f.how = v <= 8 && v > 0 ? 'twos' : v >= 120 ? 'twos' : v >= 56 && v <= 72 && v !== 64 ? 'offset' : ''
      if (!f.how) { this.fresh = null; return }
      this.hands.set(f.to, f.was)
    } else if ((was === 'twos' && v > 64 && v <= 72) || (was === 'offset' && v > 0 && v <= 8)) { f.how = 'sign'; this.fresh = null }
    else if ((was === 'twos' && v >= 120) || (was === 'offset' && v < 64 && v >= 56)) this.fresh = null
    if (f.how !== was) this.hands.endless(f.cc, f.how as How)
  }
  /** What Hold keeps has no key any more, but came from a channel all the same. */
  private unhold(device: string, p: Port, channel: number, cut: boolean) { for (let n = 0; n < 16; n++) if (n === channel || this.speaker(p, n) === channel) this.hands.drop(`midi:${device}:${n}:`, cut) }
  /** Data entry: sets the parameter whose number came before. */
  private entry(device: string, p: Port, channel: number, cc: number, v: number) {
    const x = p.lines[channel], number = (x.msb << 7) | x.lsb
    if (number === 16383) return
    const step = cc === 96 ? 128 : cc === 97 ? -128 : 0
    if (x.kind === 'nrpn') {
      if (this.hands.learning()) return this.hands.learned({ source: 'nrpn', number })
      // One step more or less begins where the control stands.
      const from = () => { const m = this.config().mappings.find((q) => q.source === 'nrpn' && q.number === number && this.fits(q, device, this.speaker(p, channel))); return m && !deedOf(m.to) ? Math.round(clamp(this.back(m), 0, 1) * 16383) : 0 }
      x.data = step ? clamp((x.data >= 0 ? x.data : from()) + Math.sign(step), 0, 16383) : cc === 6 ? v << 7 : (x.data & ~127) | v
      this.move(device, this.speaker(p, channel), 'nrpn', number, x.data / 16383)
      return
    }
    if (cc === 38) return
    const own = this.speaker(p, channel) !== channel
    const now = () => (number === 0 ? (own ? this.range(p, channel) : Math.round(this.hands.read('control.bend') * 12)) : number === 6 ? (channel ? p.upper : p.lower) : 0)
    x.data = clamp(step ? (x.data >= 0 ? x.data : now() << 7) + step : v << 7, 0, 16383)
    const n = x.data >> 7
    if (number === 0) { if (!own) this.toAll(device, channel, (to) => this.hands.range(Math.min(12, n), to)); else for (let k = 0; k < 16; k++) if (this.speaker(p, k) === this.speaker(p, channel)) p.lines[k].range = Math.min(96, n) }
    // A device that gives every finger a channel says so itself, and how many.
    if (number === 6 && channel === 0) { p.lower = Math.min(15, n); p.upper = Math.min(p.upper, 14 - p.lower) }
    if (number === 6 && channel === 15) { p.upper = Math.min(15, n); p.lower = Math.min(p.lower, 14 - p.upper) }
    p.lower = Math.max(0, p.lower); p.upper = Math.max(0, p.upper)
  }

  private wanted(device: string, channel: number, source: Source, number: number) { return this.config().mappings.some((m) => m.source === source && m.number === number && this.fits(m, device, channel)) }
  /** Moves whatever a controller is assigned to. False when it is assigned to nothing. `middle`: exactly halfway, which no number of 7 or 14 bits says. */
  private move(device: string, channel: number, source: Source, number: number, value: number, middle = false, struck = false, raw = 0): boolean {
    // A key that is struck presses a little by itself. That is not what the player means.
    if (source === 'pressure' && this.hands.learning()) { if (value > 0.3) this.hands.learned({ source, number }); return true }
    const { mappings } = this.config()
    let any = false
    for (const m of mappings) if (m.source === source && m.number === number && this.fits(m, device, channel)) { any = true; this.go(m, device, middle ? 0.5 : value, struck, raw) }
    return any
  }
  /** Where a controller would have to be for its control to stand where it does. */
  private back(m: Mapping) { const x = m.till === m.from ? 0 : (this.hands.read(m.to) - m.from) / (m.till - m.from); return m.curve === 'soft' ? x * x : m.curve === 'hard' ? Math.sqrt(Math.max(0, x)) : x }
  private go(m: Mapping, device: string, value: number, struck: boolean, raw: number) {
    const hands = this.hands
    let w = this.ways.get(m)
    if (!w) {
      w = { last: Number.NaN, place: 0, seen: Number.NaN, caught: false, down: false }
      this.ways.set(m, w)
    }
    const press = struck || value >= 0.5, first = press && !w.down, deed = deedOf(m.to)
    w.down = press
    if (press) this.pressed.set(m, device); else this.pressed.delete(m)
    if (deed) { if (first) hands.deed(deed); return }
    if (m.how === 'toggle') { if (first) { const at = hands.read(m.to); hands.set(m.to, Math.abs(at - m.till) < Math.abs(at - m.from) ? m.from : m.till) } return }
    if (m.how === 'momentary') return hands.set(m.to, press ? m.till : m.from)
    const at = hands.read(m.to)
    if (m.how !== 'absolute') {
      const by = m.how === 'twos' ? (raw < 64 ? raw : raw - 128) : m.how === 'offset' ? raw - 64 : raw < 64 ? raw : 64 - raw
      // A control with few places reads back as one of them, so the way in between is kept here.
      const from = at === w.seen ? w.place : at
      w.place = clamp(from + (by / 127) * (m.till - m.from), Math.min(m.from, m.till), Math.max(m.from, m.till))
      hands.set(m.to, w.place)
      w.seen = hands.read(m.to)
      return
    }
    const v = m.from + (m.till - m.from) * (m.curve === 'soft' ? Math.sqrt(value) : m.curve === 'hard' ? value * value : value), last = w.last
    w.last = v
    if (m.pickup) {
      // A control beyond the range of this controller is met at the end of the range.
      const aim = clamp(at, Math.min(m.from, m.till), Math.max(m.from, m.till))
      if (w.caught && Math.abs(at - w.seen) > 1e-6) w.caught = false
      if (!w.caught && !(Math.abs(v - aim) < 0.02 || (last <= aim && v >= aim) || (last >= aim && v <= aim))) return
      w.caught = true
    }
    hands.set(m.to, v)
    w.seen = hands.read(m.to)
  }
}
