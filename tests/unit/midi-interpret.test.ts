import { beforeEach, describe, expect, it } from 'vitest'
import { type Mapping, type MidiConfig, adopt, cleanConfig, configFromFile, configToFile, mapping, newConfig, route, withLearned } from '../../src/input/midi/config.ts'
import { type Hands, Interpreter } from '../../src/input/midi/interpret.ts'

const ON = 0x90, OFF = 0x80, CC = 0xb0, KEY = 0xa0, PRESS = 0xd0, BEND = 0xe0
let said: string[], config: MidiConfig, place: Record<string, number>, learning: boolean, aim: string, learned: unknown[], steps: number
const r = (v: number) => Math.round(v * 1000) / 1000
let midi: Interpreter
beforeEach(() => {
  said = []; config = newConfig(); place = {}; learning = false; learned = []; steps = 0; aim = 'a'
  const hands: Hands = {
    on: (source, note, vel, to, touch) => said.push(`on ${source} ${note} ${r(vel)}${to < 0 ? '' : ` to ${to}`}${touch ? ` ${JSON.stringify(touch)}` : ''}`),
    off: (source) => said.push(`off ${source}`),
    rest: (source) => said.push(`rest ${source}`),
    cut: (source) => said.push(`cut ${source}`),
    touch: (source, t) => said.push(`touch ${source} ${JSON.stringify(t, (_, v) => (typeof v === 'number' ? r(v) : v))}`),
    bend: (v, to) => said.push(`bend ${r(v)}${to < 0 ? '' : ` to ${to}`}`),
    wheel: (v, to) => said.push(`wheel ${r(v)}${to < 0 ? '' : ` to ${to}`}`),
    range: (st, to) => said.push(`range ${st}${to < 0 ? '' : ` to ${to}`}`),
    ride: (line, what, v, to) => said.push(`ride ${line} ${what} ${r(v)}${to < 0 ? '' : ` to ${to}`}`),
    unride: (line, to) => said.push(`unride ${line}${to === undefined ? '' : ` to ${to}`}`),
    // As the store does it: the assignment is another object from then on.
    endless: (number, how) => { config = { ...config, mappings: config.mappings.map((m) => (m.number === number ? { ...m, how } : m)) }; said.push(`endless ${number} ${how}`) },
    drop: (prefix, cut) => said.push(`drop ${prefix}${cut ? ' at once' : ''}`),
    // Some controls have a few places only, and read back as one of them.
    set: (to, v) => { place[to] = steps ? Math.round(v * steps) / steps : v; said.push(`set ${to} ${r(place[to])}`) },
    read: (to) => place[to] ?? 0,
    deed: (d) => said.push(`deed ${d}`),
    program: (n, to) => said.push(`program ${n}${to[0] === -1 ? '' : ` to ${to}`}`),
    transport: (kind, _, at) => said.push(at === undefined ? kind : `${kind} ${at}`),
    clock: () => said.push('clock'),
    learning: () => (learning ? aim : null),
    learned: (s) => { learned.push(s); learning = false },
  }
  midi = new Interpreter(hands, () => config)
})
const send = (...m: number[]) => midi.receive('k', m, 0)
const map = (x: Partial<Mapping>) => { config = { ...config, mappings: [...config.mappings, mapping(x)] } }
const take = () => said.splice(0)

describe('notes and pedals', () => {
  it('plays, lets go, and takes a silent note on for a release', () => {
    send(ON | 2, 60, 127); send(ON | 2, 62, 64); send(ON | 2, 60, 0); send(OFF | 2, 62, 9)
    expect(take()).toEqual(['on midi:k:2:60 60 1', 'on midi:k:2:62 62 0.504', 'off midi:k:2:60', 'off midi:k:2:62'])
  })
  it('sostenuto keeps only the keys that were down when it was pressed', () => {
    send(ON, 60, 127); send(CC, 66, 127); send(ON, 64, 127); take()
    send(OFF, 60, 0); send(OFF, 64, 0)
    expect(take()).toEqual(['rest midi:k:0:60', 'off midi:k:0:64'])
    send(CC, 66, 0)
    expect(take()).toEqual(['off midi:k:0:60'])
  })
  it('two pedals share a key: it ends when the last of them comes up', () => {
    send(ON, 60, 127); send(CC, 66, 127); send(CC, 64, 127); send(OFF, 60, 0); take()
    send(CC, 66, 0)
    expect(take()).toEqual([])
    send(CC, 64, 0)
    expect(take()).toEqual(['off midi:k:0:60'])
  })
  it('the soft pedal makes new notes softer and leaves the others', () => {
    send(CC, 67, 127); send(ON, 60, 127); send(CC, 67, 0); send(ON, 62, 127)
    expect(take()).toEqual(['on midi:k:0:60 60 0.7', 'on midi:k:0:62 62 1'])
  })
  it('all notes off honours the pedal, all sound off does not, and both leave other lines alone', () => {
    send(ON, 60, 127); send(ON | 1, 61, 127); send(CC, 64, 127); take()
    send(CC, 123, 0)
    expect(take()).toEqual(['rest midi:k:0:60', 'drop midi:k:0:'])
    send(CC, 120, 0)
    expect(take()).toEqual(['cut midi:k:0:60', 'drop midi:k:0: at once'])
    send(OFF | 1, 61, 0)
    expect(take()).toEqual(['off midi:k:1:61'])
  })
  it('reset controllers centres bend and wheel and lifts the pedals', () => {
    send(ON, 60, 127); send(CC, 64, 127); send(OFF, 60, 0); send(BEND, 127, 127); send(CC, 1, 127); take()
    send(CC, 121, 0)
    expect(take().sort()).toEqual(['bend 0', 'off midi:k:0:60', 'wheel 0'])
  })
  it('letting go of a device ends what it holds and centres its bend', () => {
    send(ON, 60, 127); send(CC, 64, 127); send(OFF, 60, 0); send(BEND, 0, 0); midi.receive('other', [ON, 60, 127], 0); take()
    midi.release('k')
    expect(take().sort()).toEqual(['bend 0', 'off midi:k:0:60'])
    midi.release()
    expect(take()).toEqual(['off midi:other:0:60'])
  })
})
describe('velocity', () => {
  it('stays as it is by default, and follows curve, range and a fixed value', () => {
    const at = (v: number) => { send(ON, 60, v); send(OFF, 60, 0); return Number(take()[0].split(' ')[3]) }
    expect([at(1), at(64), at(127)]).toEqual([0.02, 0.504, 1])
    config = { ...config, velocity: { ...config.velocity, curve: 'soft' } }
    expect(at(64)).toBeGreaterThan(0.6)
    config = { ...config, velocity: { ...config.velocity, curve: 'hard' } }
    expect(at(64)).toBeLessThan(0.35)
    config = { ...config, velocity: { ...config.velocity, curve: 'linear', lo: 20, hi: 100 } }
    expect([at(10), at(100), at(127)]).toEqual([0.02, 1, 1])
    config = { ...config, velocity: { ...config.velocity, curve: 'fixed', fixed: 100 } }
    expect(at(3)).toBe(0.787)
  })
})
describe('routes', () => {
  it('split and layer, and a key ends where it began', () => {
    config = { ...config, routes: [route({ id: 1, hi: 59, to: 0 }), route({ id: 2, lo: 60, to: 1, transpose: -12 }), route({ id: 3, lo: 72, to: 2 })] }
    send(ON, 50, 127); send(ON, 72, 127)
    expect(take()).toEqual(['on midi:k:0:50:1 50 1 to 0', 'on midi:k:0:72:2 60 1 to 1', 'on midi:k:0:72:3 72 1 to 2'])
    config = { ...config, routes: [] }
    send(OFF, 72, 0); send(OFF, 50, 0)
    expect(take()).toEqual(['off midi:k:0:72:2', 'off midi:k:0:72:3', 'off midi:k:0:50:1'])
  })
  it('by device, channel and force; a note that would leave the keyboard is not played', () => {
    config = { ...config, routes: [route({ id: 1, device: 'k', channel: 3, soft: 100, to: 4 }), route({ id: 2, device: 'k', channel: 3, hard: 99, to: 5, transpose: 24 })] }
    send(ON, 60, 127); send(ON | 2, 60, 100); send(ON | 2, 61, 99); send(ON | 2, 120, 9); midi.receive('x', [ON | 2, 60, 100], 0)
    expect(take()).toEqual(['on midi:k:2:60:1 60 0.787 to 4', 'on midi:k:2:61:2 85 0.78 to 5'])
  })
  it('bend and wheel go to every instrument the line plays, once each', () => {
    config = { ...config, routes: [route({ id: 1, hi: 59, to: 0 }), route({ id: 2, lo: 60, to: 1 }), route({ id: 3, to: 1 })] }
    send(BEND, 127, 127); send(CC, 1, 127)
    expect(take()).toEqual(['bend 1 to 0', 'bend 1 to 1', 'wheel 1 to 0', 'wheel 1 to 1'])
  })
  it('hears one channel when asked to, but always lets go', () => {
    send(ON | 1, 60, 127); config = { ...config, channel: 3 }; take()
    send(ON | 1, 62, 127); send(CC | 1, 1, 9); send(OFF | 1, 60, 0); send(ON | 2, 64, 127)
    expect(take()).toEqual(['off midi:k:1:60', 'on midi:k:2:64 64 1'])
  })
})
describe('registered and other parameters', () => {
  it('sets the bend range, and nothing after the null parameter', () => {
    send(CC, 101, 0); send(CC, 100, 0); send(CC, 6, 7); send(CC, 38, 0); send(CC, 96, 0); send(CC, 97, 0); send(CC, 6, 99)
    expect(take()).toEqual(['range 7', 'range 8', 'range 7', 'range 12'])
    send(CC, 101, 127); send(CC, 100, 127); send(CC, 6, 2)
    expect(take()).toEqual([])
  })
  it('moves a control by NRPN in 14 bits, and data entry alone is a controller like any other', () => {
    map({ source: 'nrpn', number: 130, to: 'a' }); map({ source: 'cc', number: 6, to: 'b' })
    send(CC, 6, 127)
    send(CC, 99, 1); send(CC, 98, 2); send(CC, 6, 64); send(CC, 38, 0)
    expect(take()).toEqual(['set b 1', 'set a 0.5', 'set a 0.5'])
  })
  it('14-bit controllers wait for the fine half once the device has sent one', () => {
    map({ source: 'cc14', number: 20, to: 'a' })
    send(CC, 20, 127); send(CC, 52, 127); send(CC, 20, 0); send(CC, 52, 1)
    expect(take()).toEqual(['set a 0.992', 'set a 1', 'set a 0'])
    expect(place.a).toBeCloseTo(1 / 16383, 7)
  })
})
describe('mappings', () => {
  it('range, direction, curve, device and channel', () => {
    map({ number: 21, to: 'a', from: 0.8, till: 0.2 }); map({ number: 22, to: 'b', curve: 'hard' }); map({ number: 23, to: 'c', device: 'x' }); map({ number: 24, to: 'd', channel: 5 })
    send(CC, 21, 0); send(CC, 21, 127); send(CC, 22, 64); send(CC, 23, 9); send(CC, 24, 9); send(CC | 4, 24, 127)
    expect(take()).toEqual(['set a 0.8', 'set a 0.2', 'set b 0.254', 'set d 1'])
  })
  it('one controller may move several things', () => {
    map({ number: 21, to: 'a' }); map({ number: 21, to: 'b' })
    send(CC, 21, 127)
    expect(take()).toEqual(['set a 1', 'set b 1'])
  })
  it.each([['twos', 1, 127], ['offset', 65, 63], ['sign', 1, 65]] as const)('endless knobs (%s) turn from where the control stands and stop at the ends', (how, up, down) => {
    map({ number: 21, to: 'a', how }); place.a = 0.5
    send(CC, 21, up); send(CC, 21, up); send(CC, 21, down)
    expect(place.a).toBeCloseTo(0.5 + 1 / 127, 6)
    for (let i = 0; i < 200; i++) send(CC, 21, down)
    expect(place.a).toBe(0)
  })
  it('an endless knob gets through a control with few places', () => {
    map({ number: 21, to: 'a', how: 'twos' }); steps = 3
    for (let i = 0; i < 127; i++) send(CC, 21, 1)
    expect(place.a).toBe(1)
  })
  it('a button turns something on and off, or only while it is held', () => {
    map({ number: 21, to: 'a', how: 'toggle' }); map({ number: 22, to: 'b', how: 'momentary' })
    send(CC, 21, 127); send(CC, 21, 0); send(CC, 21, 127); send(CC, 22, 127); send(CC, 22, 0)
    expect(take()).toEqual(['set a 1', 'set a 0', 'set b 1', 'set b 0'])
  })
  it('pickup waits until the knob passes the control, and again when that was moved elsewhere', () => {
    map({ number: 21, to: 'a', pickup: true }); place.a = 0.5
    send(CC, 21, 10); send(CC, 21, 30)
    expect(take()).toEqual([])
    send(CC, 21, 80); send(CC, 21, 90)
    expect(take()).toEqual(['set a 0.63', 'set a 0.709'])
    place.a = 0.1
    send(CC, 21, 91)
    expect(take()).toEqual([])
    send(CC, 21, 5)
    expect(take()).toEqual(['set a 0.039'])
  })
  it('pads do deeds once for each press, and then make no note', () => {
    map({ source: 'note', number: 36, to: 'do:play' }); map({ number: 40, to: 'do:next-pattern' })
    send(ON, 36, 90); send(OFF, 36, 0); send(CC, 40, 127); send(CC, 40, 127); send(CC, 40, 0); send(CC, 40, 127)
    expect(take()).toEqual(['deed play', 'deed next-pattern', 'deed next-pattern'])
  })
  it('the bend stick and pressure can move a control instead', () => {
    map({ source: 'bend', to: 'a' }); map({ source: 'pressure', to: 'b' })
    send(BEND, 0, 64); send(PRESS, 127); send(KEY, 60, 0)
    expect(take()).toEqual(['set a 0.5', 'set b 1', 'set b 0'])
  })
  it('learns what is moved, but not wheel, pedals, data entry or channel messages by accident', () => {
    learning = true
    for (const cc of [1, 64, 66, 67, 98, 99, 100, 101, 120, 121, 123]) send(CC, cc, cc >= 120 ? 0 : 1)
    expect(learned).toEqual([])
    send(CC, 101, 0); send(CC, 100, 0); send(CC, 6, 5)
    expect(learned).toEqual([])
    send(CC | 1, 99, 1); send(CC | 1, 98, 1); send(CC | 1, 6, 5)
    expect(learned).toEqual([{ source: 'nrpn', number: 129 }])
    learning = true; send(CC, 21, 64)
    learning = true; send(PRESS, 64)
    expect(learned.slice(1)).toEqual([{ source: 'cc', number: 21 }, { source: 'pressure', number: 0 }])
  })
  it('a key is learned for a deed only, and plays otherwise', () => {
    learning = true
    send(ON, 36, 90); send(OFF, 36, 0)
    expect([learned, take().length]).toEqual([[], 2])
    aim = 'do:record'
    send(ON, 36, 90); send(OFF, 36, 0)
    expect([learned, take()]).toEqual([[{ source: 'note', number: 36 }], []])
  })
  it('learning a second time replaces what stood in the way, on both sides', () => {
    let c = withLearned(newConfig(), { source: 'cc', number: 21 }, 'a')
    c = withLearned(c, { source: 'cc', number: 22 }, 'a')
    c = withLearned(c, { source: 'cc', number: 22 }, 'b')
    expect(c.mappings.map((m) => [m.number, m.to])).toEqual([[22, 'b']])
  })
})
describe('a voice for every finger (MPE)', () => {
  beforeEach(() => { config = { ...config, mpe: { ...config.mpe, on: true } } })
  it('bends, presses and slides one note and not its neighbour', () => {
    send(BEND | 1, 0, 64); send(ON | 1, 60, 127); send(ON | 2, 64, 127); take()
    send(BEND | 1, 127, 127); send(PRESS | 2, 127); send(CC | 1, 74, 127)
    expect(take()).toEqual(['touch midi:k:1:60 {"bend":48}', 'touch midi:k:2:64 {"pressure":1}', 'touch midi:k:1:60 {"slide":1}'])
  })
  it('a note begins with the bend its channel had already', () => {
    send(BEND | 1, 0, 0); send(ON | 1, 60, 127)
    expect(take()).toEqual(['on midi:k:1:60 60 1 {"bend":-48,"pressure":0,"slide":0}'])
  })
  it('the first channel speaks for all: bend, wheel and pedal', () => {
    send(ON | 3, 60, 127); send(CC, 64, 127); send(OFF | 3, 60, 0); send(BEND, 127, 127); send(CC, 1, 127)
    expect(take().slice(1)).toEqual(['rest midi:k:3:60', 'bend 1', 'wheel 1'])
    send(CC, 64, 0)
    expect(take()).toEqual(['off midi:k:3:60'])
  })
  it('the device sets it up by itself, with its own range', () => {
    config = { ...config, mpe: { ...config.mpe, on: false } }
    send(CC, 101, 0); send(CC, 100, 6); send(CC, 6, 5)
    send(CC | 1, 101, 0); send(CC | 1, 100, 0); send(CC | 1, 6, 24); take()
    send(ON | 5, 60, 127); send(ON | 6, 61, 127); take()
    send(BEND | 5, 127, 127); send(BEND | 6, 127, 127)
    expect(take()).toEqual(['touch midi:k:5:60 {"bend":24}', 'bend 1'])
    send(CC, 6, 0); take()
    send(BEND | 5, 0, 64)
    expect(take()).toEqual(['bend 0'])
  })
  it('without it, pressure on one key reaches that key only', () => {
    config = { ...config, mpe: { ...config.mpe, on: false } }
    send(ON, 60, 127); send(ON, 64, 127); take()
    send(KEY, 64, 127); send(KEY, 70, 127); send(PRESS, 127)
    expect(take()).toEqual(['touch midi:k:0:64 {"pressure":1}'])
  })
})
describe('transport and rubbish', () => {
  it('passes on start, continue, stop, position and clock', () => {
    for (const s of [0xfa, 0xfb, 0xfc, 0xf8]) send(s)
    send(0xf2, 4, 1)
    expect(take()).toEqual(['start', 'continue', 'stop', 'clock', 'position 132'])
  })
  it('survives anything', () => {
    map({ number: 21, to: 'a', how: 'twos' }); map({ source: 'cc14', number: 5, to: 'b', pickup: true })
    config = { ...config, routes: [route({ id: 1 })] }
    let seed = 7
    const any = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n }
    for (let i = 0; i < 20000; i++) midi.receive(any(2) ? 'k' : 'j', Array.from({ length: any(5) }, () => any(256)), i)
    midi.release()
    const on = new Set<string>()
    for (const s of take()) { const [what, source] = s.split(' '); if (what === 'on') on.add(source); else if (what === 'off' || what === 'cut') on.delete(source); expect(s).not.toContain('NaN') }
    expect([...on]).toEqual([])
  })
})
describe('what is kept of it', () => {
  it('comes back from a file as it was', () => {
    const c = { ...newConfig(), routes: [route({ id: 4, to: 2 })], mappings: [mapping({ number: 7, to: 'filter.cutoff', how: 'twos' })] }
    expect(configFromFile(configToFile(c))).toEqual(c)
  })
  it('drops what is broken and keeps the rest', () => {
    const c = cleanConfig({ velocity: { curve: 'odd', gamma: 99, lo: 90, hi: 20 }, routes: [{ to: 99 }, null, { lo: 80, hi: 20 }], mappings: [{ to: 'filter.cutoff', number: 21 }, { to: 'nothing.such', number: 3 }, { to: 'do:magic', number: 3 }, { to: 'macro:2', source: 'cc', number: 400 }, 7], mpe: { members: 40 }, out: 3, clock: null })
    expect(c.mappings.map((m) => m.to)).toEqual(['filter.cutoff'])
    expect(c.velocity).toEqual(newConfig().velocity)
    expect(c.mpe).toEqual(newConfig().mpe)
    for (const x of [null, 3, 'x', [], { routes: {} }]) expect(cleanConfig(x)).toEqual(newConfig())
    expect(() => configFromFile('{')).toThrow('MIDI')
    expect(() => configFromFile('{"format":"other"}')).toThrow('MIDI')
    expect(() => configFromFile('{"format":"synth-01-midi","version":9}')).toThrow('newer')
  })
  it('finds a device again under another id, but never guesses between two', () => {
    const c = { ...newConfig(), devices: [{ id: 'old', name: 'Keys', maker: 'M' }], routes: [route({ id: 1, device: 'old' })], mappings: [mapping({ device: 'old', number: 1, to: 'filter.res' })], out: { ...newConfig().out, device: 'old' } }
    const one = adopt(c, [{ id: 'new', name: 'Keys', maker: 'M' }, { id: 'z', name: 'Pads', maker: 'M' }])
    expect([one.routes[0].device, one.mappings[0].device, one.out.device]).toEqual(['new', 'new', 'new'])
    const two = adopt(c, [{ id: 'n1', name: 'Keys', maker: 'M' }, { id: 'n2', name: 'Keys', maker: 'M' }])
    expect(two.routes[0].device).toBe('old')
    expect(adopt(c, [{ id: 'old', name: 'Keys', maker: 'M' }]).routes[0].device).toBe('old')
  })
})

describe('what an independent review found before 2.4', () => {
  it('sostenuto takes the keys of the moment it goes down, however the pedal wavers, and a key struck again stays', () => {
    send(ON, 60, 127); send(CC, 66, 127); send(ON, 62, 127); send(CC, 66, 126); send(OFF, 62, 0); take()
    send(OFF, 60, 0); send(ON, 60, 127); send(OFF, 60, 0)
    expect(take().filter((x) => x.startsWith('off'))).toEqual([])
    send(CC, 66, 0)
    expect(take()).toEqual(['off midi:k:0:60'])
  })
  it('pickup finds a control that stands beyond the range of its knob', () => {
    map({ number: 21, to: 'a', from: 0.3, till: 0.7, pickup: true }); place.a = 0.9
    send(CC, 21, 10); send(CC, 21, 90)
    expect(take()).toEqual([])
    send(CC, 21, 127); send(CC, 21, 64)
    expect(take()).toEqual(['set a 0.7', 'set a 0.502'])
  })
  it('one step more or less begins where the control stands', () => {
    map({ source: 'nrpn', number: 130, to: 'a' }); place.a = 0.5; place['control.bend'] = 0.5
    send(CC, 99, 1); send(CC, 98, 2); send(CC, 96, 0)
    expect(place.a).toBeCloseTo(0.5, 3)
    take(); send(CC, 101, 0); send(CC, 100, 0); send(CC, 96, 0)
    expect(take()).toEqual(['range 7'])
  })
  it('a sound and a bend range go to the instruments the line plays', () => {
    config = { ...config, routes: [route({ id: 1, channel: 1, to: 0 }), route({ id: 2, channel: 2, to: 1 }), route({ id: 3, channel: 2, to: 4 })] }
    send(0xc0 | 1, 5); send(CC | 1, 101, 0); send(CC | 1, 100, 0); send(CC | 1, 6, 3)
    expect(take()).toEqual(['program 5 to 1,4', 'range 3 to 1', 'range 3 to 4'])
  })
  it('an instrument whose row goes while the wheels are turned gets them back in the middle', () => {
    const was = config.routes = [route({ id: 1, to: 0 }), route({ id: 2, to: 1 })]
    send(BEND, 127, 127); send(CC, 1, 127); take()
    config = { ...config, routes: [was[1]] }
    midi.rerouted(was)
    expect(take()).toEqual(['bend 0 to 0', 'wheel 0 to 0'])
  })
  it('zones a device has set up outlive another choice of device or channel', () => {
    send(CC, 101, 0); send(CC, 100, 6); send(CC, 6, 5); send(ON | 1, 60, 127); take()
    midi.release(undefined, true)
    expect(take()).toEqual(['off midi:k:1:60'])
    send(ON | 1, 60, 127); send(BEND | 1, 127, 127)
    expect(take().at(-1)).toMatch(/^touch midi:k:1:60/)
    midi.release('k'); send(ON | 1, 60, 127); send(BEND | 1, 127, 127)
    expect(take().at(-1)).toBe('bend 1')
  })
  it('does not learn the little pressure of a key that is struck', () => {
    learning = true
    send(PRESS, 3)
    expect([learned, take()]).toEqual([[], []])
  })
  it('a mapping stays the same object when another device appears', () => {
    map({ number: 21, to: 'a' }); config = { ...config, device: 'old', devices: [{ id: 'old', name: 'Keys', maker: '' }] }
    const now = adopt(config, [{ id: 'new', name: 'Keys', maker: '' }])
    expect([now.device, now.mappings[0] === config.mappings[0]]).toEqual(['new', true])
  })
})
describe('volume, pan and expression without an assignment', () => {
  it('ride on the instrument the line plays, and go back with reset controllers and with the device', () => {
    send(CC | 2, 7, 127); send(CC | 2, 11, 0); send(CC | 2, 10, 64); send(CC | 2, 10, 0); send(CC | 2, 10, 127)
    expect(take()).toEqual(['ride k:2: volume 1', 'ride k:2: expression 0', 'ride k:2: pan 0', 'ride k:2: pan -1', 'ride k:2: pan 1'])
    send(CC, 121, 0)
    expect(take()).toEqual(['bend 0', 'wheel 0'])
    send(CC | 2, 121, 0)
    expect(take()).toEqual(['unride k:2:', 'bend 0', 'wheel 0'])
    send(CC | 2, 7, 3); take()
    midi.release('k')
    expect(take()).toEqual(['unride k:'])
  })
  it('follow the rows, also when one of them goes', () => {
    const was = config.routes = [route({ id: 1, to: 0 }), route({ id: 2, to: 3 })]
    send(CC, 7, 0)
    expect(take()).toEqual(['ride k:0: volume 0 to 0', 'ride k:0: volume 0 to 3'])
    config = { ...config, routes: [was[1]] }
    midi.rerouted(was)
    expect(take()).toEqual(['unride k:0: to 0'])
  })
  it('an assignment of the same number wins, in 7 and in 14 bits, and only where it applies', () => {
    map({ number: 7, to: 'a', channel: 1 }); map({ source: 'cc14', number: 11, to: 'b' })
    send(CC, 7, 127); send(CC, 11, 127); send(CC, 43, 127); send(CC | 1, 7, 0)
    expect(take()).toEqual(['set a 1', 'set b 0.992', 'set b 1', 'ride k:1: volume 0'])
  })
  it('a finger of an MPE zone speaks for the zone', () => {
    config = { ...config, mpe: { ...config.mpe, on: true } }
    send(CC | 3, 7, 0); send(CC, 121, 0)
    expect(take().slice(0, 2)).toEqual(['ride k:0: volume 0', 'unride k:0:'])
  })
  it('bank select and the rest of what nothing answers to changes nothing', () => {
    for (let cc = 0; cc < 120; cc++) if (![1, 7, 10, 11, 64, 66, 67].includes(cc)) send(CC, cc, 99)
    expect(take()).toEqual([])
    send(CC, 0, 1); send(CC, 32, 1); send(0xc0, 5)
    expect(take()).toEqual(['program 5'])
  })
})
describe('a knob without an end is known by what it says', () => {
  // Turned to the right first, each of the three is understood from the start; the last one turned left first goes the wrong way until it turns back.
  /** Learns CC 21 for `a`, which stands in the middle, from the first of these values, and sends the rest. */
  const turn = (...v: [number, number][]) => {
    place.a = 0.5; aim = 'a'; learning = true
    v.forEach(([x, ms], i) => { midi.receive('k', [CC, 21, x], ms); if (!i) { map({ number: 21, to: 'a' }); learning = false } })
  }
  it.each([
    ['twos', [1, 1, 1, 127, 127], 0.5], ['twos', [127, 127, 126, 1, 1], 0.5 - 1 / 127], ['offset', [65, 65, 65, 63, 63], 0.5], ['offset', [63, 63, 63, 65, 65], 0.5],
    ['sign', [1, 1, 1, 65, 65], 0.5], ['sign', [65, 65, 65, 1, 1], 0.5],
  ] as const)('%s, from %j', (how, values, end) => {
    turn(...values.map((v, i) => [v, i * 20] as [number, number]))
    expect(config.mappings[0].how).toBe(how)
    expect(Math.abs(place.a - end)).toBeLessThan(4.5 / 127)
  })
  it('a control is back where it stood when the first clicks had looked like a knob at its end', () => {
    turn([1, 0], [2, 20], [2, 40])
    expect(config.mappings[0].how).toBe('twos')
    expect(place.a).toBeCloseTo(0.5 + 2 / 127, 6)
  })
  it.each([
    ['a knob with ends', [[1, 0], [2, 10], [3, 20], [4, 30], [3, 40], [2, 50]]], ['a button', [[127, 0], [0, 90], [127, 400], [0, 480]]], ['a button that only says when it is pressed', [[127, 0], [127, 300], [127, 700]]],
    ['a slider held in the middle', [[40, 0], [40, 10], [41, 20], [1, 30], [1, 40]]],
  ] as [string, [number, number][]][])('%s stays what it is', (_, v) => {
    turn(...v)
    expect(config.mappings[0].how).toBe('absolute')
  })
  it('the coarse half of a slider of 14 bits says the same again too, and is not taken for one', () => {
    place.a = 0.5; learning = true; midi.receive('k', [CC, 21, 1], 0); map({ number: 21, to: 'a' }); learning = false
    for (let i = 0; i < 9; i++) { midi.receive('k', [CC, 53, i * 9], i * 5); midi.receive('k', [CC, 21, 1], i * 5) }
    expect(config.mappings[0].how).toBe('absolute')
  })
})
