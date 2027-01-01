import { BY_SIGNAL } from '../patch/colors.ts'
import type { Cable } from '../patch/rules.ts'
import { type Patch, cleanParams } from '../project/schema.ts'
import { type Card, cardOf } from './catalog.ts'
import trims from './trims.json' with { type: 'json' }

export const CATEGORIES = ['Bass', 'Keys', 'Lead', 'Pluck', 'Arp', 'Pad', 'Texture', 'Effect', 'Drums'] as const
export type Category = (typeof CATEGORIES)[number]
export interface Preset extends Patch {
  id: string
  category: Category
  about: string
  card: Card
  /** Words shown beside it: what it is and what it sounds like. */
  tags: readonly string[]
  /** Notes that show the patch at its best, for previews and level checks. */
  try: number[]
}

/** `from>to*amount`, amount optional. */
export const wires = (s: string): Cable[] =>
  s.split(/\s+/).filter(Boolean).map((w, i) => {
    const [path, amt] = w.split('*')
    const [from, to] = path.split('>')
    return { id: `p${i}`, from, to, amount: amt === undefined ? 1 : Number(amt), color: BY_SIGNAL }
  })
const make = (id: string, name: string, category: Category, about: string, notes: number[], params: Record<string, number>, w = ''): Preset => ({
  id, name, category, about, card: cardOf(id), tags: [cardOf(id).kind, ...cardOf(id).character], try: notes, params: levelled(id, cleanParams(params)), cables: wires(w),
})
/** Measured gain that brings each patch to its category's loudness (scripts/measure-content.ts). */
function levelled(id: string, p: Record<string, number>) {
  const db = (trims as Record<string, number>)[id] ?? 0
  // Both controls are square-law, so 40 log10. The output knob takes what it can, the amplifier the rest.
  const volume = Math.min(1, p['master.volume'] * 10 ** (db / 40))
  const left = db - 40 * Math.log10(volume / p['master.volume'])
  return { ...p, 'master.volume': volume, 'vca.level': Math.min(1, p['vca.level'] * 10 ** (left / 40)) }
}
const [SINE, TRI, SAW, PULSE] = [0, 1, 2, 3]
const [PRISM, VOWEL, REED, GLASS, ALLOY, DRAWBAR] = [0, 1, 2, 3, 4, 5]
const [FELT, CHOIR, BOTTLE, TAPE, KIT] = [0, 1, 2, 3, 4]
const [MONO, LEGATO, , UNISON] = [0, 1, 2, 3]
const [, LP12, BAND, HIGH] = [0, 1, 2, 3]
/** Control value that lands on a division (index into DIVISIONS) for synced times and rates. */
const syncTime = (i: number) => 0.01 * 150 ** (i / 9)
const syncRate = (i: number) => 0.02 * 2000 ** (i / 9)
const CMINOR = [48, 60, 63, 67, 70]
/** An envelope on the pitch of oscillator A: UTILITY adds the key (amount A) and envelope 1 (amount B). */
const bent = 'control.pitch>util.a env1.out>util.b util.sum>oscA.pitch'
const echo = (division: number, feedback: number, mix: number, tone = 0.55) => ({ 'delay.on': 1, 'delay.time': syncTime(division), 'delay.feedback': feedback, 'delay.mix': mix, 'delay.tone': tone })
const hall = (size: number, mix: number, damp = 0.45) => ({ 'reverb.on': 1, 'reverb.size': size, 'reverb.mix': mix, 'reverb.damp': damp })
const chor = (mix: number, depth: number, rate = 0.6) => ({ 'chorus.on': 1, 'chorus.mix': mix, 'chorus.depth': depth, 'chorus.rate': rate })
const dirt = (amount: number, tone: number, mix = 1) => ({ 'drive.on': 1, 'drive.amount': amount, 'drive.tone': tone, 'drive.mix': mix })
const phase = (rate: number, depth: number, mix: number, feedback = 0.4) => ({ 'phaser.on': 1, 'phaser.rate': rate, 'phaser.depth': depth, 'phaser.mix': mix, 'phaser.feedback': feedback })

const ALL: readonly Preset[] = [
  // ---- Bass
  make('init', 'Plain saw', 'Bass', 'One oscillator, one filter. A clean place to start patching.', [48, 60], {}),
  make('cellar', 'Cellar door', 'Bass', 'Round sub with a knock at the front.', [36, 43], {
    'oscA.wave': TRI, 'oscA.octave': 1, 'mixer.a': 0.8, 'mixer.sub': 0.62, 'oscA.sub': 0, 'filter.cutoff': 260, 'filter.env': 0.42, 'filter.res': 0.12, 'filter.drive': 0.45,
    'env1.decay': 0.16, 'env1.sustain': 0, 'env2.decay': 0.9, 'env2.sustain': 0.6, 'env2.release': 0.12, 'control.mode': LEGATO, 'control.glide': 0.09, 'vca.spread': 0, 'vca.level': 0.85,
  }),
  make('squelch', 'Wet cardboard acid', 'Bass', 'Resonant saw line. Play it short, then slide.', [36, 48], {
    'oscA.octave': 1, 'mixer.a': 0.85, 'filter.cutoff': 240, 'filter.res': 0.78, 'filter.env': 0.55, 'filter.drive': 0.5, 'filter.track': 0.4, 'env1.attack': 0.002, 'env1.decay': 0.22, 'env1.sustain': 0.05,
    'env2.sustain': 0.8, 'env2.release': 0.06, 'control.mode': LEGATO, 'control.glide': 0.19, 'vca.spread': 0, 'drive.on': 1, 'drive.amount': 0.3, 'drive.tone': 0.55,
  }, 'control.velocity>filter.cv*0.25'),
  make('girder', 'Girder', 'Bass', 'Metallic FM bass. The mod wheel adds grit.', [36, 41], {
    'oscA.wave': SINE, 'oscA.octave': 1, 'oscA.fm': 0.42, 'oscB.table': ALLOY, 'oscB.position': 0.1, 'oscB.octave': 1, 'oscB.fine': 0, 'mixer.a': 0.9, 'mixer.sub': 0.35,
    'filter.cutoff': 1500, 'filter.env': 0.25, 'env1.decay': 0.3, 'env1.sustain': 0.1, 'env2.decay': 0.8, 'env2.sustain': 0.45, 'env2.release': 0.15, 'control.mode': MONO, 'vca.spread': 0,
  }, 'env1.out>oscB.scan*0.6 control.mod>filter.cv*0.5'),
  make('reese', 'Slow collision bass', 'Bass', 'Two detuned saws beating under a dark filter.', [36, 39], {
    'oscA.octave': 1, 'oscA.fine': -9, 'oscB.table': PRISM, 'oscB.position': 1, 'oscB.octave': 1, 'oscB.fine': 11, 'mixer.a': 0.7, 'mixer.b': 0.72, 'mixer.sub': 0.4, 'filter.cutoff': 620, 'filter.res': 0.1, 'filter.env': 0.05, 'filter.drive': 0.4,
    'env2.attack': 0.02, 'env2.sustain': 0.9, 'env2.release': 0.25, 'control.mode': LEGATO, 'control.glide': 0.11, 'vca.spread': 0, 'lfo2.rate': 0.18,
  }, 'lfo2.out>filter.cv*0.16'),
  // ---- Keys
  make('felt', 'Felt room', 'Keys', 'Soft struck tines in a small wooden room.', CMINOR, {
    'mixer.a': 0, 'mixer.sampler': 0.85, 'sampler.sample': FELT, 'filter.cutoff': 3200, 'filter.env': 0, 'filter.res': 0, 'env2.sustain': 1, 'env2.release': 0.5, 'vca.velocity': 0.75, 'vca.level': 0.8,
    'reverb.on': 1, 'reverb.size': 0.42, 'reverb.damp': 0.6, 'reverb.mix': 0.28,
  }, 'control.velocity>filter.cv*0.3'),
  make('stage', 'Late stage piano', 'Keys', 'Electric piano from two-operator FM, with slow tremolo.', CMINOR, {
    'oscA.wave': SINE, 'oscA.fm': 0.24, 'oscB.table': PRISM, 'oscB.position': 0, 'oscB.octave': 2, 'oscB.fine': 0, 'mixer.a': 0.8, 'mixer.b': 0.12, 'filter.cutoff': 5200, 'filter.env': 0.1, 'filter.res': 0,
    'env1.attack': 0.001, 'env1.decay': 0.7, 'env1.sustain': 0.08, 'env2.decay': 2.4, 'env2.sustain': 0.12, 'env2.release': 0.35, 'vca.velocity': 0.7, 'vca.spread': 0.5, 'vca.level': 0.85, 'lfo1.rate': 4.6, 'lfo1.depth': 0.24,
    'chorus.on': 1, 'chorus.mix': 0.35, 'chorus.depth': 0.35, 'reverb.on': 1, 'reverb.mix': 0.2, 'reverb.size': 0.4, 'util.a': 0, 'util.b': 0.8,
  }, 'lfo1.out>vca.am control.velocity>filter.cv*0.25'),
  make('chapel', 'Chapel stop', 'Keys', 'Drawbars. SCAN pulls more stops.', [48, 60, 64, 67], {
    'mixer.a': 0, 'mixer.b': 0.8, 'oscB.table': DRAWBAR, 'oscB.position': 0.45, 'oscB.fine': 0, 'filter.cutoff': 7000, 'filter.env': 0, 'filter.res': 0, 'env2.attack': 0.008, 'env2.sustain': 1, 'env2.release': 0.09, 'vca.velocity': 0,
    'lfo1.rate': 6.4, 'lfo1.depth': 0.12, 'chorus.on': 1, 'chorus.rate': 3.6, 'chorus.depth': 0.3, 'chorus.mix': 0.55, 'reverb.on': 1, 'reverb.size': 0.72, 'reverb.mix': 0.3,
  }, 'lfo1.out>vca.am control.mod>oscB.scan'),
  make('clav', 'Rubber clavinet', 'Keys', 'Thin pulse with a quick bite.', [48, 55, 60, 63], {
    'oscA.wave': PULSE, 'oscA.width': 0.17, 'mixer.a': 0.8, 'filter.mode': LP12, 'filter.cutoff': 900, 'filter.res': 0.45, 'filter.env': 0.42, 'filter.track': 0.6, 'env1.attack': 0.001, 'env1.decay': 0.18, 'env1.sustain': 0.1,
    'env2.decay': 0.7, 'env2.sustain': 0.15, 'env2.release': 0.08, 'vca.velocity': 0.7, 'phaser.on': 1, 'phaser.rate': 0.4, 'phaser.mix': 0.35, 'drive.on': 1, 'drive.amount': 0.2,
  }, 'control.velocity>filter.cv*0.3'),
  // ---- Lead
  make('kite', 'Kite string', 'Lead', 'Singing legato lead. The mod wheel leans in.', [72, 75], {
    'oscA.wave': SAW, 'oscA.fine': -4, 'oscB.table': REED, 'oscB.position': 0.6, 'oscB.fine': 5, 'mixer.a': 0.66, 'mixer.b': 0.55, 'filter.cutoff': 1900, 'filter.res': 0.28, 'filter.env': 0.22, 'filter.track': 0.6, 'filter.drive': 0.3,
    'env1.attack': 0.03, 'env1.decay': 0.6, 'env1.sustain': 0.5, 'env2.attack': 0.012, 'env2.sustain': 0.85, 'env2.release': 0.22, 'control.mode': LEGATO, 'control.glide': 0.25, 'vca.spread': 0, 'lfo1.rate': 5.4, 'util.a': 0.03, 'util.b': 0,
    'delay.on': 1, 'delay.time': syncTime(5), 'delay.mix': 0.24, 'delay.feedback': 0.38, 'reverb.on': 1, 'reverb.mix': 0.2,
  }, 'control.mod>vca.am*0.2 lfo1.out>filter.cv*0.05'),
  make('sync', 'Torn paper', 'Lead', 'Hard sync swept by its own envelope.', [60, 67], {
    'mixer.a': 0, 'mixer.b': 0.85, 'oscB.table': REED, 'oscB.position': 0.8, 'oscB.sync': 1, 'oscB.tune': 9, 'oscB.fm': 0.34, 'filter.cutoff': 5200, 'filter.res': 0.2, 'filter.env': 0.15, 'filter.drive': 0.35, 'env1.attack': 0.01, 'env1.decay': 1.1, 'env1.sustain': 0.1,
    'env2.sustain': 0.8, 'env2.release': 0.18, 'control.mode': LEGATO, 'control.glide': 0.06, 'vca.spread': 0, 'delay.on': 1, 'delay.time': syncTime(4), 'delay.mix': 0.2, 'drive.on': 1, 'drive.amount': 0.25,
  }, 'env1.out>oscB.fm'),
  make('whistle', 'Self-made whistle', 'Lead', 'No oscillators: only the filter, singing from a breath of noise.', [69, 76], {
    'mixer.a': 0, 'mixer.noise': 0.3, 'noise.color': 0, 'filter.mode': BAND, 'filter.cutoff': 440, 'filter.res': 0.985, 'filter.env': 0, 'filter.track': 1, 'filter.drive': 0, 'env2.attack': 0.05, 'env2.sustain': 0.9, 'env2.release': 0.25,
    'control.mode': LEGATO, 'control.glide': 0.22, 'vca.spread': 0, 'lfo1.rate': 5.1, 'reverb.on': 1, 'reverb.size': 0.65, 'reverb.mix': 0.34, 'vca.level': 1,
  }, 'lfo1.out>filter.cv*0.004'),
  make('unison', 'Four-voice stack', 'Lead', 'Four stacked voices, wide and loud.', [55, 62], {
    'oscA.fine': -6, 'oscB.table': PRISM, 'oscB.position': 0.9, 'oscB.fine': 8, 'mixer.a': 0.7, 'mixer.b': 0.6, 'filter.cutoff': 3800, 'filter.env': 0.2, 'filter.res': 0.12, 'env2.sustain': 0.8, 'env2.release': 0.3, 'control.mode': UNISON, 'control.detune': 0.62, 'vca.spread': 0.9, 'vca.level': 0.6,
    'chorus.on': 1, 'chorus.mix': 0.3, 'reverb.on': 1, 'reverb.mix': 0.18,
  }),
  // ---- Pluck
  make('lantern', 'Paper lantern', 'Pluck', 'Glass partials with a warm tail.', [60, 67, 72, 75], {
    'mixer.a': 0.38, 'oscA.wave': SINE, 'mixer.b': 0.88, 'oscB.table': GLASS, 'oscB.position': 0.42, 'oscB.fine': 0, 'oscB.scan': -0.3, 'filter.cutoff': 4200, 'filter.env': 0.3, 'filter.res': 0.05, 'env1.attack': 0.001, 'env1.decay': 0.3, 'env1.sustain': 0,
    'env2.attack': 0.001, 'env2.decay': 1.1, 'env2.sustain': 0, 'env2.release': 0.9, 'vca.spread': 0.6, 'vca.velocity': 0.7, 'delay.on': 1, 'delay.time': syncTime(5), 'delay.feedback': 0.4, 'delay.mix': 0.26, 'reverb.on': 1, 'reverb.size': 0.62, 'reverb.mix': 0.3,
  }),
  make('nightbus', 'Bus window', 'Pluck', 'Tight saw pluck with dotted echoes. Hold a chord.', [57, 64, 72], {
    'oscA.fine': -5, 'oscB.table': PRISM, 'oscB.position': 0.85, 'oscB.fine': 7, 'mixer.a': 0.62, 'mixer.b': 0.55, 'filter.cutoff': 700, 'filter.res': 0.3, 'filter.env': 0.42, 'filter.track': 0.5, 'filter.drive': 0.3, 'env1.attack': 0.001, 'env1.decay': 0.3, 'env1.sustain': 0,
    'env2.attack': 0.002, 'env2.decay': 0.85, 'env2.sustain': 0, 'env2.release': 0.35, 'vca.spread': 0.55, 'delay.on': 1, 'delay.time': syncTime(5), 'delay.feedback': 0.45, 'delay.mix': 0.32, 'reverb.on': 1, 'reverb.mix': 0.2,
  }, 'control.velocity>filter.cv*0.25'),
  make('kalimba', 'Tin thumb', 'Pluck', 'A small metal tongue, struck by velocity.', [60, 64, 67, 71], {
    'oscA.wave': SINE, 'oscA.fm': 0.3, 'oscB.table': GLASS, 'oscB.position': 0.7, 'oscB.octave': 3, 'oscB.tune': 7, 'oscB.fine': 0, 'mixer.a': 0.85, 'filter.cutoff': 6000, 'filter.env': 0, 'filter.res': 0, 'env1.attack': 0.001, 'env1.decay': 0.09, 'env1.sustain': 0,
    'env2.attack': 0.001, 'env2.decay': 0.8, 'env2.sustain': 0, 'env2.release': 0.6, 'vca.velocity': 0.8, 'util.b': 0.9, 'util.a': 0, 'reverb.on': 1, 'reverb.size': 0.35, 'reverb.mix': 0.22,
  }),
  make('arpeggio', 'Stairwell', 'Arp', 'Arpeggiator climbing two octaves. Hold three notes.', [48, 55, 63], {
    'arp.on': 1, 'arp.octaves': 2, 'arp.rate': 2, 'arp.gate': 0.45, 'oscA.wave': PULSE, 'oscA.width': 0.32, 'mixer.a': 0.7, 'mixer.sub': 0.3, 'filter.cutoff': 900, 'filter.res': 0.35, 'filter.env': 0.35, 'env1.decay': 0.2, 'env1.sustain': 0.05, 'env2.decay': 0.4, 'env2.sustain': 0.2, 'env2.release': 0.2,
    'lfo2.rate': 0.12, 'chorus.on': 1, 'delay.on': 1, 'delay.time': syncTime(3), 'delay.mix': 0.28, 'reverb.on': 1, 'reverb.mix': 0.2,
  }, 'lfo2.out>filter.cv*0.18'),
  // ---- Pad
  make('harbour', 'Harbour fog', 'Pad', 'Wide, slow and dark. The filter breathes.', [48, 55, 60, 63, 67], {
    'oscA.fine': -8, 'oscB.table': PRISM, 'oscB.position': 0.7, 'oscB.fine': 9, 'oscB.scan': 0.2, 'mixer.a': 0.55, 'mixer.b': 0.6, 'mixer.sub': 0.25, 'filter.cutoff': 760, 'filter.res': 0.12, 'filter.env': 0.18, 'env1.attack': 1.6, 'env1.decay': 3, 'env1.sustain': 0.6, 'env1.release': 2.5,
    'env2.attack': 0.9, 'env2.sustain': 0.9, 'env2.release': 2.2, 'vca.spread': 0.9, 'lfo2.rate': 0.11, 'chorus.on': 1, 'chorus.mix': 0.5, 'reverb.on': 1, 'reverb.size': 0.78, 'reverb.mix': 0.38,
  }, 'lfo2.out>filter.cv*0.12'),
  make('choir', 'Seven voices', 'Pad', 'The choir sample, looped, with a vowel table underneath.', [48, 55, 60, 64], {
    'mixer.a': 0, 'mixer.b': 0.22, 'mixer.sampler': 0.8, 'sampler.sample': CHOIR, 'sampler.mode': 1, 'sampler.start': 0.12, 'sampler.length': 0.8, 'oscB.table': VOWEL, 'oscB.position': 0.1, 'oscB.scan': 0.12, 'filter.cutoff': 4600, 'filter.env': 0, 'filter.res': 0,
    'env2.attack': 0.35, 'env2.sustain': 1, 'env2.release': 1.4, 'vca.spread': 0.8, 'reverb.on': 1, 'reverb.size': 0.82, 'reverb.mix': 0.42,
  }),
  make('strings', 'Worn reel', 'Pad', 'Tape strings with wow, best in fourths and fifths.', [48, 55, 62, 65], {
    'mixer.a': 0, 'mixer.sampler': 0.85, 'sampler.sample': TAPE, 'sampler.mode': 1, 'sampler.start': 0.1, 'sampler.length': 0.85, 'filter.cutoff': 3400, 'filter.env': 0.05, 'filter.res': 0, 'env2.attack': 0.22, 'env2.sustain': 1, 'env2.release': 0.8, 'vca.spread': 0.7,
    'phaser.on': 1, 'phaser.rate': 0.09, 'phaser.depth': 0.5, 'phaser.feedback': 0.2, 'phaser.mix': 0.35, 'reverb.on': 1, 'reverb.size': 0.6, 'reverb.mix': 0.26,
  }),
  make('pump', 'Tide table', 'Pad', 'A chord that ducks on every beat, locked to tempo.', [45, 52, 57, 60, 64], {
    'oscA.fine': -7, 'oscB.table': PRISM, 'oscB.position': 1, 'oscB.fine': 8, 'mixer.a': 0.6, 'mixer.b': 0.6, 'filter.cutoff': 1500, 'filter.res': 0.1, 'filter.env': 0.1, 'env2.attack': 0.1, 'env2.sustain': 0.95, 'env2.release': 0.7, 'vca.spread': 0.85,
    'lfo1.shape': 2, 'lfo1.sync': 1, 'lfo1.rate': syncRate(6), 'lfo1.depth': 1, 'chorus.on': 1, 'chorus.mix': 0.5, 'reverb.on': 1, 'reverb.size': 0.55, 'reverb.mix': 0.24,
  }, 'lfo1.out>vca.am*-0.72'),
  // ---- Texture
  make('cloud', 'Slow glass', 'Texture', 'Choir grains stretched into weather.', [48, 60, 67], {
    'mixer.a': 0, 'mixer.grains': 0.9, 'sampler.sample': CHOIR, 'grains.position': 0.4, 'grains.size': 0.32, 'grains.density': 22, 'grains.spray': 0.5, 'grains.scatter': 0, 'filter.cutoff': 3600, 'filter.env': 0, 'filter.res': 0.05, 'env2.attack': 1.2, 'env2.sustain': 1, 'env2.release': 3, 'vca.spread': 0.9, 'lfo2.rate': 0.05,
    'delay.on': 1, 'delay.time': syncTime(7), 'delay.feedback': 0.5, 'delay.mix': 0.25, 'reverb.on': 1, 'reverb.size': 0.92, 'reverb.damp': 0.35, 'reverb.mix': 0.5,
  }, 'lfo2.out>grains.position*0.3 lfo2.out>filter.cv*0.1'),
  make('shards', 'Broken bottles', 'Texture', 'Short bottle grains scattered in pitch.', [60, 67], {
    'mixer.a': 0, 'mixer.grains': 0.95, 'sampler.sample': BOTTLE, 'grains.position': 0.15, 'grains.size': 0.035, 'grains.density': 14, 'grains.spray': 0.3, 'grains.tune': 12, 'grains.scatter': 0.5, 'filter.mode': HIGH, 'filter.cutoff': 380, 'filter.env': 0, 'filter.res': 0.1,
    'env2.attack': 0.2, 'env2.sustain': 1, 'env2.release': 1.5, 'vca.spread': 1, 'delay.on': 1, 'delay.time': syncTime(3), 'delay.feedback': 0.62, 'delay.mix': 0.4, 'reverb.on': 1, 'reverb.size': 0.75, 'reverb.mix': 0.4,
  }),
  make('drone', 'Closed loop drone', 'Texture', 'The filter feeds itself through the mixer. Hold one low note and touch nothing.', [36], {
    'oscA.octave': 1, 'mixer.a': 0.4, 'mixer.noise': 0.72, 'filter.mode': LP12, 'filter.cutoff': 340, 'filter.res': 0.6, 'filter.env': 0, 'filter.drive': 0.7, 'env2.attack': 1, 'env2.sustain': 1, 'env2.release': 2, 'lfo2.rate': 0.07, 'lfo1.shape': 4, 'lfo1.rate': 0.6,
    'phaser.on': 1, 'phaser.rate': 0.05, 'reverb.on': 1, 'reverb.size': 0.7, 'reverb.mix': 0.34, 'drive.on': 1, 'drive.amount': 0.3, 'drive.tone': 0.35,
  }, 'filter.out>mixer.noise*0.9 lfo2.out>filter.cv*0.25'),
  make('static', 'Shortwave noise', 'Texture', 'Sample-and-hold steers a band-pass across noise, in time.', [48, 60], {
    'mixer.a': 0.2, 'mixer.noise': 0.8, 'noise.color': 0, 'noise.slew': 0.12, 'oscA.wave': SINE, 'filter.mode': BAND, 'filter.cutoff': 1300, 'filter.res': 0.82, 'filter.env': 0, 'env2.attack': 0.05, 'env2.sustain': 1, 'env2.release': 0.6, 'delay.on': 1, 'delay.time': syncTime(4), 'delay.mix': 0.35, 'reverb.on': 1, 'reverb.mix': 0.3, 'vca.level': 0.9,
  }, 'noise.hold>filter.cv*0.6'),
  // ---- Drums
  make('kit', 'Desk kit', 'Drums', 'Twelve synthesized hits. C kick, D snare, F sharp hat.', [60, 62, 66, 63], {
    'mixer.a': 0, 'mixer.sampler': 1, 'sampler.sample': KIT, 'sampler.level': 1, 'filter.cutoff': 18000, 'filter.env': 0, 'filter.res': 0, 'filter.track': 0, 'filter.drive': 0.15, 'env2.attack': 0.001, 'env2.sustain': 1, 'env2.release': 1.8, 'vca.spread': 0.15, 'vca.velocity': 0.85, 'vca.level': 0.95,
    'drive.on': 1, 'drive.amount': 0.18, 'drive.tone': 0.9, 'drive.mix': 0.6, 'reverb.on': 1, 'reverb.size': 0.2, 'reverb.damp': 0.55, 'reverb.mix': 0.12,
  }),
  make('boom', 'Patched kick', 'Drums', 'A kick made from one sine and one envelope.', [48], {
    'oscA.wave': SINE, 'oscA.octave': 0, 'mixer.a': 1, 'filter.cutoff': 5000, 'filter.env': 0, 'filter.track': 0, 'filter.drive': 0.35, 'env1.attack': 0.001, 'env1.decay': 0.11, 'env1.sustain': 0, 'env2.attack': 0.001, 'env2.decay': 0.45, 'env2.sustain': 0, 'env2.release': 0.3, 'control.mode': MONO, 'vca.spread': 0, 'oscA.fm': 1, 'vca.level': 1,
  }, 'env1.out>oscA.fm*0.9'),
  make('hats', 'Patched hat', 'Drums', 'High-passed noise. Decay sets open or closed.', [60, 72], {
    'mixer.a': 0, 'mixer.noise': 1, 'noise.color': 0, 'filter.mode': HIGH, 'filter.cutoff': 7600, 'filter.res': 0.3, 'filter.env': 0, 'filter.track': 0, 'env2.attack': 0.001, 'env2.decay': 0.09, 'env2.sustain': 0, 'env2.release': 0.07, 'vca.velocity': 0.8, 'vca.spread': 0.3, 'vca.level': 1,
  }),
  // ==== The second collection, made for MK II
  // ---- Bass
  make('floor', 'Floor sub', 'Bass', 'A pure low sine you feel more than hear. Notes swell in and lean into each other.', [36, 41], {
    'oscA.wave': SINE, 'oscA.octave': 1, 'mixer.a': 1, 'filter.cutoff': 180, 'filter.res': 0, 'filter.env': 0,
    'env2.attack': 0.06, 'env2.sustain': 1, 'env2.release': 0.28, 'control.mode': LEGATO, 'control.glide': 0.22, 'vca.spread': 0, 'vca.velocity': 0.3,
  }),
  make('copper', 'Copper rain', 'Bass', 'A square wave pushed until the filter squeals. Hard notes open it.', [36, 48], {
    'oscA.wave': PULSE, 'oscA.octave': 1, 'mixer.a': 0.9, 'filter.cutoff': 190, 'filter.res': 0.9, 'filter.env': 0.62, 'filter.drive': 0.85, 'filter.track': 0.2, 'env1.attack': 0.001, 'env1.decay': 0.13, 'env1.sustain': 0,
    'env2.decay': 0.5, 'env2.sustain': 0.4, 'env2.release': 0.04, 'control.mode': LEGATO, 'control.glide': 0.24, 'vca.spread': 0, ...dirt(0.62, 0.7), ...echo(5, 0.3, 0.14),
  }, 'control.velocity>filter.cv*0.4'),
  make('elastic', 'Elastic band', 'Bass', 'A plucked rubber note that starts sharp and falls into tune.', [36, 43], {
    'oscA.wave': TRI, 'oscA.octave': 1, 'mixer.a': 1, 'filter.mode': LP12, 'filter.cutoff': 560, 'filter.res': 0.35, 'filter.env': 0.35, 'env1.attack': 0.001, 'env1.decay': 0.07, 'env1.sustain': 0,
    'env2.attack': 0.001, 'env2.decay': 0.42, 'env2.sustain': 0, 'env2.release': 0.12, 'control.mode': MONO, 'vca.spread': 0, 'vca.velocity': 0.7, 'util.a': 1, 'util.b': 0.42,
  }, bent),
  make('lowtalk', 'Low talk bass', 'Bass', 'A vowel that chews in eighth notes, locked to the song.', [31, 36], {
    'mixer.a': 0.25, 'oscA.octave': 1, 'mixer.b': 0.9, 'mixer.sub': 0.5, 'oscB.table': VOWEL, 'oscB.octave': 1, 'oscB.fine': 0, 'oscB.position': 0.45, 'oscB.scan': 0.45, 'filter.mode': LP12, 'filter.cutoff': 1100, 'filter.res': 0.25, 'filter.env': 0,
    'env2.sustain': 1, 'env2.release': 0.12, 'control.mode': LEGATO, 'control.glide': 0.1, 'vca.spread': 0, 'lfo1.shape': 1, 'lfo1.sync': 1, 'lfo1.rate': syncRate(4), ...dirt(0.5, 0.6),
  }, 'lfo1.out>oscB.scan lfo1.out>filter.cv*0.3'),
  make('corner', 'Corner organ bass', 'Bass', 'Three short organ pipes. The bass line of a small dance floor.', [36, 43], {
    'mixer.a': 0.85, 'oscA.wave': SINE, 'oscA.octave': 1, 'mixer.b': 1, 'oscB.table': DRAWBAR, 'oscB.position': 0.12, 'oscB.octave': 1, 'oscB.fine': 0, 'filter.cutoff': 1300, 'filter.res': 0.05, 'filter.env': 0.18, 'env1.decay': 0.09, 'env1.sustain': 0,
    'env2.attack': 0.001, 'env2.decay': 0.36, 'env2.sustain': 0.4, 'env2.release': 0.05, 'control.mode': MONO, 'vca.spread': 0,
  }),
  make('traffic', 'Traffic light bass', 'Bass', 'Stiff electro square, two octaves deep, over before it began.', [36, 48], {
    'oscA.wave': PULSE, 'oscA.width': 0.25, 'oscA.octave': 1, 'oscA.sub': 2, 'mixer.a': 0.7, 'mixer.sub': 0.75, 'filter.cutoff': 520, 'filter.res': 0.3, 'filter.env': 0.38, 'filter.drive': 0.3, 'env1.attack': 0.001, 'env1.decay': 0.09, 'env1.sustain': 0.1,
    'env2.attack': 0.001, 'env2.decay': 0.16, 'env2.sustain': 0.25, 'env2.release': 0.03, 'control.mode': MONO, 'vca.spread': 0, ...chor(0.22, 0.3),
  }),
  make('longneck', 'Long neck', 'Bass', 'A fretless line: slides far, sings in the middle. The mod wheel opens the throat.', [40, 45], {
    'oscA.wave': TRI, 'oscA.octave': 1, 'mixer.a': 0.8, 'mixer.b': 0.62, 'oscB.table': REED, 'oscB.position': 0.35, 'oscB.octave': 1, 'oscB.fine': 3, 'filter.mode': LP12, 'filter.cutoff': 420, 'filter.res': 0.42, 'filter.env': 0.16, 'filter.track': 0.8,
    'env1.attack': 0.05, 'env1.decay': 0.5, 'env1.sustain': 0.4, 'env2.attack': 0.02, 'env2.decay': 1.8, 'env2.sustain': 0.45, 'env2.release': 0.2, 'control.mode': LEGATO, 'control.glide': 0.42, 'vca.spread': 0, ...chor(0.35, 0.5, 0.3),
  }, 'control.mod>filter.cv*0.3'),
  // ---- Keys
  make('toyshop', 'Toy shop', 'Keys', 'A tiny piano with metal rods, never quite in tune with itself.', [60, 64, 67, 72], {
    'oscA.wave': SINE, 'oscA.octave': 3, 'mixer.a': 0.7, 'mixer.b': 0.42, 'oscB.table': ALLOY, 'oscB.position': 0.3, 'oscB.octave': 3, 'oscB.fine': 14, 'mixer.noise': 0.05, 'filter.cutoff': 7500, 'filter.res': 0, 'filter.env': 0,
    'env2.attack': 0.001, 'env2.decay': 0.55, 'env2.sustain': 0, 'env2.release': 0.4, 'vca.velocity': 0.8, 'util.a': 1, 'util.b': 0.02, ...hall(0.25, 0.18),
  }, 'control.pitch>util.a control.random>util.b util.sum>oscA.pitch'),
  make('eleventh', 'Eleventh floor organ', 'Keys', 'House organ with a knock on every key. Play short minor chords.', [48, 55, 58, 63], {
    'mixer.a': 0, 'mixer.b': 0.85, 'oscB.table': DRAWBAR, 'oscB.position': 0.75, 'oscB.fine': 0, 'oscB.scan': -0.6, 'mixer.noise': 0.08, 'filter.cutoff': 2600, 'filter.res': 0.15, 'filter.env': 0.25, 'env1.attack': 0.001, 'env1.decay': 0.06, 'env1.sustain': 0,
    'env2.attack': 0.001, 'env2.decay': 0.5, 'env2.sustain': 0.35, 'env2.release': 0.07, 'vca.velocity': 0.2, ...dirt(0.35, 0.6), ...hall(0.3, 0.16),
  }, 'env1.out>oscB.scan'),
  make('reedbox', 'Reed box', 'Keys', 'A reed electric piano: polite when touched, it barks when hit.', [48, 58, 62, 65], {
    'mixer.a': 0, 'mixer.b': 0.9, 'oscB.table': REED, 'oscB.position': 0.12, 'oscB.scan': 0.75, 'oscB.fine': 0, 'filter.cutoff': 1500, 'filter.env': 0.22, 'filter.res': 0.05, 'filter.drive': 0.6, 'filter.track': 0.7, 'env1.attack': 0.001, 'env1.decay': 0.35, 'env1.sustain': 0.1,
    'env2.attack': 0.001, 'env2.decay': 1.5, 'env2.sustain': 0.1, 'env2.release': 0.16, 'vca.velocity': 0.8, 'lfo1.rate': 5.6, 'lfo1.depth': 0.35, ...dirt(0.3, 0.5),
  }, 'control.velocity>oscB.scan lfo1.out>vca.am*0.6'),
  make('market', 'Winter market', 'Keys', 'Church bells heard from the next street, with a slow bronze tail.', [55, 62, 67, 70], {
    'oscA.wave': SINE, 'oscA.fm': 0.55, 'oscB.table': PRISM, 'oscB.position': 0, 'oscB.octave': 2, 'oscB.tune': 5, 'oscB.fine': 37, 'mixer.a': 0.8, 'mixer.b': 0.16, 'filter.cutoff': 8000, 'filter.env': 0, 'filter.res': 0, 'env1.attack': 0.001, 'env1.decay': 1.6, 'env1.sustain': 0.1,
    'env2.attack': 0.001, 'env2.decay': 4.5, 'env2.sustain': 0, 'env2.release': 3, 'vca.velocity': 0.7, 'vca.spread': 0.6, 'util.a': 0, 'util.b': 1, ...hall(0.85, 0.4, 0.55),
  }, 'util.b>vca.am*0.3'),
  make('quill', 'Quill', 'Keys', 'Harpsichord drawn with a thin pulse and a table an octave up. Every note is equally loud.', [48, 60, 64, 67], {
    'oscA.wave': PULSE, 'oscA.width': 0.08, 'mixer.a': 0.65, 'mixer.b': 0.4, 'oscB.table': REED, 'oscB.position': 1, 'oscB.octave': 3, 'oscB.fine': 2, 'filter.mode': HIGH, 'filter.cutoff': 420, 'filter.res': 0.1, 'filter.env': 0, 'filter.track': 0.5,
    'env2.attack': 0.001, 'env2.decay': 1.1, 'env2.sustain': 0, 'env2.release': 0.08, 'vca.velocity': 0, ...hall(0.38, 0.2),
  }),
  make('cassette', 'Cassette piano', 'Keys', 'The felt piano after thirty years in a glove box.', CMINOR, {
    'mixer.a': 0, 'mixer.sampler': 0.9, 'mixer.noise': 0.035, 'sampler.sample': FELT, 'filter.mode': LP12, 'filter.cutoff': 1150, 'filter.res': 0.2, 'filter.env': 0, 'filter.drive': 0.6, 'env2.sustain': 1, 'env2.release': 0.3, 'vca.velocity': 0.5,
    'lfo2.rate': 0.7, 'lfo2.shape': 1, 'util.a': 1, 'util.b': 0.018, ...dirt(0.45, 0.3), ...chor(0.3, 0.6, 0.25),
  }, 'control.pitch>util.a lfo2.out>util.b util.sum>sampler.pitch'),
  // ---- Lead
  make('lamppost', 'Lamp post', 'Lead', 'One soft square, alone at night. The mod wheel adds the shiver.', [67, 72], {
    'oscA.wave': PULSE, 'oscA.width': 0.5, 'mixer.a': 0.8, 'filter.cutoff': 1200, 'filter.res': 0.05, 'filter.env': 0.1, 'filter.track': 0.8, 'env2.attack': 0.03, 'env2.sustain': 0.85, 'env2.release': 0.3, 'control.mode': LEGATO, 'control.glide': 0.18, 'vca.spread': 0,
    ...echo(6, 0.35, 0.22, 0.35), ...hall(0.6, 0.28),
  }, 'control.mod>filter.cv*0.3'),
  make('motorway', 'Motorway sunset', 'Lead', 'Moving pulse width and long echoes. For melodies with the windows down.', [64, 71], {
    'oscA.wave': PULSE, 'oscA.width': 0.5, 'oscA.pwm': 0.7, 'oscA.fine': -7, 'mixer.a': 0.7, 'mixer.b': 0.5, 'oscB.table': PRISM, 'oscB.position': 1, 'oscB.octave': 3, 'oscB.fine': 7, 'filter.cutoff': 3000, 'filter.res': 0.18, 'filter.env': 0.15,
    'env1.attack': 0.08, 'env2.attack': 0.01, 'env2.sustain': 0.8, 'env2.release': 0.4, 'control.mode': MONO, 'control.glide': 0.14, 'vca.spread': 0, 'lfo1.rate': 0.9, 'lfo1.shape': 1, ...chor(0.45, 0.5), ...echo(5, 0.5, 0.32), ...hall(0.6, 0.2),
  }),
  make('bottleflute', 'Green glass', 'Lead', 'Breath across a bottle, tuned like a flute. Slurred notes slide.', [67, 74], {
    'mixer.a': 0, 'mixer.sampler': 0.9, 'mixer.noise': 0.04, 'sampler.sample': BOTTLE, 'sampler.mode': 2, 'sampler.start': 0.12, 'sampler.length': 0.75, 'filter.cutoff': 3800, 'filter.res': 0, 'filter.env': 0.08, 'env1.attack': 0.06,
    'env2.attack': 0.05, 'env2.sustain': 0.9, 'env2.release': 0.2, 'control.mode': LEGATO, 'control.glide': 0.12, 'vca.spread': 0, 'lfo1.rate': 5, 'util.a': 1, 'util.b': 0.008, ...hall(0.55, 0.3),
  }, 'control.pitch>util.a lfo1.out>util.b util.sum>sampler.pitch lfo1.out>vca.am*0.12'),
  make('grinder', 'Angle grinder', 'Lead', 'The filter is shaken by its own output. It fights back.', [48, 55], {
    'oscA.octave': 2, 'mixer.a': 0.8, 'mixer.b': 0.5, 'oscB.table': ALLOY, 'oscB.position': 0.8, 'oscB.octave': 1, 'oscB.fine': 0, 'filter.cutoff': 900, 'filter.res': 0.72, 'filter.env': 0.3, 'filter.drive': 0.9, 'env1.decay': 0.8, 'env1.sustain': 0.4,
    'env2.sustain': 0.9, 'env2.release': 0.12, 'control.mode': MONO, 'control.glide': 0.07, 'vca.spread': 0, ...dirt(0.8, 0.55), ...hall(0.4, 0.12),
  }, 'filter.out>filter.cv*0.28'),
  make('hands', 'Air theremin', 'Lead', 'A sine that slides everywhere, like an instrument nobody touches.', [69, 76], {
    'oscA.wave': SINE, 'mixer.a': 0.9, 'mixer.b': 0.08, 'oscB.table': REED, 'oscB.position': 0.2, 'oscB.fine': 0, 'filter.cutoff': 6000, 'filter.res': 0, 'filter.env': 0, 'env2.attack': 0.12, 'env2.sustain': 1, 'env2.release': 0.45, 'control.mode': LEGATO, 'control.glide': 0.62, 'vca.spread': 0,
    'lfo1.rate': 6.1, 'util.a': 1, 'util.b': 0.022, ...hall(0.7, 0.32),
  }, 'control.pitch>util.a lfo1.out>util.b util.sum>oscA.pitch lfo1.out>vca.am*0.15'),
  make('smalltalk', 'Small talk lead', 'Lead', 'Every note says a different vowel.', [57, 60, 64], {
    'mixer.a': 0, 'mixer.b': 0.9, 'oscB.table': VOWEL, 'oscB.position': 0.5, 'oscB.scan': 0.5, 'oscB.fine': 0, 'filter.cutoff': 5000, 'filter.res': 0.1, 'filter.env': 0.1, 'env1.attack': 0.03, 'env2.attack': 0.015, 'env2.decay': 0.4, 'env2.sustain': 0.7, 'env2.release': 0.1,
    'control.mode': LEGATO, 'control.glide': 0.16, 'vca.spread': 0, 'noise.slew': 0.35, ...dirt(0.25, 0.7), ...echo(3, 0.3, 0.18),
  }, 'control.random>oscB.scan'),
  make('doorbell', 'Broken doorbell', 'Lead', 'Two oscillators multiplied. Only their sums and differences are left.', [60, 65], {
    'oscA.wave': SINE, 'mixer.a': 0.9, 'oscB.table': PRISM, 'oscB.position': 0.1, 'oscB.octave': 2, 'oscB.tune': 6, 'oscB.fine': 21, 'filter.cutoff': 9000, 'filter.res': 0, 'filter.env': 0, 'env2.attack': 0.002, 'env2.decay': 0.9, 'env2.sustain': 0.3, 'env2.release': 0.4, 'control.mode': MONO, 'control.glide': 0.05, 'vca.spread': 0,
    ...echo(4, 0.45, 0.25), ...hall(0.5, 0.2),
  }, 'oscB.out>vca.am'),
  // ---- Pluck
  make('fence', 'Wire fence', 'Pluck', 'A string pulled sideways: hard sync, a falling pitch and dry air.', [55, 60, 62, 67], {
    'mixer.a': 0, 'mixer.b': 0.9, 'oscB.table': PRISM, 'oscB.position': 0.7, 'oscB.sync': 1, 'oscB.tune': 5, 'oscB.fine': 0, 'util.a': 1, 'util.b': 0.9, 'filter.cutoff': 2800, 'filter.res': 0.15, 'filter.env': 0.3, 'filter.track': 0.6, 'env1.attack': 0.001, 'env1.decay': 0.16, 'env1.sustain': 0,
    'env2.attack': 0.001, 'env2.decay': 0.55, 'env2.sustain': 0, 'env2.release': 0.2, 'vca.velocity': 0.8, ...hall(0.3, 0.15),
  }, 'control.pitch>util.a env1.out>util.b util.sum>oscB.pitch'),
  make('steps', 'Wooden steps', 'Pluck', 'Marimba bars: one deep partial, one two octaves up, both gone quickly.', [48, 55, 60, 64], {
    'oscA.wave': SINE, 'mixer.a': 0.9, 'oscB.table': PRISM, 'oscB.position': 0, 'oscB.octave': 4, 'oscB.fine': 0, 'mixer.b': 0.55, 'mixer.noise': 0.12, 'noise.color': 2, 'filter.mode': LP12, 'filter.cutoff': 900, 'filter.res': 0, 'filter.env': 0.55, 'filter.track': 1, 'env1.attack': 0.001, 'env1.decay': 0.045, 'env1.sustain': 0,
    'env2.attack': 0.001, 'env2.decay': 0.38, 'env2.sustain': 0, 'env2.release': 0.3, 'vca.velocity': 0.85, 'vca.spread': 0.5, ...hall(0.34, 0.2),
  }),
  make('fogchord', 'Fog signal', 'Pluck', 'A dub chord thrown into long echoes. Play it once and wait.', [45, 52, 55, 60], {
    'oscA.fine': -6, 'oscB.table': PRISM, 'oscB.position': 1, 'oscB.fine': 6, 'mixer.a': 0.9, 'mixer.b': 0.9, 'mixer.noise': 0.06, 'filter.mode': BAND, 'filter.cutoff': 620, 'filter.res': 0.5, 'filter.env': 0.24, 'env1.attack': 0.002, 'env1.decay': 0.16, 'env1.sustain': 0,
    'env2.attack': 0.002, 'env2.decay': 0.34, 'env2.sustain': 0, 'env2.release': 0.2, 'vca.spread': 0.5, 'lfo2.rate': 0.08, ...echo(5, 0.76, 0.5, 0.36), ...hall(0.8, 0.34, 0.6),
  }, 'lfo2.out>filter.cv*0.2'),
  make('saturday', 'Saturday stab', 'Pluck', 'One key plays a fifth. Three keys fill the room.', [48, 51, 58], {
    'oscA.wave': SAW, 'oscB.table': PRISM, 'oscB.position': 1, 'oscB.tune': 7, 'oscB.fine': 0, 'mixer.a': 0.7, 'mixer.b': 0.6, 'mixer.noise': 0.16, 'noise.color': 0, 'filter.cutoff': 1900, 'filter.res': 0.12, 'filter.env': 0.35, 'env1.attack': 0.001, 'env1.decay': 0.12, 'env1.sustain': 0.2,
    'env2.attack': 0.001, 'env2.decay': 0.22, 'env2.sustain': 0, 'env2.release': 0.12, 'vca.spread': 0.7, ...dirt(0.4, 0.7), ...hall(0.42, 0.26),
  }),
  make('icicles', 'Icicles', 'Pluck', 'Thin glass far above the music, echoing in triplets.', [72, 79, 84, 86], {
    'mixer.a': 0, 'mixer.b': 1, 'oscB.table': GLASS, 'oscB.position': 0.9, 'oscB.fine': 0, 'filter.mode': HIGH, 'filter.cutoff': 1400, 'filter.res': 0.2, 'filter.env': 0, 'env2.attack': 0.001, 'env2.decay': 0.3, 'env2.sustain': 0, 'env2.release': 0.3, 'vca.spread': 1, 'vca.velocity': 0.8,
    ...echo(3, 0.68, 0.45, 0.7), ...hall(0.9, 0.45, 0.2),
  }),
  make('muted', 'Muted wire', 'Pluck', 'A palm on the strings. Made for sixteenth notes under a melody.', [45, 52, 57], {
    'oscA.wave': SAW, 'mixer.a': 0.8, 'oscA.fine': 3, 'filter.cutoff': 260, 'filter.res': 0.1, 'filter.env': 0.44, 'filter.track': 0.7, 'filter.drive': 0.7, 'env1.attack': 0.001, 'env1.decay': 0.05, 'env1.sustain': 0, 'env2.attack': 0.001, 'env2.decay': 0.17, 'env2.sustain': 0, 'env2.release': 0.08,
    'vca.velocity': 0.75, ...phase(0.12, 0.4, 0.4), ...echo(2, 0.2, 0.18),
  }, 'control.velocity>filter.cv*0.25'),
  // ---- Arp
  make('arcade', 'Pocket arcade', 'Arp', 'Chords spelled so fast that they blur, as old game machines did it.', [60, 63, 67], {
    'arp.on': 1, 'arp.mode': 3, 'arp.rate': 0, 'arp.octaves': 1, 'arp.gate': 1, 'oscA.wave': PULSE, 'oscA.width': 0.25, 'mixer.a': 0.8, 'filter.cutoff': 12000, 'filter.res': 0, 'filter.env': 0, 'env2.attack': 0.001, 'env2.sustain': 1, 'env2.release': 0.02, 'vca.spread': 0, 'vca.velocity': 0.2,
  }),
  make('nightdrive', 'Night drive', 'Arp', 'An octave bass that runs by itself. Hold one low note.', [36, 48], {
    'arp.on': 1, 'arp.rate': 2, 'arp.octaves': 2, 'arp.gate': 0.6, 'oscA.octave': 1, 'oscA.fine': -5, 'oscB.table': PRISM, 'oscB.position': 1, 'oscB.octave': 1, 'oscB.fine': 6, 'mixer.a': 0.75, 'mixer.b': 0.6, 'filter.cutoff': 480, 'filter.res': 0.2, 'filter.env': 0.36, 'filter.drive': 0.3,
    'env1.attack': 0.001, 'env1.decay': 0.14, 'env1.sustain': 0.1, 'env2.decay': 0.3, 'env2.sustain': 0.4, 'env2.release': 0.05, 'vca.spread': 0.1, 'lfo2.sync': 1, 'lfo2.rate': syncRate(9), ...chor(0.3, 0.3),
  }, 'lfo2.out>filter.cv*0.15'),
  make('gutter', 'Gutter drops', 'Arp', 'Drops falling in no order over four octaves.', [48, 55, 62], {
    'arp.on': 1, 'arp.mode': 4, 'arp.rate': 3, 'arp.octaves': 4, 'arp.gate': 0.1, 'oscA.wave': SINE, 'mixer.a': 0.8, 'util.a': 1, 'util.b': 0.25, 'filter.cutoff': 5000, 'filter.res': 0, 'filter.env': 0, 'env1.attack': 0.001, 'env1.decay': 0.03, 'env1.sustain': 0, 'env2.attack': 0.001, 'env2.decay': 0.12, 'env2.sustain': 0, 'env2.release': 0.12,
    'vca.spread': 1, ...echo(5, 0.55, 0.35), ...hall(0.78, 0.4),
  }, bent),
  make('conveyor', 'Conveyor', 'Arp', 'A resonant line that opens over one bar, then starts again.', [36, 39, 43], {
    'arp.on': 1, 'arp.mode': 2, 'arp.rate': 2, 'arp.octaves': 1, 'arp.gate': 0.35, 'oscA.octave': 1, 'mixer.a': 0.85, 'filter.cutoff': 500, 'filter.res': 0.75, 'filter.env': 0.22, 'filter.drive': 0.6, 'env1.attack': 0.001, 'env1.decay': 0.1, 'env1.sustain': 0, 'env2.decay': 0.2, 'env2.sustain': 0.3, 'env2.release': 0.04,
    'vca.spread': 0, 'lfo2.shape': 2, 'lfo2.sync': 1, 'lfo2.rate': syncRate(9), ...dirt(0.45, 0.65), ...echo(5, 0.4, 0.2),
  }, 'lfo2.out>filter.cv*-0.4'),
  make('townclock', 'Town clock', 'Arp', 'Slow bells walking down a chord. Hold it and leave.', [60, 64, 67, 71], {
    'arp.on': 1, 'arp.mode': 1, 'arp.rate': 6, 'arp.octaves': 2, 'arp.gate': 0.2, 'oscA.wave': SINE, 'oscA.fm': 0.32, 'oscB.table': PRISM, 'oscB.position': 0, 'oscB.octave': 4, 'oscB.fine': 9, 'mixer.a': 0.8, 'filter.cutoff': 6000, 'filter.res': 0, 'filter.env': 0,
    'env2.attack': 0.001, 'env2.decay': 2.6, 'env2.sustain': 0, 'env2.release': 2.4, 'vca.spread': 0.8, ...hall(0.94, 0.5, 0.4),
  }),
  make('relay', 'Relay clicks', 'Arp', 'Triplet clicks whose colour is drawn by lot on every step.', [48, 60, 65], {
    'arp.on': 1, 'arp.mode': 3, 'arp.rate': 1, 'arp.octaves': 2, 'arp.gate': 0.25, 'oscB.table': ALLOY, 'oscB.position': 0.5, 'oscB.scan': 0.5, 'oscB.fine': 0, 'mixer.a': 0, 'mixer.b': 1, 'filter.mode': BAND, 'filter.cutoff': 1100, 'filter.res': 0.72, 'filter.env': 0.1, 'env1.decay': 0.05, 'env1.sustain': 0,
    'env2.attack': 0.001, 'env2.decay': 0.22, 'env2.sustain': 0, 'env2.release': 0.1, 'vca.spread': 0.9, ...echo(4, 0.5, 0.25), ...hall(0.3, 0.14),
  }, 'noise.hold>filter.cv*0.45 control.random>oscB.scan'),
  // ---- Pad
  make('windows', 'Street of windows', 'Pad', 'String machine: two pulses whose width never rests.', [48, 55, 60, 64, 67], {
    'oscA.wave': PULSE, 'oscA.pwm': 0.8, 'oscA.fine': -5, 'oscB.table': REED, 'oscB.position': 0.9, 'oscB.octave': 3, 'oscB.fine': 6, 'mixer.a': 0.65, 'mixer.b': 0.35, 'filter.mode': LP12, 'filter.cutoff': 2600, 'filter.res': 0, 'filter.env': 0, 'env2.attack': 0.35, 'env2.sustain': 0.95, 'env2.release': 1.1, 'vca.spread': 0.8,
    'lfo1.rate': 0.55, 'lfo1.shape': 1, ...chor(0.65, 0.65, 0.9), ...hall(0.55, 0.22),
  }),
  make('lake', 'Frozen lake', 'Pad', 'High glass that turns slowly in the light.', [60, 67, 72, 74], {
    'mixer.a': 0, 'mixer.b': 0.8, 'oscB.table': GLASS, 'oscB.position': 0.5, 'oscB.scan': 0.45, 'oscB.fine': 0, 'filter.cutoff': 7000, 'filter.env': 0, 'filter.res': 0, 'env2.attack': 1.8, 'env2.sustain': 0.9, 'env2.release': 3.2, 'vca.spread': 1, 'lfo2.rate': 0.16, 'lfo2.shape': 1, 'lfo1.rate': 0.31, 'lfo1.depth': 0.5,
    ...echo(7, 0.5, 0.22, 0.6), ...hall(0.95, 0.5, 0.2),
  }, 'lfo1.out>vca.am*0.5'),
  make('murmur', 'Murmur', 'Pad', 'A crowd two rooms away. The vowels drift, the words never come.', [45, 52, 57, 60], {
    'mixer.a': 0, 'mixer.b': 0.85, 'oscB.table': VOWEL, 'oscB.position': 0.5, 'oscB.scan': 0.5, 'mixer.noise': 0.06, 'filter.mode': LP12, 'filter.cutoff': 1500, 'filter.res': 0, 'filter.env': 0, 'env2.attack': 0.8, 'env2.sustain': 1, 'env2.release': 1.6, 'vca.spread': 0.9, 'lfo2.rate': 0.23, 'lfo1.rate': 0.37, 'lfo1.shape': 4, 'util.a': 0.12, 'util.b': 0,
    ...chor(0.6, 0.7, 0.35), ...hall(0.75, 0.36, 0.6),
  }, 'util.a>vca.am'),
  make('longtide', 'Long tide', 'Pad', 'A notch crosses the whole chord every twenty seconds.', [41, 48, 53, 57, 60], {
    'oscA.fine': -10, 'oscB.table': PRISM, 'oscB.position': 1, 'oscB.fine': 10, 'mixer.a': 0.65, 'mixer.b': 0.65, 'filter.mode': 4, 'filter.cutoff': 900, 'filter.res': 0.1, 'filter.env': 0, 'filter.track': 0, 'env2.attack': 0.6, 'env2.sustain': 1, 'env2.release': 1.8, 'vca.spread': 0.6, 'lfo2.rate': 0.05, 'lfo2.shape': 1,
    ...phase(0.04, 0.9, 0.42, 0.4), ...hall(0.7, 0.3),
  }, 'lfo2.out>filter.cv*0.5'),
  make('station', 'Empty station organ', 'Pad', 'An organ left on in a hall with a very long echo.', [48, 55, 60, 65], {
    'mixer.a': 0.3, 'oscA.wave': SINE, 'mixer.b': 0.7, 'oscB.table': DRAWBAR, 'oscB.position': 0.3, 'oscB.scan': 0.2, 'oscB.fine': 4, 'filter.cutoff': 1400, 'filter.env': 0, 'filter.res': 0, 'env2.attack': 0.25, 'env2.sustain': 1, 'env2.release': 0.8, 'vca.velocity': 0.2, 'lfo2.rate': 0.09, ...echo(8, 0.45, 0.2, 0.3), ...hall(1, 0.62, 0.7),
  }),
  make('twosuns', 'Two suns', 'Pad', 'Starts bright and sinks into itself. Each key carries its own fifth.', [43, 50, 58], {
    'oscA.fine': -4, 'oscB.table': PRISM, 'oscB.position': 0.95, 'oscB.tune': 7, 'oscB.fine': 4, 'mixer.a': 0.6, 'mixer.b': 0.5, 'mixer.sub': 0.3, 'filter.cutoff': 5200, 'filter.res': 0.3, 'filter.env': -0.6, 'env1.attack': 2.6, 'env1.sustain': 1, 'env1.release': 4, 'env2.attack': 0.04, 'env2.sustain': 0.9, 'env2.release': 2.5,
    'vca.spread': 0.8, ...chor(0.4, 0.5, 0.2), ...hall(0.85, 0.38),
  }),
  // ---- Texture
  make('attic', 'Attic wind', 'Texture', 'Air finding the gaps in a roof. Higher keys, smaller gaps.', [48, 55], {
    'mixer.a': 0, 'mixer.noise': 1, 'noise.color': 1, 'noise.slew': 1, 'filter.mode': BAND, 'filter.cutoff': 520, 'filter.res': 0.9, 'filter.env': 0, 'filter.track': 1, 'env2.attack': 1.4, 'env2.sustain': 1, 'env2.release': 2.4, 'vca.spread': 1, 'lfo1.shape': 0, 'lfo1.rate': 0.13, 'util.a': 0.16, 'util.b': 0.3, ...hall(0.8, 0.35),
  }, 'lfo1.out>util.a noise.hold>util.b util.sum>filter.cv lfo2.out>vca.am*0.4'),
  make('shingle', 'Shingle beach', 'Texture', 'Waves arrive, break and pull the stones back.', [60], {
    'mixer.a': 0, 'mixer.noise': 1, 'noise.color': 0, 'filter.mode': LP12, 'filter.cutoff': 900, 'filter.res': 0, 'filter.env': 0, 'filter.track': 0, 'env2.attack': 1, 'env2.sustain': 1, 'env2.release': 3, 'lfo2.rate': 0.14, 'lfo2.shape': 0, 'vca.spread': 0, ...chor(0.5, 1, 0.1), ...hall(0.5, 0.25, 0.3),
  }, 'lfo2.out>filter.cv*0.42 lfo2.out>vca.am*0.65'),
  make('powerlines', 'Power lines', 'Texture', 'Mains hum under a grey sky. Two notes close together start to beat.', [31, 32], {
    'oscA.wave': SAW, 'oscA.octave': 1, 'mixer.a': 0.5, 'mixer.b': 0.7, 'oscB.table': REED, 'oscB.position': 0.7, 'oscB.octave': 1, 'oscB.fine': 1, 'filter.mode': BAND, 'filter.cutoff': 480, 'filter.res': 0.5, 'filter.env': 0, 'env2.attack': 0.9, 'env2.sustain': 1, 'env2.release': 1.5, 'vca.spread': 1, 'lfo1.shape': 3, 'lfo1.rate': 25, 'lfo2.rate': 0.06,
    ...dirt(0.6, 0.4), ...hall(0.5, 0.2),
  }, 'lfo1.out>vca.am*0.35 lfo2.out>filter.cv*0.2'),
  make('foundreel', 'Found reel', 'Texture', 'Old strings read back in pieces, an octave too low.', [48, 55, 60], {
    'mixer.a': 0, 'mixer.grains': 0.95, 'sampler.sample': TAPE, 'grains.position': 0.5, 'grains.size': 0.45, 'grains.density': 7, 'grains.spray': 0.25, 'grains.tune': -12, 'filter.cutoff': 1900, 'filter.env': 0, 'filter.res': 0.1, 'env2.attack': 0.7, 'env2.sustain': 1, 'env2.release': 2.5, 'vca.spread': 0.8, 'lfo2.rate': 0.07,
    ...dirt(0.35, 0.35), ...hall(0.7, 0.35, 0.65),
  }, 'lfo2.out>grains.position*0.45'),
  make('dust', 'Dust in light', 'Texture', 'A few piano grains at a time, high up and turning.', [60, 64, 71], {
    'mixer.a': 0, 'mixer.grains': 0.95, 'sampler.sample': FELT, 'grains.position': 0.03, 'grains.size': 0.09, 'grains.density': 5, 'grains.spray': 0.06, 'grains.tune': 12, 'filter.cutoff': 8000, 'filter.env': 0, 'filter.res': 0, 'env2.attack': 0.3, 'env2.sustain': 1, 'env2.release': 2, 'vca.spread': 1, ...echo(6, 0.6, 0.4, 0.6), ...hall(0.9, 0.45, 0.3),
  }),
  make('ice', 'Voices under ice', 'Texture', 'The choir two octaves down, breathing out very slowly.', [48, 55], {
    'mixer.a': 0, 'mixer.sampler': 0.95, 'mixer.sub': 0.35, 'sampler.sample': CHOIR, 'sampler.tune': -24, 'sampler.mode': 2, 'sampler.start': 0.1, 'sampler.length': 0.85, 'filter.mode': LP12, 'filter.cutoff': 700, 'filter.res': 0.2, 'filter.env': 0, 'env2.attack': 1.6, 'env2.sustain': 1, 'env2.release': 3.5, 'vca.spread': 0.8, 'lfo2.rate': 0.09,
    ...phase(0.03, 0.6, 0.4), ...hall(1, 0.55, 0.6),
  }, 'lfo2.out>filter.cv*0.14'),
  make('hull', 'Steel hull drone', 'Texture', 'Steel plates groan against each other in the dark.', [36, 41], {
    'oscA.wave': SINE, 'oscA.octave': 1, 'oscA.fm': 0.7, 'oscB.table': ALLOY, 'oscB.position': 0.4, 'oscB.scan': 0.4, 'oscB.octave': 0, 'oscB.tune': 6, 'oscB.fine': 31, 'mixer.a': 0.8, 'mixer.b': 0.3, 'filter.cutoff': 1100, 'filter.res': 0.55, 'filter.env': 0, 'filter.drive': 0.4, 'env2.attack': 0.8, 'env2.sustain': 1, 'env2.release': 3, 'vca.spread': 0.9,
    'lfo2.shape': 4, 'lfo2.rate': 0.5, 'noise.slew': 0.9, ...echo(9, 0.5, 0.25, 0.3), ...hall(0.96, 0.5, 0.5),
  }, 'noise.hold>filter.cv*0.25'),
  make('machineshop', 'Machine shop', 'Texture', 'The drum kit ground into sparks. It almost keeps time.', [60], {
    'mixer.a': 0, 'mixer.grains': 1, 'sampler.sample': KIT, 'grains.position': 0.4, 'grains.size': 0.05, 'grains.density': 18, 'grains.spray': 0.9, 'filter.mode': LP12, 'filter.cutoff': 2400, 'filter.res': 0.45, 'filter.env': 0, 'filter.track': 0, 'env2.attack': 0.01, 'env2.sustain': 1, 'env2.release': 0.4, 'vca.spread': 1,
    ...dirt(0.7, 0.6), ...echo(2, 0.5, 0.35), ...hall(0.3, 0.2),
  }, 'noise.hold>filter.cv*0.4'),
  // ---- Effect
  make('liftoff', 'Lift-off riser', 'Effect', 'Hold a key for four seconds and everything rises.', [48], {
    'mixer.a': 0.6, 'mixer.noise': 0.6, 'noise.color': 0, 'filter.cutoff': 200, 'filter.res': 0.45, 'filter.env': 0.95, 'env1.attack': 4, 'env1.sustain': 1, 'env1.release': 0.3, 'env2.attack': 1.5, 'env2.sustain': 1, 'env2.release': 0.4, 'control.mode': MONO, 'vca.spread': 0, 'util.a': 1, 'util.b': 1, ...chor(0.5, 0.6), ...hall(0.7, 0.35),
  }, bent),
  make('lastfloor', 'Falling lift', 'Effect', 'Falls two octaves and lands with the lights out.', [72], {
    'oscA.fine': -8, 'mixer.a': 0.7, 'mixer.b': 0.4, 'oscB.table': REED, 'oscB.position': 0.8, 'oscB.fine': 0, 'filter.cutoff': 500, 'filter.res': 0.3, 'filter.env': 0.7, 'env1.attack': 0.001, 'env1.decay': 2.6, 'env1.sustain': 0, 'env2.attack': 0.001, 'env2.decay': 3.2, 'env2.sustain': 0, 'env2.release': 1, 'control.mode': MONO, 'vca.spread': 0,
    'util.a': 1, 'util.b': 0.98, 'util.offset': -0.98, ...echo(4, 0.5, 0.25, 0.4), ...hall(0.8, 0.35),
  }, `${bent} util.sum>oscB.pitch`),
  make('toyray', 'Toy ray', 'Effect', 'A plastic weapon with a fresh battery.', [72, 79], {
    'oscA.wave': PULSE, 'oscA.width': 0.4, 'mixer.a': 0.8, 'filter.cutoff': 9000, 'filter.res': 0.1, 'filter.env': 0, 'env1.attack': 0.001, 'env1.decay': 0.16, 'env1.sustain': 0, 'env2.attack': 0.001, 'env2.decay': 0.26, 'env2.sustain': 0, 'env2.release': 0.1, 'control.mode': MONO, 'vca.spread': 0, 'util.a': 0.6, 'util.b': 1, 'util.offset': 0.4,
    ...echo(1, 0.45, 0.3), ...hall(0.3, 0.12),
  }, bent),
  make('crossing', 'Railway crossing bell', 'Effect', 'Two notes a fourth apart, taking turns on the beat.', [67], {
    'oscA.wave': SINE, 'oscA.fm': 0.22, 'oscB.table': REED, 'oscB.position': 0.2, 'oscB.octave': 3, 'oscB.fine': 0, 'mixer.a': 0.85, 'filter.mode': BAND, 'filter.cutoff': 1500, 'filter.res': 0.1, 'filter.env': 0, 'filter.drive': 0.7, 'env2.sustain': 1, 'env2.release': 0.15, 'control.mode': MONO, 'vca.spread': 0, 'lfo1.shape': 3, 'lfo1.sync': 1, 'lfo1.rate': syncRate(8), 'util.a': 1, 'util.b': 0.2083,
    ...echo(3, 0.25, 0.15), ...hall(0.6, 0.25),
  }, 'control.pitch>util.a lfo1.out>util.b util.sum>oscA.pitch'),
  make('answering', 'Computer talk', 'Effect', 'Hold a key: a computer thinks aloud in sixteenth notes.', [60], {
    'oscA.wave': PULSE, 'mixer.a': 0.75, 'filter.mode': LP12, 'filter.cutoff': 3200, 'filter.res': 0.35, 'filter.env': 0, 'env2.attack': 0.001, 'env2.sustain': 1, 'env2.release': 0.08, 'control.mode': MONO, 'vca.spread': 0, 'util.a': 1, 'util.b': 0.9, 'lfo1.shape': 3, 'lfo1.sync': 1, 'lfo1.rate': syncRate(2), ...echo(5, 0.4, 0.25), ...hall(0.25, 0.12),
  }, 'control.pitch>util.a noise.hold>util.b util.sum>oscA.pitch lfo1.out>vca.am*-0.9'),
  make('hatch', 'Hatch slam', 'Effect', 'A heavy door closes somewhere below. Leave it room.', [36], {
    'oscA.wave': SINE, 'oscA.octave': 1, 'mixer.a': 1, 'mixer.noise': 0.5, 'noise.color': 2, 'filter.cutoff': 340, 'filter.res': 0.1, 'filter.env': 0.6, 'filter.drive': 0.8, 'env1.attack': 0.001, 'env1.decay': 0.14, 'env1.sustain': 0, 'env2.attack': 0.001, 'env2.decay': 0.7, 'env2.sustain': 0, 'env2.release': 0.6, 'control.mode': MONO, 'vca.spread': 0, 'util.a': 1, 'util.b': 0.8,
    ...dirt(0.5, 0.4, 0.6), ...hall(1, 0.55, 0.75),
  }, bent),
  make('insects', 'Night insects', 'Effect', 'A field after dark. Each key wakes another one.', [84, 87, 91], {
    'oscA.wave': TRI, 'oscA.octave': 4, 'mixer.a': 0.45, 'mixer.noise': 0.5, 'noise.color': 0, 'filter.mode': BAND, 'filter.cutoff': 5200, 'filter.res': 0.8, 'filter.env': 0, 'filter.track': 0.3, 'env2.attack': 0.4, 'env2.sustain': 1, 'env2.release': 0.8, 'vca.spread': 1, 'lfo1.shape': 3, 'lfo1.rate': 23, 'lfo2.shape': 3, 'lfo2.rate': 1.7, 'util.a': 0.5, 'util.b': 0.5, 'util.offset': -0.1,
    ...hall(0.6, 0.3, 0.1),
  }, 'lfo1.out>util.a lfo2.out>util.b util.sum>vca.am'),
  // ---- Drums
  make('snare', 'Patched snare', 'Drums', 'A falling triangle for the skin, noise for the wires.', [60, 64], {
    'oscA.wave': TRI, 'oscA.tune': -5, 'mixer.a': 0.95, 'mixer.noise': 0.95, 'noise.color': 0, 'filter.mode': LP12, 'filter.cutoff': 5200, 'filter.res': 0.1, 'filter.env': 0.2, 'filter.drive': 0.4, 'env1.attack': 0.001, 'env1.decay': 0.035, 'env1.sustain': 0, 'env2.attack': 0.001, 'env2.decay': 0.17, 'env2.sustain': 0, 'env2.release': 0.12, 'vca.spread': 0, 'vca.velocity': 0.8,
    'util.a': 0.4, 'util.b': 0.9, ...dirt(0.25, 0.8, 0.5), ...hall(0.22, 0.14),
  }, bent),
  make('tom', 'Patched tom', 'Drums', 'A hollow round drum. It follows the keys, so it can play a line.', [43, 48, 53], {
    'oscA.wave': SINE, 'mixer.a': 1, 'mixer.noise': 0.1, 'noise.color': 2, 'filter.cutoff': 1400, 'filter.res': 0, 'filter.env': 0.2, 'filter.drive': 0.15, 'env1.attack': 0.001, 'env1.decay': 0.09, 'env1.sustain': 0, 'env2.attack': 0.001, 'env2.decay': 0.34, 'env2.sustain': 0, 'env2.release': 0.25, 'vca.velocity': 0.85, 'vca.spread': 0.6, 'util.a': 1, 'util.b': 0.6, ...hall(0.35, 0.18),
  }, bent),
  make('concrete', 'Concrete kit', 'Drums', 'The desk kit slowed down, overdriven and moved to an underpass.', [60, 62, 66, 64], {
    'mixer.a': 0, 'mixer.sampler': 1, 'sampler.sample': KIT, 'sampler.level': 1, 'sampler.tune': -7, 'filter.mode': LP12, 'filter.cutoff': 6500, 'filter.env': 0, 'filter.res': 0.15, 'filter.track': 0, 'filter.drive': 0.6, 'env2.attack': 0.001, 'env2.decay': 0.4, 'env2.sustain': 0, 'env2.release': 0.4, 'vca.spread': 0.1, 'vca.velocity': 0.8,
    ...dirt(0.55, 0.6, 0.75), ...hall(0.55, 0.26, 0.6),
  }),
  make('ride', 'Scrap ride', 'Drums', 'Bent metal through a high-pass filter. Works as a ride or a bell.', [72, 77], {
    'oscA.wave': PULSE, 'oscA.octave': 4, 'oscA.fm': 0.9, 'oscB.table': ALLOY, 'oscB.position': 0.9, 'oscB.octave': 3, 'oscB.tune': 6, 'oscB.fine': 43, 'mixer.a': 1, 'mixer.b': 0.6, 'mixer.noise': 0.3, 'noise.color': 0, 'filter.mode': HIGH, 'filter.cutoff': 4200, 'filter.res': 0.15, 'filter.env': 0, 'filter.track': 0.2,
    'env2.attack': 0.001, 'env2.decay': 0.75, 'env2.sustain': 0, 'env2.release': 0.5, 'vca.velocity': 0.6, 'vca.spread': 0.4,
  }),
  make('change', 'Loose change clicks', 'Drums', 'Clicks and coins. No two hits are the same.', [60, 67, 72, 75], {
    'oscA.wave': SINE, 'oscA.octave': 4, 'mixer.a': 1, 'mixer.noise': 0.7, 'noise.color': 0, 'filter.mode': BAND, 'filter.cutoff': 2600, 'filter.res': 0.55, 'filter.env': 0.3, 'env1.attack': 0.001, 'env1.decay': 0.01, 'env1.sustain': 0, 'env2.attack': 0.001, 'env2.decay': 0.17, 'env2.sustain': 0, 'env2.release': 0.04, 'vca.velocity': 0.8, 'vca.spread': 1,
    ...dirt(0.45, 0.75), 'util.a': 0.3, 'util.b': 1, ...echo(1, 0.3, 0.16), ...hall(0.15, 0.12),
  }, 'control.pitch>util.a control.random>util.b util.sum>oscA.pitch control.random>filter.cv*0.4'),
  make('warehouse', 'Warehouse kick', 'Drums', 'A hard kick and the rumble it leaves in a big building.', [36], {
    'oscA.wave': SINE, 'mixer.a': 1, 'filter.cutoff': 700, 'filter.res': 0, 'filter.env': 0.5, 'filter.drive': 0.55, 'env1.attack': 0.001, 'env1.decay': 0.05, 'env1.sustain': 0, 'env2.attack': 0.001, 'env2.decay': 0.44, 'env2.sustain': 0, 'env2.release': 0.24, 'control.mode': MONO, 'vca.spread': 0, 'util.a': 1, 'util.b': 1, 'oscA.tune': -3, 'oscA.octave': 2,
    ...dirt(0.5, 0.4, 0.6), ...echo(2, 0.45, 0.3, 0.1), ...hall(0.75, 0.3, 0.95),
  }, bent),
  // ==== Added for 2.1: kinds of sound that were missing
  // ---- Bass
  make('steelcap', 'Steel cap', 'Bass', 'Short, hard and always on the beat. Play straight sixteenths.', [36, 39], {
    'oscA.wave': PULSE, 'oscA.octave': 1, 'oscA.width': 0.34, 'oscA.fine': -5, 'oscB.table': PRISM, 'oscB.position': 1, 'oscB.octave': 1, 'oscB.fine': 6, 'mixer.a': 0.75, 'mixer.b': 0.6, 'filter.cutoff': 420, 'filter.res': 0.38, 'filter.env': 0.5, 'filter.drive': 0.6,
    'env1.attack': 0.001, 'env1.decay': 0.09, 'env1.sustain': 0.05, 'env2.attack': 0.001, 'env2.decay': 0.22, 'env2.sustain': 0.2, 'env2.release': 0.04, 'control.mode': MONO, 'vca.spread': 0, ...dirt(0.4, 0.6, 0.7),
  }, 'control.velocity>filter.cv*0.3'),
  make('vinylseat', 'Vinyl seat', 'Bass', 'Made for octaves: low note, high note, all the way down the coast.', [36, 48], {
    'oscA.wave': SAW, 'oscA.octave': 1, 'mixer.a': 0.8, 'mixer.sub': 0.35, 'oscA.sub': 1, 'filter.cutoff': 700, 'filter.res': 0.22, 'filter.env': 0.36, 'filter.track': 0.5, 'env1.attack': 0.001, 'env1.decay': 0.16, 'env1.sustain': 0.1, 'env2.attack': 0.001, 'env2.decay': 0.35, 'env2.sustain': 0.35, 'env2.release': 0.07,
    'control.mode': MONO, 'vca.spread': 0, ...chor(0.22, 0.3, 0.5),
  }),
  make('wasp', 'Wasp in a jar', 'Bass', 'FM growl behind a moving notch. Hold it and it changes shape.', [36, 34], {
    'oscA.wave': SAW, 'oscA.octave': 1, 'oscA.fm': 0.3, 'oscB.table': VOWEL, 'oscB.position': 0.3, 'oscB.scan': 0.5, 'oscB.octave': 1, 'oscB.fine': 7, 'mixer.a': 0.8, 'mixer.b': 0.55, 'mixer.sub': 0.5, 'filter.mode': 4, 'filter.cutoff': 620, 'filter.res': 0.5, 'filter.env': 0, 'filter.drive': 0.7,
    'env2.attack': 0.004, 'env2.sustain': 0.95, 'env2.release': 0.1, 'control.mode': LEGATO, 'control.glide': 0.12, 'vca.spread': 0, 'lfo1.sync': 1, 'lfo1.rate': syncRate(4), 'lfo2.sync': 1, 'lfo2.rate': syncRate(7), ...dirt(0.6, 0.5, 0.8),
  }, 'lfo1.out>filter.cv*0.32'),
  make('trunk', 'Trunk lid', 'Bass', 'A long falling boom with a click on top. Tuned, so it plays the bass line too.', [36, 31], {
    'oscA.wave': SINE, 'oscA.octave': 1, 'mixer.a': 1, 'filter.cutoff': 2600, 'filter.res': 0, 'filter.env': 0.2, 'filter.drive': 0.35, 'env1.attack': 0.001, 'env1.decay': 0.045, 'env1.sustain': 0, 'env2.attack': 0.001, 'env2.decay': 1.9, 'env2.sustain': 0, 'env2.release': 0.4, 'control.mode': MONO, 'vca.spread': 0, 'util.a': 1, 'util.b': 0.8,
    ...dirt(0.3, 0.35, 0.6),
  }, bent),
  // ---- Keys, leads and plucks
  make('motel', 'Motel lobby', 'Keys', 'Metal bars and a slow fan. The tremolo never stops.', [53, 60, 64, 67, 71], {
    'oscA.wave': SINE, 'oscA.fm': 0.05, 'oscB.table': PRISM, 'oscB.position': 0, 'oscB.octave': 4, 'oscB.fine': 0, 'mixer.a': 0.85, 'mixer.b': 0.16, 'filter.cutoff': 4800, 'filter.env': 0.18, 'filter.res': 0, 'env1.attack': 0.001, 'env1.decay': 0.12, 'env1.sustain': 0, 'env2.attack': 0.001, 'env2.decay': 3.2, 'env2.sustain': 0, 'env2.release': 1.1, 'vca.velocity': 0.7, 'vca.spread': 0.6,
    'lfo1.rate': 3.8, 'lfo1.depth': 0.4, ...hall(0.5, 0.26),
  }, 'lfo1.out>vca.am'),
  make('loadingbay', 'Loading bay', 'Lead', 'The rave hoover: detuned pulses that dive into every note.', [57, 60], {
    'oscA.wave': PULSE, 'oscA.width': 0.5, 'oscA.pwm': 0.42, 'oscB.table': PRISM, 'oscB.position': 1, 'oscB.octave': 1, 'oscB.fine': 12, 'mixer.a': 0.7, 'mixer.b': 0.6, 'mixer.sub': 0.4, 'oscA.sub': 1, 'filter.cutoff': 4200, 'filter.res': 0.1, 'filter.env': 0.1, 'env1.attack': 0.001, 'env1.decay': 0.14, 'env1.sustain': 0, 'env2.attack': 0.004, 'env2.sustain': 0.9, 'env2.release': 0.22,
    'control.mode': UNISON, 'control.detune': 0.55, 'control.glide': 0.14, 'vca.spread': 0.7, 'lfo1.shape': TRI, 'lfo1.rate': 5.6, 'util.a': 1, 'util.b': 0.42, ...chor(0.45, 0.5, 0.9), ...dirt(0.25, 0.7, 0.5), ...hall(0.45, 0.18),
  }, bent),
  make('rosin', 'Rosin', 'Lead', 'One bowed string. Slur the notes; the vibrato is already there.', [62, 69], {
    'oscA.wave': SAW, 'mixer.a': 0.72, 'mixer.b': 0.4, 'oscB.table': REED, 'oscB.position': 0.35, 'oscB.fine': 0, 'mixer.noise': 0.03, 'noise.color': 1, 'filter.mode': LP12, 'filter.cutoff': 1500, 'filter.res': 0.18, 'filter.env': 0.16, 'filter.track': 0.55, 'env1.attack': 0.14, 'env1.decay': 0.7, 'env1.sustain': 0.6, 'env2.attack': 0.09, 'env2.sustain': 0.9, 'env2.release': 0.24,
    'control.mode': LEGATO, 'control.glide': 0.1, 'vca.spread': 0, 'lfo1.rate': 5.7, 'util.a': 1, 'util.b': 0.011, ...hall(0.55, 0.28),
  }, 'control.pitch>util.a lfo1.out>util.b util.sum>oscA.pitch control.velocity>filter.cv*0.2'),
  make('tinsoldier', 'Tin soldier', 'Lead', 'A small trumpet. Play harder and it opens up.', [67, 72], {
    'oscA.wave': SAW, 'mixer.a': 0.85, 'filter.cutoff': 700, 'filter.res': 0.12, 'filter.env': 0.46, 'filter.track': 0.7, 'filter.drive': 0.2, 'env1.attack': 0.045, 'env1.decay': 0.28, 'env1.sustain': 0.55, 'env2.attack': 0.018, 'env2.decay': 0.3, 'env2.sustain': 0.85, 'env2.release': 0.12, 'control.mode': LEGATO, 'control.glide': 0.05, 'vca.spread': 0, 'vca.velocity': 0.7,
    'lfo1.rate': 5.2, ...echo(4, 0.25, 0.12), ...hall(0.45, 0.22),
  }, 'control.velocity>filter.cv*0.3 lfo1.out>vca.am*0.1'),
  make('bluehour', 'Blue hour', 'Pluck', 'Wide and bright, with an echo that answers a beat and a half later.', [60, 64, 67, 72], {
    'oscA.wave': SAW, 'oscA.fine': -11, 'oscB.table': PRISM, 'oscB.position': 1, 'oscB.fine': 12, 'mixer.a': 0.65, 'mixer.b': 0.65, 'filter.cutoff': 1500, 'filter.drive': 0.45, 'filter.res': 0.15, 'filter.env': 0.34, 'filter.track': 0.4, 'env1.attack': 0.001, 'env1.decay': 0.34, 'env1.sustain': 0.1, 'env2.attack': 0.003, 'env2.decay': 0.9, 'env2.sustain': 0.12, 'env2.release': 0.4, 'vca.spread': 0.9, 'vca.velocity': 0.6,
    ...dirt(0.3, 0.7, 0.6), ...chor(0.35, 0.4), ...echo(7, 0.45, 0.3), ...hall(0.6, 0.24),
  }),
  make('pinched', 'Pinched string', 'Pluck', 'A string section using its fingertips.', [55, 62, 67, 70], {
    'oscA.wave': TRI, 'mixer.a': 0.8, 'mixer.b': 0.34, 'oscB.table': REED, 'oscB.position': 0.25, 'oscB.fine': 4, 'mixer.noise': 0.06, 'noise.color': 1, 'filter.mode': LP12, 'filter.cutoff': 900, 'filter.res': 0.2, 'filter.env': 0.36, 'filter.track': 0.6, 'env1.attack': 0.001, 'env1.decay': 0.07, 'env1.sustain': 0, 'env2.attack': 0.002, 'env2.decay': 0.3, 'env2.sustain': 0, 'env2.release': 0.24, 'vca.spread': 0.7, 'vca.velocity': 0.8,
    ...hall(0.5, 0.3),
  }, 'control.velocity>filter.cv*0.25'),
  // ---- Arp, pads
  make('ladder', 'Ladder truck', 'Arp', 'A sequence that climbs for hours while the filter opens and closes.', [36, 43, 48, 51, 55], {
    'oscA.wave': SAW, 'oscA.fine': -5, 'oscB.table': PRISM, 'oscB.position': 0.7, 'oscB.fine': 6, 'mixer.a': 0.7, 'mixer.b': 0.55, 'filter.cutoff': 620, 'filter.res': 0.42, 'filter.env': 0.3, 'filter.track': 0.3, 'filter.drive': 0.3, 'env1.attack': 0.001, 'env1.decay': 0.13, 'env1.sustain': 0, 'env2.attack': 0.002, 'env2.decay': 0.28, 'env2.sustain': 0.1, 'env2.release': 0.12, 'vca.spread': 0.3,
    'arp.on': 1, 'arp.mode': 3, 'arp.rate': 2, 'arp.octaves': 1, 'arp.gate': 0.6, 'lfo2.rate': 0.06, ...echo(5, 0.5, 0.3), ...phase(0.08, 0.6, 0.3), ...hall(0.5, 0.18),
  }, 'lfo2.out>filter.cv*0.3'),
  make('railing', 'Brass railing', 'Pad', 'Slow synthetic brass. Each chord rises like a curtain.', [46, 53, 58, 62, 65], {
    'oscA.wave': SAW, 'oscA.fine': -6, 'oscB.table': PRISM, 'oscB.position': 1, 'oscB.fine': 7, 'mixer.a': 0.7, 'mixer.b': 0.65, 'filter.cutoff': 480, 'filter.res': 0.08, 'filter.env': 0.46, 'filter.track': 0.4, 'env1.attack': 0.32, 'env1.decay': 1.4, 'env1.sustain': 0.55, 'env1.release': 0.6, 'env2.attack': 0.06, 'env2.sustain': 0.9, 'env2.release': 0.5, 'vca.spread': 0.7, 'vca.velocity': 0.6,
    ...chor(0.3, 0.35), ...hall(0.6, 0.26),
  }, 'control.velocity>filter.cv*0.25'),
  make('blanket', 'Blanket', 'Pad', 'A wall of bent guitars with the amplifier in the next room.', [45, 52, 57, 61, 64], {
    'oscA.wave': SAW, 'oscA.fine': -16, 'oscB.table': PRISM, 'oscB.position': 0.9, 'oscB.fine': 18, 'mixer.a': 0.7, 'mixer.b': 0.7, 'mixer.noise': 0.05, 'noise.color': 1, 'filter.mode': LP12, 'filter.cutoff': 2300, 'filter.res': 0.05, 'filter.env': 0, 'filter.drive': 0.4, 'env2.attack': 0.35, 'env2.sustain': 1, 'env2.release': 1.3, 'vca.spread': 0.9, 'lfo1.rate': 0.7, 'util.a': 1, 'util.b': 0.028,
    ...dirt(0.75, 0.38, 0.85), ...chor(0.5, 0.6, 0.35), ...hall(0.82, 0.42, 0.55),
  }, 'control.pitch>util.a lfo1.out>util.b util.sum>oscA.pitch'),
  make('thread', 'Loose thread', 'Pad', 'Soft triangles on a tape that is not quite flat.', [52, 59, 64, 68], {
    'oscA.wave': TRI, 'mixer.a': 0.85, 'mixer.b': 0.25, 'oscB.table': GLASS, 'oscB.position': 0.1, 'oscB.fine': 0, 'filter.cutoff': 2100, 'filter.res': 0, 'filter.env': 0, 'env2.attack': 0.25, 'env2.decay': 2, 'env2.sustain': 0.7, 'env2.release': 1, 'vca.spread': 0.6, 'lfo1.shape': 4, 'lfo1.rate': 1.6, 'noise.slew': 0.8, 'util.a': 1, 'util.b': 0.016, 'lfo2.rate': 0.45,
    ...dirt(0.2, 0.4, 0.5), ...chor(0.4, 0.5, 0.4), ...hall(0.55, 0.3),
  }, 'control.pitch>util.a lfo2.out>util.b util.sum>oscA.pitch lfo1.out>vca.am*0.08'),
  // ---- Effects
  make('siren', 'Street corner siren', 'Effect', 'Hold a key: it wails. The echo does the rest.', [69], {
    'oscA.wave': PULSE, 'mixer.a': 0.7, 'filter.cutoff': 2600, 'filter.res': 0.2, 'filter.env': 0, 'env2.attack': 0.005, 'env2.sustain': 1, 'env2.release': 0.08, 'control.mode': MONO, 'vca.spread': 0, 'lfo1.shape': 1, 'lfo1.rate': 1.6, 'util.a': 1, 'util.b': 0.42, ...echo(5, 0.62, 0.42, 0.35), ...hall(0.4, 0.15),
  }, 'control.pitch>util.a lfo1.out>util.b util.sum>oscA.pitch'),
  make('inhale', 'Breath swell', 'Effect', 'Air rushes in, then stops. Hold it for a bar before a new part.', [60], {
    'mixer.a': 0, 'mixer.noise': 0.9, 'noise.color': 0, 'filter.mode': BAND, 'filter.cutoff': 300, 'filter.res': 0.35, 'filter.env': 0.85, 'filter.track': 0, 'env1.attack': 2.2, 'env1.sustain': 1, 'env2.attack': 2.4, 'env2.sustain': 1, 'env2.release': 0.03, 'control.mode': MONO, 'vca.spread': 0, ...phase(0.3, 0.7, 0.4), ...hall(0.4, 0.15),
  }),
  // ---- Drums
  make('clap', 'Patched clap', 'Drums', 'Several hands, never quite together: a fast ramp chops the noise.', [60], {
    'mixer.a': 0, 'mixer.noise': 1, 'noise.color': 0, 'filter.mode': BAND, 'filter.cutoff': 1500, 'filter.res': 0.12, 'filter.drive': 0.7, 'filter.env': 0, 'filter.track': 0, 'env1.attack': 0.001, 'env1.decay': 0.05, 'env1.sustain': 0, 'env2.attack': 0.001, 'env2.decay': 0.3, 'env2.sustain': 0, 'env2.release': 0.16, 'vca.velocity': 0.7, 'vca.spread': 0.2, 'vca.level': 1, 'lfo1.shape': 2, 'lfo1.rate': 40,
    ...dirt(0.6, 0.8, 1), ...hall(0.3, 0.2),
  }, 'control.gate>lfo1.reset lfo1.out>vca.am*-0.85'),
  make('rim', 'Stick on rim', 'Drums', 'A dry tick with a little wood in it.', [60, 65], {
    'oscA.wave': TRI, 'oscA.octave': 3, 'mixer.a': 1, 'mixer.b': 0.9, 'oscB.table': ALLOY, 'oscB.position': 0.4, 'oscB.octave': 3, 'oscB.tune': 5, 'oscB.fine': 0, 'filter.mode': BAND, 'filter.cutoff': 1900, 'filter.res': 0.3, 'filter.drive': 0.8, 'filter.env': 0, 'filter.track': 0.5, 'env2.attack': 0.001, 'env2.decay': 0.055, 'env2.sustain': 0, 'env2.release': 0.03, 'vca.velocity': 0.7, 'vca.spread': 0.2, 'vca.level': 1,
    ...dirt(0.55, 0.75, 1), ...hall(0.2, 0.1),
  }),
  make('openhat', 'Patched open hat', 'Drums', 'The same noise as the closed one, with six bits of metal and more time.', [60, 63], {
    'oscA.wave': PULSE, 'oscA.octave': 4, 'oscA.fm': 0.7, 'oscB.table': ALLOY, 'oscB.position': 0.7, 'oscB.octave': 4, 'oscB.tune': 7, 'oscB.fine': 31, 'mixer.a': 0.4, 'mixer.noise': 0.9, 'noise.color': 0, 'filter.mode': HIGH, 'filter.cutoff': 8200, 'filter.res': 0.2, 'filter.env': 0, 'filter.track': 0, 'env2.attack': 0.001, 'env2.decay': 0.42, 'env2.sustain': 0, 'env2.release': 0.1, 'control.mode': MONO, 'vca.velocity': 0.7, 'vca.spread': 0, 'vca.level': 1,
  }),
  make('cowbell', 'Patched cowbell', 'Drums', 'Two square waves a little more than a fifth apart. More is always possible.', [72], {
    'oscA.wave': PULSE, 'oscB.table': PRISM, 'oscB.position': 1, 'oscB.tune': 7, 'oscB.fine': 34, 'mixer.a': 0.75, 'mixer.b': 0.7, 'filter.mode': BAND, 'filter.cutoff': 1700, 'filter.res': 0.25, 'filter.env': 0.15, 'filter.track': 0.5, 'env1.attack': 0.001, 'env1.decay': 0.03, 'env1.sustain': 0, 'env2.attack': 0.001, 'env2.decay': 0.32, 'env2.sustain': 0, 'env2.release': 0.2, 'control.mode': MONO, 'vca.velocity': 0.6, 'vca.spread': 0,
    ...dirt(0.35, 0.65, 0.6),
  }),
  make('ricebox', 'Rice box', 'Drums', 'A shaker: the grains need a moment to reach the other side.', [60, 64], {
    'mixer.a': 0, 'mixer.noise': 1, 'noise.color': 1, 'filter.mode': BAND, 'filter.cutoff': 6200, 'filter.res': 0.1, 'filter.drive': 0.5, 'filter.env': 0, 'filter.track': 0.1, 'env2.attack': 0.03, 'env2.decay': 0.11, 'env2.sustain': 0, 'env2.release': 0.05, 'vca.velocity': 0.9, 'vca.spread': 0.5, 'vca.level': 1, ...dirt(0.5, 0.9, 1),
  }, 'control.random>filter.cv*0.08'),
  make('tray', 'Dropped tray', 'Drums', 'A crash cymbal from the canteen.', [60], {
    'oscA.wave': PULSE, 'oscA.octave': 4, 'oscA.fm': 1, 'oscB.table': ALLOY, 'oscB.position': 1, 'oscB.octave': 4, 'oscB.tune': 5, 'oscB.fine': 37, 'mixer.a': 0.5, 'mixer.b': 0.25, 'mixer.noise': 0.8, 'noise.color': 0, 'filter.mode': HIGH, 'filter.cutoff': 3000, 'filter.res': 0.05, 'filter.env': 0.1, 'filter.track': 0, 'env1.attack': 0.001, 'env1.decay': 0.4, 'env1.sustain': 0,
    'env2.attack': 0.001, 'env2.decay': 1.9, 'env2.sustain': 0, 'env2.release': 1.5, 'vca.spread': 0, 'vca.velocity': 0.6, ...hall(0.6, 0.25, 0.3),
  }),
  make('bulkhead', 'Bulkhead', 'Drums', 'A hammer on a steel door, two decks down.', [48, 43], {
    'oscA.wave': SINE, 'oscA.octave': 2, 'oscA.fm': 0.8, 'oscB.table': ALLOY, 'oscB.position': 0.85, 'oscB.octave': 2, 'oscB.tune': 6, 'oscB.fine': 22, 'mixer.a': 1, 'mixer.b': 0.3, 'mixer.noise': 0.25, 'noise.color': 2, 'filter.mode': LP12, 'filter.cutoff': 2600, 'filter.res': 0.25, 'filter.env': 0.3, 'filter.drive': 0.7, 'env1.attack': 0.001, 'env1.decay': 0.06, 'env1.sustain': 0,
    'env2.attack': 0.001, 'env2.decay': 0.5, 'env2.sustain': 0, 'env2.release': 0.35, 'vca.velocity': 0.7, 'vca.spread': 0.3, ...dirt(0.6, 0.55, 0.8), ...hall(0.65, 0.28, 0.5),
  }),
  // New sounds go to the end: a MIDI program change counts places in this list.
  make('sleeve', 'Dusty small kit', 'Drums', 'The desk kit played softly in a small room, through an old tape machine.', [60, 62, 66, 71], {
    'mixer.a': 0, 'mixer.sampler': 1, 'sampler.sample': KIT, 'sampler.level': 1, 'sampler.tune': -2, 'filter.mode': LP12, 'filter.cutoff': 5200, 'filter.env': 0, 'filter.res': 0.08, 'filter.track': 0, 'filter.drive': 0.3, 'env2.attack': 0.001, 'env2.sustain': 1, 'env2.release': 1.2, 'vca.spread': 0.2, 'vca.velocity': 0.95,
    ...dirt(0.12, 0.45, 0.5), ...hall(0.28, 0.16, 0.7),
  }, 'control.velocity>filter.cv*0.2'),
]
/** Shelf by shelf, so that stepping through them stays with one kind of sound. */
export const PRESETS: readonly Preset[] = CATEGORIES.flatMap((c) => ALL.filter((p) => p.category === c))
export const presetById = new Map(PRESETS.map((p) => [p.id, p]))
