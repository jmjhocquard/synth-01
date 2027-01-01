/**
 * Where everything stands on the instrument. `instrument.ts` says what exists and in which order; the order of this file means nothing,
 * so a module can move without sending a stored cable to another jack. Millimetres, lower-left origin, x right, y away from the player.
 *
 * One plate, one line. The yellow line of the studio is printed across the plate: it comes in at the left, runs over the sources to the
 * right, turns round the edge, comes back over tone and motion, turns once more and runs over glass and effects to the output. What belongs
 * together stands together under it and is parted from the rest by air. Behind the plate lies the patch bay, so that a cable never hangs
 * over a knob; before it the graphite front edge with the machine at the left of the keys.
 */
import type { PortDef } from './types.ts'

const W = 636
/** Seam between two plates. */
export const SEAM = 1.6
/** Height of a row: the line with the names of its stages, the titles under it, and two lines of knobs. */
export const MODULE_H = 65.8
const ROW = { effects: 3, tone: 3 + MODULE_H, source: 3 + 2 * MODULE_H } as const
/** In a row, from its lower edge: the two lines of knobs, the middle of a slide and of a large knob, the titles, the line, the stage names. */
export const KNOB_Y = [35.9, 12.9] as const
export const FADER_Y = 24.6, LEAD_Y = 26.6, TITLE_Y = 50.5, LINE_Y = 57, STAGE_Y = 62.4

const PLATE_H = 3 * MODULE_H, BAY_Y = 3 + PLATE_H + SEAM
/** The patch bay: outputs behind, inputs in front, and between them the wires that are there before anyone plugs a cable. */
export const BAY = { x: 0, y: BAY_Y, w: W, h: 66, out: BAY_Y + 51.8, in: BAY_Y + 14.2, track: 2.1 } as const
/** The one plate that carries the glass and every control. */
export const FACE = { x: 0, y: 3, w: W, h: PLATE_H } as const

export const BODY = {
  width: 648,
  cheek: 6,
  /** Horizontal playing deck: the graphite front edge with machine, wheels, steps and keys. */
  deck: { w: W, d: 136, height: 36 },
  /** Panel in one plane with a slight rake, hinged at the rear edge of the deck. */
  panel: { w: W, h: BAY_Y + BAY.h + 3, rakeDeg: 7 },
  /** The visible glass, at the left over the machine. Its frame stands `bezel` round it on every side. */
  display: { x: 15.6, y: ROW.effects + 3.4, w: 213.44, h: 46, bezel: 1.6 },
} as const
/** The picture on the glass. */
export const DISPLAY_W = 1392, DISPLAY_H = 300

type Xy = readonly [number, number]
interface Place { x: number; y: number; w: number; /** Air before the group begins. */ inset: number; at: Record<string, Xy> }
/** Knobs next to each other, and the room one takes with its scale on either side of its middle; the same for a large one. */
const PITCH_K = 24, HALF = 8, HALF_L = 15
/** A group of controls: where each stands from the left end of the group, and how wide it is. */
interface Group { w: number; at: Record<string, Xy> }
/** Columns of two knobs, written by rows; a point leaves a place empty. Under the title stand knobs without a mark at their top. */
const grid = (keys: string, x0 = 0, pitch = PITCH_K): Group => {
  const rows = keys.split('/').map((r) => r.trim().split(/\s+/)), n = Math.max(...rows.map((r) => r.length))
  return { w: x0 + 2 * HALF + (n - 1) * pitch, at: Object.fromEntries(rows.flatMap((r, j) => r.map((k, i) => [k, [x0 + HALF + i * pitch, KNOB_Y[j]] as const])).filter(([k]) => k !== '.')) }
}
/** The leading control of a group, and the others beside it. */
const led = (lead: string, keys: string): Group => { const g = grid(keys, 2 * HALF_L + 8); return { w: g.w, at: { [lead]: [HALF_L, LEAD_Y], ...g.at } } }
/** Slides have their scale at the left. */
const slides = (keys: string, pitch: number): Group => { const k = keys.split(' '); return { w: 9.4 + (k.length - 1) * pitch + 6, at: Object.fromEntries(k.map((id, i) => [id, [9.4 + i * pitch, FADER_Y] as const])) } }
const adsr = () => slides('attack decay sustain release', 16.6)
/** What can be switched on as a whole has its slide at the end of its title. */
const fx = (g: Group): Group => ({ w: g.w, at: { ...g.at, on: [g.w - 6, TITLE_Y] } })

/** The knobs that lead their stage, beside `filter.cutoff`, which is large and yellow: as large, with a plain cap. */
export const LEAD: ReadonlySet<string> = new Set(['oscA.tune', 'lfo1.rate', 'drive.amount'])

/** Left and right of this the line turns from one row into the next. */
const EDGE = 15, TURN = 5.6
const first = BODY.display.x + BODY.display.w + BODY.display.bezel
/** The rows from left to right: groups, and where more air than between two groups is wanted, how much more. */
const rows: [y: number, x0: number, groups: (readonly [id: string, g: Group] | number)[]][] = [
  [ROW.source, EDGE, [
    ['control', grid('mode glide / detune bend')],
    ['oscA', led('tune', 'wave octave fine / width pwm fm sub')],
    ['oscB', grid('tune fine octave table / fm sync scan position')],
    ['noise', grid('color / slew')],
    ['sampler', grid('tune mode sample / level start length')],
    ['grains', grid('position size density / spray scatter tune')],
    ['mixer', slides('a b sub noise sampler grains', 19)],
  ]],
  // The line comes back here, so the mixer stands over the filter it feeds.
  [ROW.tone, EDGE, [
    ['lfo1', led('rate', 'shape . / depth sync')],
    ['lfo2', grid('rate shape / depth sync')],
    ['util', grid('a b / offset .')],
    ['arp', fx(grid('mode rate / octaves gate', 8, 27))],
    12,
    ['env1', adsr()],
    ['env2', adsr()],
    ['vca', grid('level . / velocity spread')],
    ['filter', led('cutoff', 'env mode res / track . drive')],
  ]],
  [ROW.effects, first, [
    4,
    ['drive', fx(led('amount', 'tone / mix'))],
    ['phaser', fx(grid('rate depth / feedback mix'))],
    ['chorus', fx(grid('rate depth / . mix'))],
    ['delay', fx(grid('time feedback sync / tone . mix'))],
    ['reverb', fx(grid('size damp / pre mix'))],
    ['master', { w: 2 * HALF_L, at: { volume: [HALF_L, LEAD_Y] } }],
  ]],
]

/**
 * The colour of a cap says what its knob does. Blue collar: how far something else moves the sound. Yellow: cutoff and volume.
 * Everything else is plain.
 */
export const CAP_MOD: ReadonlySet<string> = new Set(['oscA.pwm', 'oscA.fm', 'oscB.scan', 'oscB.fm', 'filter.env', 'filter.track', 'vca.velocity', 'lfo1.depth', 'lfo2.depth', 'util.a', 'util.b', 'phaser.depth', 'chorus.depth'])

const round = (v: number) => Math.round(v * 100) / 100
/** Every module with the field it fills: half of the air on either side belongs to it. */
export const PLACES: Record<string, Place> = {}
for (const [y, x0, list] of rows) {
  const groups = list.filter((g) => typeof g !== 'number'), more = list.reduce<number>((s, g) => s + (typeof g === 'number' ? g : 0), 0)
  const lead = typeof list[0] === 'number', gap = (W - EDGE - x0 - more - groups.reduce((s, [, g]) => s + g.w, 0)) / (groups.length - (lead ? 0 : 1))
  let x = x0 + (lead ? gap : 0)
  for (const g of list) {
    if (typeof g === 'number') { x += g; continue }
    const [id, { w, at }] = g, l = Math.min(gap / 2, x), r = Math.min(gap / 2, W - x - w)
    PLACES[id] = { x: round(x - l), y: round(y), w: round(w + l + r), inset: round(l), at: Object.fromEntries(Object.entries(at).map(([k, [u, v]]) => [k, [round(u + l), v]])) }
    x += w + gap
  }
}
/** Where the title of a module begins, millimetres from the left edge of the plate. */
export const TITLE_X: Readonly<Record<string, number>> = Object.fromEntries(Object.entries(PLACES).map(([id, p]) => [id, round(p.x + p.inset)]))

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

/** Where a control stands on the plate. */
const spot = (id: string): Xy => { const [m, k] = id.split('.'), p = PLACES[m]; return [round(p.x + p.at[k][0]), round(p.y + p.at[k][1])] }
/**
 * The line: in at the left over the sources, round the right edge, back over tone and motion, round the left edge, and over the glass and
 * the effects to the output. It never crosses itself and nothing else is printed in its colour. `r` is the radius of its turns.
 */
export interface Way { type: PortDef['type']; r: number; pts: readonly Xy[] }
const OUT = spot('master.volume')[0]
export const WAYS: readonly Way[] = [
  { type: 'audio', r: 9, pts: [[0, ROW.source + LINE_Y], [W - TURN, ROW.source + LINE_Y], [W - TURN, ROW.tone + LINE_Y], [TURN, ROW.tone + LINE_Y], [TURN, ROW.effects + LINE_Y], [OUT, ROW.effects + LINE_Y]] },
]
/** The stations: each stands over the control that leads its stage. The line ends in the last one. */
export interface Station { name: string; at: string; x: number; y: number }
export const STAGES: readonly Station[] = [['SOURCE', 'oscA', 'oscA.tune'], ['MOTION', 'lfo1', 'lfo1.rate'], ['TONE', 'filter', 'filter.cutoff'], ['EFFECTS', 'drive', 'drive.amount'], ['OUTPUT', 'master', 'master.volume']]
  .map(([name, at, id]) => ({ name, at, x: spot(id)[0], y: round(PLACES[at].y + LINE_Y) }))

/** All keys behind the keyboard stand on one line. */
const LINE = 122
/** Controls on the horizontal deck. Same units, deck origin. Keys have their size with them. */
export const DECK = {
  /**
   * Two rows of moulded caps in one black bed, `depth` from front to back: the naturals in front, the sharps behind, each over the joint of its two
   * naturals and as wide as they are. Where there is no sharp the bed stays open. The page draws the same (`.keys` in styles/controls.css).
   */
  keys: { first: 48, count: 37, x: 118, y: 5, depth: 104, whitePitch: 23.5, whiteW: 21.85, whiteL: 60, blackW: 21.85, blackL: 41.5 },
  /** The left end, from the player: the machine, the wheels, tempo and swing, the name. */
  wheels: [
    { id: 'bend', label: 'BEND', x: 27, y: 69 },
    { id: 'mod', label: 'MOD', x: 79, y: 69 },
  ],
  buttons: [
    { id: 'play', label: 'PLAY', x: 27, y: 19, w: 38, h: 20 },
    { id: 'stop', label: 'STOP', x: 64, y: 19, w: 26, h: 20 },
    { id: 'record', label: 'REC', x: 94, y: 19, w: 26, h: 20 },
    ...(['A', 'B', 'C', 'D'] as const).map((l, i) => ({ id: `part${i}`, label: l, x: 506 + i * 15.8, y: LINE, w: 12.7, h: 11 })),
    ...[0, 1, 2, 3].map((i) => ({ id: `page${i}`, label: `${i * 16 + 1}`, x: 574.6 + i * 15.8, y: LINE, w: 12.7, h: 11 })),
  ],
  knobs: [
    { id: 'tempo', label: 'TEMPO', x: 27, y: 101.6 },
    { id: 'swing', label: 'SWING', x: 79, y: 101.6 },
  ],
  /** The other front edge: a tray with sixteen pads in the opening of the keys, two rows of eight, flush with the row of caps above. */
  pads: { count: 16, across: 8, x: 149.75, y: 27.5, pitchX: 64.2, pitchY: 50, w: 58, h: 41 },
  /** One step above each of the first sixteen white keys. */
  steps: { count: 16, x: 129.75, y: LINE, pitch: 23.5, w: 18, h: 11 },
} as const
