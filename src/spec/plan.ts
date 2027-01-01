/**
 * Where everything stands on the instrument. `instrument.ts` says what exists and in which order; the order of this file means nothing,
 * so a module can move without sending a stored cable to another jack. Millimetres, lower-left origin, x right, y away from the player.
 *
 * Front to rear: keys and steps on the deck; the two light rows, tone and motion below the sources that feed them; the dark row with
 * the glass, the effects and the output; and behind them the patch bay, so that a cable never hangs over a knob.
 */
import type { PortDef } from './types.ts'

const W = 636
/** Seam between two plates. */
export const SEAM = 1.6
export const MODULE_H = 60
const ROW = { tone: 3, source: 3 + MODULE_H + SEAM, rear: 3 + 2 * (MODULE_H + SEAM) } as const
/** The two lines of knobs in a module, and the middle of a slide. */
export const KNOB_Y = [38.4, 15.1] as const
export const FADER_Y = 28

const BAY_Y = ROW.rear + MODULE_H + SEAM
/** The patch bay: outputs behind, inputs in front, and between them the wires that are there before anyone plugs a cable. */
export const BAY = { x: 0, y: BAY_Y, w: W, h: 80, out: BAY_Y + 64.5, in: BAY_Y + 15.5, track: 3 } as const

export const BODY = {
  width: 648,
  cheek: 6,
  /** Horizontal playing deck: keyboard and sequencer strip. */
  deck: { w: W, d: 136, height: 36 },
  /** Panel in one plane with a slight rake, hinged at the rear edge of the deck. */
  panel: { w: W, h: BAY_Y + BAY.h + 3, rakeDeg: 7 },
  /** The visible glass. Its frame stands `bezel` round it on every side. */
  display: { x: 5, y: ROW.rear + 5, w: 232, h: 50, bezel: 5 },
} as const
/** The picture on the glass, six pixels to the millimetre. */
export const DISPLAY_W = BODY.display.w * 6, DISPLAY_H = BODY.display.h * 6

type Xy = readonly [number, number]
interface Place { x: number; y: number; w: number; at: Record<string, Xy> }
const [HI, LO] = KNOB_Y
const grid = (keys: string, w: number, pitch = 25): Record<string, Xy> => {
  const rows = keys.split('/').map((r) => r.trim().split(/\s+/))
  return Object.fromEntries(rows.flatMap((r, j) => r.map((k, i) => [k, [w / 2 + (i - (r.length - 1) / 2) * pitch, KNOB_Y[j]] as const])).filter(([k]) => k !== '.'))
}
const slides = (keys: string, w: number, pitch: number) => Object.fromEntries(keys.split(' ').map((k, i, all) => [k, [w / 2 + (i - (all.length - 1) / 2) * pitch, FADER_Y] as const]))
const adsr = (w: number) => slides('attack decay sustain release', w, 16.6)
/** What can be switched on as a whole has its slide in the upper right corner. */
const ON_Y = 52.6, onAt = (w: number) => [w - 10.5, ON_Y] as const
const fx = (keys: string, w: number, pitch = 25) => ({ ...grid(keys, w, pitch), on: onAt(w) })

const rows: [y: number, modules: [id: string, w: number, at: (w: number) => Record<string, Xy>][]][] = [
  [ROW.source, [
    ['control', 60, (w) => grid('mode glide / detune bend', w)],
    ['oscA', 108, (w) => grid('wave octave tune fine / width pwm fm sub', w)],
    ['oscB', 108, (w) => grid('table octave tune fine / position scan fm sync', w)],
    ['noise', 36, (w) => grid('color / slew', w)],
    ['sampler', 84, (w) => grid('sample mode tune / start length level', w)],
    ['grains', 84, (w) => grid('position size density / spray scatter tune', w)],
    ['mixer', 146.4, (w) => slides('a b sub noise sampler grains', w, 22)],
  ]],
  [ROW.tone, [
    // ENV and TRACK stand beside CUTOFF, because they move it: a bracket ties the three together.
    ['filter', 134.8, () => ({ cutoff: [27, 27.5], env: [61, HI], track: [61, LO], mode: [90, HI], res: [117, HI], drive: [117, LO] })],
    ['env1', 70.6, adsr],
    ['env2', 70.6, adsr],
    ['vca', 60, (w) => grid('level / velocity spread', w)],
    ['lfo1', 70, (w) => grid('shape rate / depth sync', w)],
    ['lfo2', 70, (w) => grid('shape rate / depth sync', w)],
    ['util', 64, (w) => grid('a b / offset', w)],
    ['arp', 84.8, (w) => ({ ...grid('mode rate / octaves gate', w, 31), on: onAt(w) })],
  ]],
]
const first = BODY.display.x + BODY.display.w + BODY.display.bezel + SEAM
rows.push([ROW.rear, [
  ['drive', 60, (w) => fx('amount tone / mix', w)],
  ['phaser', 60, (w) => fx('rate depth / feedback mix', w)],
  ['chorus', 60, (w) => fx('rate depth / mix', w)],
  ['delay', 84, (w) => fx('time feedback sync / tone mix', w)],
  ['reverb', 60, (w) => fx('size damp / pre mix', w)],
  ['master', W - first - 60 * 4 - 84 - SEAM * 5, (w) => ({ volume: [w / 2, 27.5] })],
]])

/**
 * The colour of a cap says what its knob does. Blue: how far something else moves the sound. Yellow: the one large knob of a plate.
 * Everything else is plain.
 */
export const CAP_MOD: ReadonlySet<string> = new Set(['oscA.pwm', 'oscA.fm', 'oscB.scan', 'oscB.fm', 'filter.env', 'filter.track', 'vca.velocity', 'lfo1.depth', 'lfo2.depth', 'util.a', 'util.b', 'phaser.depth', 'chorus.depth'])

const round = (v: number) => Math.round(v * 100) / 100
export const PLACES: Record<string, Place> = {}
for (const [y, list] of rows) {
  let x: number = y === ROW.rear ? first : 0
  for (const [id, w, at] of list) { PLACES[id] = { x: round(x), y: round(y), w: round(w), at: at(w) }; x += w + SEAM }
}

/** Inputs of the bay from left to right along the way the sound takes, one group for each module. */
const INS: [module: string, n: number][] = [['oscA', 4], ['oscB', 3], ['noise', 2], ['sampler', 3], ['grains', 2], ['mixer', 6], ['filter', 3], ['env1', 1], ['env2', 1], ['vca', 3], ['lfo1', 2], ['lfo2', 2], ['util', 2], ['drive', 1], ['phaser', 1], ['chorus', 1], ['delay', 1], ['reverb', 1], ['master', 1]]
/** Room for two fingers round a plug comes before the gap between groups, which brackets show as well. */
const PITCH = 15.05, GROUP = 1.7
const inX: number[] = [], groupOf: Record<string, number> = {}
{
  const all = INS.reduce((s, [, n]) => s + n, 0)
  let x = (W - (all - 1) * PITCH - (INS.length - 1) * GROUP) / 2
  for (const [m, n] of INS) { groupOf[m] = inX.length; for (let i = 0; i < n; i++) { inX.push(x); x += PITCH } x += GROUP }
}
/** An output stands between two inputs, so that no wire has to go round a jack. The number is the input to its left. */
const OUTS: Record<string, number> = {
  'control.pitch': 0, 'control.gate': 1, 'control.velocity': 2, 'control.mod': 3, 'control.random': 4, 'control.clock': 5,
  'oscA.sub': 6, 'oscA.out': 7, 'oscB.out': 8, 'noise.hold': 9, 'noise.out': 10, 'sampler.out': 12, 'grains.out': 14, 'mixer.out': 19, 'filter.out': 22,
  'env1.out': 23, 'env2.out': 24, 'vca.out': 27, 'lfo1.out': 28, 'lfo2.out': 30, 'util.a': 31, 'util.b': 32, 'util.sum': 33,
  'drive.out': 34, 'phaser.out': 35, 'chorus.out': 36, 'delay.out': 37, 'reverb.out': 38,
}
export function jack(module: string, key: string, dir: 'in' | 'out', i: number): Xy {
  if (dir === 'in') return [round(inX[groupOf[module] + i]), BAY.in]
  const k = OUTS[`${module}.${key}`]
  return [round((inX[k] + inX[k + 1]) / 2), BAY.out]
}

/** A wire as it is printed on the bay: from an output to every input it feeds while nothing else is plugged in. */
export interface Trace { from: string; type: PortDef['type']; y: number; x: number; to: { id: string; x: number }[] }
/** From the top of the bay: what is heard, then what moves it, then the gates and the pitch. Fewest crossings of all orders. */
const ORDER: readonly PortDef['type'][] = ['audio', 'cv', 'gate', 'pitch']
/** Gives the wires of one kind lines side by side, in the order of where they end, so that what goes to one module runs together. */
export function traces(inputs: readonly PortDef[], outputs: readonly PortDef[]): Trace[] {
  const nets = outputs.map((o) => ({ from: o.id, type: o.type, x: o.x, to: inputs.filter((i) => i.normal === o.id).map((i) => ({ id: i.id, x: i.x })) })).filter((n) => n.to.length)
    .map((n) => { const xs = [n.x, ...n.to.map((t) => t.x)]; return { ...n, lo: Math.min(...xs), hi: Math.max(...xs) } })
  const rank = (n: { type: PortDef['type'] }) => ORDER.indexOf(n.type), end = (n: Trace | (typeof nets)[number]) => Math.max(...n.to.map((t) => t.x))
  const lines: { type: PortDef['type']; nets: typeof nets }[] = []
  for (const n of nets.sort((a, b) => rank(a) - rank(b) || end(b) - end(a))) {
    const free = (l: (typeof lines)[number]) => l.nets.every((m) => m.hi + 4 < n.lo || n.hi + 4 < m.lo)
    // To the right of the sources there are few wires: they take any line that is free.
    const line = lines.find((l) => l.type === n.type && free(l)) ?? (n.lo > W / 2 ? lines.find(free) : undefined)
    if (line) line.nets.push(n); else lines.push({ type: n.type, nets: [n] })
  }
  lines.sort((a, b) => rank(a) - rank(b))
  const mid = (BAY.in + BAY.out) / 2
  return lines.flatMap((l, k) => l.nets.map(({ lo: _, hi: __, ...n }) => ({ ...n, y: round(mid + ((lines.length - 1) / 2 - k) * BAY.track) })))
}

/**
 * The way the sound takes, printed across the plates as one line: along the foot of the sources into the mixer, back over the head of the
 * second row into the filter, along its foot to the VCA, up between the plates to the effects, and along their foot to the output and the
 * last jack of the bay. The pitch goes the other way, from the keys up to the bay.
 */
const FOOT = 1.7, HEAD = MODULE_H - 2.1, IN = 2.4
export interface Way { type: PortDef['type']; pts: readonly Xy[] }
export const WAYS: readonly Way[] = [
  { type: 'audio', pts: [[PLACES.oscA.x + 6, ROW.source + FOOT], [W - IN, ROW.source + FOOT], [W - IN, ROW.tone + HEAD], [IN, ROW.tone + HEAD], [IN, ROW.tone + FOOT], [PLACES.vca.x + IN, ROW.tone + FOOT], [PLACES.vca.x + IN, ROW.rear + FOOT], [W - IN, ROW.rear + FOOT], [W - IN, BAY.in], [jack('master', 'in', 'in', 0)[0] + 4.6, BAY.in]] },
  { type: 'pitch', pts: [[6, ROW.source + HEAD], [IN, ROW.source + HEAD], [IN, BAY.out], [jack('control', 'pitch', 'out', 0)[0] - 5.6, BAY.out]] },
]
/** Where the line enters a plate that does something to the sound: an arrow in the line, with the way it points. */
export const ARROWS: readonly { at: Xy; dir: Xy }[] = [
  { at: [PLACES.mixer.x + 6, ROW.source + FOOT], dir: [1, 0] }, { at: [IN, ROW.tone + MODULE_H / 2], dir: [0, -1] }, { at: [PLACES.vca.x - 6, ROW.tone + FOOT], dir: [1, 0] },
  { at: [PLACES.noise.x + IN, ROW.source + MODULE_H / 2], dir: [0, 1] }, { at: [PLACES.master.x + 6, ROW.rear + FOOT], dir: [1, 0] },
]
/** The four stages, numbered at the first plate of each. */
export const STAGES: readonly { n: number; name: string; at: string }[] = [{ n: 1, name: 'SOURCE', at: 'control' }, { n: 2, name: 'TONE', at: 'filter' }, { n: 3, name: 'MOTION', at: 'lfo1' }, { n: 4, name: 'EFFECTS', at: 'drive' }]
/** Controls that act together: from the large knob to the ones that move it. */
export const BRACKET = { from: 'filter.cutoff', to: ['filter.env', 'filter.track'] } as const

/** All keys behind the keyboard stand on one line. */
const LINE = 122.2
/** Controls on the horizontal deck. Same units, deck origin. */
export const DECK = {
  keys: { first: 48, count: 37, x: 118, y: 5, whitePitch: 23.5, whiteW: 22.7, whiteL: 104, blackW: 12.6, blackL: 63 },
  /** Both wheels in one recessed plate, and above each of them a knob and a key of the transport. */
  wheelPlate: { x: 59, y: 54, w: 92, h: 60 },
  wheels: [
    { id: 'bend', label: 'BEND', x: 36.5, y: 58 },
    { id: 'mod', label: 'MOD', x: 81.5, y: 58 },
  ],
  buttons: [
    ...(['play', 'stop', 'record'] as const).map((id, i) => ({ id, label: ['PLAY', 'STOP', 'REC'][i], x: 36.5 + i * 22.5, y: LINE })),
    ...(['A', 'B', 'C', 'D'] as const).map((l, i) => ({ id: `part${i}`, label: l, x: 506 + i * 15.8, y: LINE })),
    ...[0, 1, 2, 3].map((i) => ({ id: `page${i}`, label: `${i * 16 + 1}`, x: 574.6 + i * 15.8, y: LINE })),
  ],
  knobs: [
    { id: 'tempo', label: 'TEMPO', x: 36.5, y: 103 },
    { id: 'swing', label: 'SWING', x: 81.5, y: 103 },
  ],
  /** One step above each of the first sixteen white keys. */
  steps: { count: 16, x: 129.75, y: LINE, pitch: 23.5 },
} as const
