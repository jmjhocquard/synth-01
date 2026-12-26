import type { Lane } from '../dsp/score.ts'
import type { Cable } from '../patch/rules.ts'
import { DIVISIONS, DIVISION_STEPS, INPUTS, inputById, moduleById, mustParam, outputById } from '../spec/instrument.ts'
import { formatValue, fromNorm, toNorm } from '../spec/values.ts'

/** What a movement is added to: a sound, and the pattern it plays. */
export interface Bed { params: Readonly<Record<string, number>>; cables: readonly Cable[]; pattern: { length: number; lanes: readonly Lane[] }; tempo: number }
/** A movement worked out for one sound and one pattern: exactly what would be written, and what would give way to it. */
export interface Plan {
  /** Knobs it sets. */
  values: Record<string, number>
  lane?: Lane
  cable?: Pick<Cable, 'from' | 'to' | 'amount'>
  /** What it moves, and between which values. */
  moves: string
  low: string
  high: string
  /** One turn of it, 0 to 1, read from what is written. A second line is the other side of the stereo picture. */
  curve: readonly number[][]
  /** Whether it jumps from value to value instead of gliding. */
  steps: boolean
  seconds: number
  /** One turn in words: "2 bars" or "1/8 note". */
  span: string
  /** Something else that is switched on or set. */
  also: string[]
  /** What is there now and would be replaced or changed. */
  over: string[]
}
export interface Movement { id: string; name: string; about: string; /** Where it is written: a lane of the pattern, an LFO with a cable, or an effect. */ way: 'lane' | 'cable' | 'effect'; plan: (b: Bed) => Plan }

const POINTS = 97
/** One turn of an LFO, as src/dsp/part.ts makes it. Chance has no fixed shape, so its picture is one throw of the dice. */
const DICE = [0.35, -0.6, 0.9, -0.15, 0.55, -0.9, 0.1, 0.7]
export function wave(shape: number, ph: number): number {
  switch (shape) {
    case 0: return Math.sin(2 * Math.PI * ph)
    case 1: return ph < 0.25 ? ph * 4 : ph < 0.75 ? 2 - ph * 4 : ph * 4 - 4
    case 2: return 1 - 2 * ph
    case 3: return ph < 0.5 ? 1 : -1
    default: return DICE[Math.floor(ph * DICE.length) % DICE.length]
  }
}
const name = (id: string) => { const p = mustParam(id); return `${moduleById.get(p.module)!.name}, ${p.name.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}` }
const shown = (id: string, norm: number) => formatValue(mustParam(id), fromNorm(mustParam(id), norm))
const bars = (steps: number) => (steps % 16 ? `${steps} steps` : steps === 16 ? '1 bar' : `${steps / 16} bars`)

/** A lane over the whole pattern. `at` gives the place on the knob's travel for a place in the pattern, 0 to 1. */
function lane(b: Bed, param: string, smooth: boolean, at: (t: number, step: number) => number, more: Partial<Plan> = {}): Plan {
  const n = b.pattern.length, values = Array.from({ length: 64 }, (_, i) => (i < n ? Math.round(Math.max(0, Math.min(1, at(n > 1 ? i / (n - 1) : 0, i))) * 1000) / 1000 : null))
  const used = values.slice(0, n) as number[], lo = Math.min(...used), hi = Math.max(...used)
  return {
    values: {}, lane: { param, smooth, values }, moves: name(param), low: shown(param, lo), high: shown(param, hi), curve: [used.map((v) => (hi > lo ? (v - lo) / (hi - lo) : 0.5))], steps: !smooth,
    seconds: (n * 15) / b.tempo, span: bars(n), also: [], over: b.pattern.lanes.some((l) => l.param === param) ? [`The ${mustParam(param).name} lane that this pattern has now.`] : [], ...more,
  }
}
const portOf = (id: string) => { const [m, p] = (outputById.get(id) ?? inputById.get(id))!.name.split(' · '); return !p || m.toLowerCase().startsWith(p.toLowerCase()) ? m : `${m}, ${p}` }
/** What an LFO moves in a sound already, besides the input `to`: by cable, or by the wires that are built in. */
export function movedBy(lfo: 1 | 2, b: Pick<Bed, 'params' | 'cables'>, to = ''): string[] {
  const out = `lfo${lfo}.out`, v = b.params
  const live: Record<string, boolean> = { 'oscA.pwm': v['oscA.pwm'] > 0 && v['oscA.wave'] === 3, 'oscB.scan': v['oscB.scan'] !== 0 && (v['mixer.b'] > 0 || b.cables.some((c) => c.from === 'oscB.out')), 'util.a': v['util.a'] !== 0 && b.cables.some((c) => c.from === 'util.a' || c.from === 'util.sum') }
  return [...b.cables.filter((c) => c.from === out && c.to !== to).map((c) => c.to), ...INPUTS.filter((i) => i.normal === out && live[i.id] && !b.cables.some((c) => c.to === i.id)).map((i) => i.id)].map(portOf)
}
/** An LFO and a cable. It takes the LFO that has nothing to do yet, if there is one. */
function wired(b: Bed, want: 1 | 2, to: string, amount: number, shape: number, rate: { hz: number } | { division: number }, ends: [string, string], moves: string): Plan {
  const other = want === 1 ? 2 : 1, n = !movedBy(want, b, to).length || movedBy(other, b, to).length ? want : other, id = `lfo${n}`, busy = movedBy(n, b, to), there = b.cables.find((c) => c.to === to)
  const synced = 'division' in rate, steps = synced ? DIVISION_STEPS[rate.division] : 0, value = synced ? fromNorm(mustParam(`${id}.rate`), rate.division / (DIVISIONS.length - 1)) : rate.hz
  // Chance takes a new value on every turn, so one picture shows eight of them.
  const turns = shape === 4 ? DICE.length : 1, seconds = synced ? (steps * 15) / b.tempo : 1 / rate.hz
  return {
    values: { [`${id}.shape`]: shape, [`${id}.rate`]: value, [`${id}.depth`]: 1, [`${id}.sync`]: synced ? 1 : 0 }, cable: { from: `${id}.out`, to, amount }, moves, low: ends[0], high: ends[1],
    curve: [Array.from({ length: POINTS }, (_, i) => 0.5 + 0.5 * wave(shape, shape === 4 ? Math.min(0.999, i / (POINTS - 1)) : (i / (POINTS - 1)) % 1))], steps: shape === 3 || shape === 4,
    seconds: seconds * turns, span: turns > 1 ? `a new value every ${DIVISIONS[synced ? rate.division : 0]} note` : synced ? `${DIVISIONS[rate.division]} note` : 'in its own time', also: [`LFO ${n} and a cable to ${portOf(to)}.`],
    over: [...(there && there.from !== `${id}.out` ? [`The cable from ${portOf(there.from)} to ${portOf(to)}. An input holds one cable.`] : []), ...(busy.length ? [`The speed and shape of LFO ${n}, which also moves ${busy.join(' and ')}.`] : []), ...(there?.from === `${id}.out` ? [`What LFO ${n} does to ${portOf(to)} already: its speed, its shape and how far its cable goes.`] : [])],
  }
}
/** Around the cutoff knob: a full cable moves it five octaves either way. */
const around = (b: Bed, amount: number): [string, string] => { const p = mustParam('filter.cutoff'), at = (o: number) => formatValue(p, Math.max(p.min, Math.min(p.max, b.params['filter.cutoff'] * 2 ** o))); return [at(-5 * amount), at(5 * amount)] }
const louder = (amount: number): [string, string] => [`${Math.round((1 - amount) * 100)}%`, `${Math.round((1 + amount) * 100)}%`]
const cutoff = (b: Bed) => toNorm(mustParam('filter.cutoff'), b.params['filter.cutoff'])
/** From where a filter still lets the note through to where it is open, whatever the knob says now. */
const range = (b: Bed): [number, number] => { const now = cutoff(b); return [Math.max(0.3, Math.min(0.42, now - 0.25)), Math.max(0.62, Math.min(0.92, now + 0.15))] }
const GATE = [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1]
const smoothly = (t: number) => t * t * (3 - 2 * t)

export const MOVEMENTS: readonly Movement[] = [
  { id: 'open', name: 'Filter opens', about: 'Dark at the start of the pattern, bright at its end.', way: 'lane', plan: (b) => { const [lo, hi] = range(b); return lane(b, 'filter.cutoff', true, (t) => lo + (hi - lo) * t) } },
  { id: 'close', name: 'Filter closes', about: 'Bright at the start of the pattern, then sinking away.', way: 'lane', plan: (b) => { const [lo, hi] = range(b); return lane(b, 'filter.cutoff', true, (t) => hi - (hi - lo) * t) } },
  { id: 'swell', name: 'Filter opens and closes', about: 'One arch over the pattern. It ends where it began, so the loop has no seam.', way: 'lane', plan: (b) => { const [lo, hi] = range(b), n = b.pattern.length; return lane(b, 'filter.cutoff', true, (_, i) => lo + (hi - lo) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n))) } },
  { id: 'gate', name: 'Rhythmic gate', about: 'Cuts held notes into a rhythm of sixteenths. Made for long chords.', way: 'lane', plan: (b) => lane(b, 'vca.level', false, (_, i) => (GATE[i % 16] ? toNorm(mustParam('vca.level'), b.params['vca.level']) : 0)) },
  { id: 'throw', name: 'Echo at the end', about: 'The echo opens over the last quarter of the pattern and fills the gap before it starts again.', way: 'lane', plan: (b) => {
    const on = b.params['delay.on'] > 0.5, base = on ? b.params['delay.mix'] : 0
    return lane(b, 'delay.mix', true, (t) => (t < 0.75 ? base : base + (Math.max(0.55, Math.min(0.8, base + 0.35)) - base) * smoothly(Math.min(1, (t - 0.75) * 5))), on ? {} : { values: { 'delay.on': 1, 'delay.mix': 0 }, also: ['Switches the delay on, unheard outside this lane.'] })
  } },
  { id: 'away', name: 'Walks away', about: 'More and more room around it, until it stands at the far end of the hall.', way: 'lane', plan: (b) => {
    const on = b.params['reverb.on'] > 0.5, base = on ? b.params['reverb.mix'] : 0
    return lane(b, 'reverb.mix', true, (t) => base + (Math.max(0.7, Math.min(0.85, base + 0.4)) - base) * t, on ? {} : { values: { 'reverb.on': 1, 'reverb.mix': 0 }, also: ['Switches the reverb on, unheard outside this lane.'] })
  } },
  { id: 'width', name: 'Sides open and close', about: 'The notes of a chord move apart to left and right, and come together again. One note alone barely moves.', way: 'lane', plan: (b) => { const n = b.pattern.length; return lane(b, 'vca.spread', true, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)) } },
  { id: 'breath', name: 'Slow breathing', about: 'The filter opens and closes about once in eight seconds, whatever is played.', way: 'cable', plan: (b) => wired(b, 2, 'filter.cv', 0.2, 0, { hz: 0.12 }, around(b, 0.2), name('filter.cutoff')) },
  { id: 'wobble', name: 'Wobble in time', about: 'The filter goes up and down once in every quarter note, locked to the tempo.', way: 'cable', plan: (b) => wired(b, 1, 'filter.cv', 0.3, 0, { division: 6 }, around(b, 0.3), name('filter.cutoff')) },
  { id: 'dice', name: 'Random steps', about: 'A new brightness on every sixteenth, thrown by chance.', way: 'cable', plan: (b) => wired(b, 1, 'filter.cv', 0.25, 4, { division: 2 }, around(b, 0.25), name('filter.cutoff')) },
  { id: 'tremolo', name: 'Tremolo in eighths', about: 'Louder and softer in every eighth note, like an old amplifier.', way: 'cable', plan: (b) => wired(b, 1, 'vca.am', 0.4, 1, { division: 4 }, louder(0.4), 'VCA, loudness') },
  { id: 'drift', name: 'Slow stereo drift', about: 'Two copies of the sound wander through left and right, once in twelve seconds.', way: 'effect', plan: (b) => {
    const now = b.params, set = { 'chorus.on': 1, 'chorus.rate': 0.08, 'chorus.depth': 0.85, 'chorus.mix': 0.6 }, on = now['chorus.on'] > 0.5
    const side = (turn: number) => Array.from({ length: POINTS }, (_, i) => 0.5 + 0.5 * wave(0, i / (POINTS - 1) + turn))
    return { values: set, moves: 'Chorus, left and right', low: 'nearer', high: 'further back', curve: [side(0), side(2 / 3)], steps: false, seconds: 1 / 0.08, span: 'in its own time', also: on ? [] : ['Switches the chorus on.'], over: on ? ['Rate, depth and mix of the chorus, which is on already.'] : [] }
  } },
]
/** Whether a sound and its pattern already hold a movement as it would be written. */
export function holds(b: Bed, p: Plan): boolean {
  const near = (x: number | null | undefined, y: number | null) => (x ?? null) === y || (typeof x === 'number' && y !== null && Math.abs(x - y) < 1e-6)
  if (Object.entries(p.values).some(([k, v]) => !near(b.params[k], v))) return false
  if (p.cable && !b.cables.some((c) => c.from === p.cable!.from && c.to === p.cable!.to && c.amount === p.cable!.amount)) return false
  const at = p.lane && b.pattern.lanes.find((l) => l.param === p.lane!.param)
  return !p.lane || (!!at && at.smooth === p.lane.smooth && p.lane.values.every((v, i) => near(at.values[i], v)))
}
