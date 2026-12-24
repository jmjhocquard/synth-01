import type { Cable } from '../patch/rules.ts'
import { type Patch, cleanParams } from '../project/schema.ts'
import trims from './trims.json' with { type: 'json' }

export const CATEGORIES = ['Bass', 'Keys', 'Lead', 'Pluck', 'Pad', 'Texture', 'Drums'] as const
export type Category = (typeof CATEGORIES)[number]
export interface Preset extends Patch {
  id: string
  category: Category
  about: string
  /** Notes that show the patch at its best, for previews and level checks. */
  try: number[]
}

/** `from>to*amount`, amount optional. */
export const wires = (s: string): Cable[] =>
  s.split(/\s+/).filter(Boolean).map((w, i) => {
    const [path, amt] = w.split('*')
    const [from, to] = path.split('>')
    return { id: `p${i}`, from, to, amount: amt === undefined ? 1 : Number(amt), color: i % 6 }
  })
const make = (id: string, name: string, category: Category, about: string, notes: number[], params: Record<string, number>, w = ''): Preset => ({
  id, name, category, about, try: notes, params: levelled(id, cleanParams(params)), cables: wires(w),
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

export const PRESETS: readonly Preset[] = [
  // ---- Bass
  make('init', 'Plain saw', 'Bass', 'One oscillator, one filter. A clean place to start patching.', [48, 60], {}),
  make('cellar', 'Cellar door', 'Bass', 'Round sub with a knock at the front.', [36, 43], {
    'oscA.wave': TRI, 'oscA.octave': 1, 'mixer.a': 0.8, 'mixer.sub': 0.62, 'oscA.sub': 0, 'filter.cutoff': 260, 'filter.env': 0.42, 'filter.res': 0.12, 'filter.drive': 0.45,
    'env1.decay': 0.16, 'env1.sustain': 0, 'env2.decay': 0.9, 'env2.sustain': 0.6, 'env2.release': 0.12, 'control.mode': LEGATO, 'control.glide': 0.09, 'vca.spread': 0, 'vca.level': 0.85,
  }),
  make('squelch', 'Wet cardboard', 'Bass', 'Resonant saw line. Play it short, then slide.', [36, 48], {
    'oscA.octave': 1, 'mixer.a': 0.85, 'filter.cutoff': 240, 'filter.res': 0.78, 'filter.env': 0.55, 'filter.drive': 0.5, 'filter.track': 0.4, 'env1.attack': 0.002, 'env1.decay': 0.22, 'env1.sustain': 0.05,
    'env2.sustain': 0.8, 'env2.release': 0.06, 'control.mode': LEGATO, 'control.glide': 0.19, 'vca.spread': 0, 'drive.on': 1, 'drive.amount': 0.3, 'drive.tone': 0.55,
  }, 'control.velocity>filter.cv*0.25'),
  make('girder', 'Girder', 'Bass', 'Metallic FM bass. The mod wheel adds grit.', [36, 41], {
    'oscA.wave': SINE, 'oscA.octave': 1, 'oscA.fm': 0.42, 'oscB.table': ALLOY, 'oscB.position': 0.1, 'oscB.octave': 1, 'oscB.fine': 0, 'mixer.a': 0.9, 'mixer.sub': 0.35,
    'filter.cutoff': 1500, 'filter.env': 0.25, 'env1.decay': 0.3, 'env1.sustain': 0.1, 'env2.decay': 0.8, 'env2.sustain': 0.45, 'env2.release': 0.15, 'control.mode': MONO, 'vca.spread': 0,
  }, 'env1.out>oscB.scan*0.6 control.mod>filter.cv*0.5'),
  make('reese', 'Slow collision', 'Bass', 'Two detuned saws beating under a dark filter.', [36, 39], {
    'oscA.octave': 1, 'oscA.fine': -9, 'oscB.table': PRISM, 'oscB.position': 1, 'oscB.octave': 1, 'oscB.fine': 11, 'mixer.a': 0.7, 'mixer.b': 0.72, 'mixer.sub': 0.4, 'filter.cutoff': 620, 'filter.res': 0.1, 'filter.env': 0.05, 'filter.drive': 0.4,
    'env2.attack': 0.02, 'env2.sustain': 0.9, 'env2.release': 0.25, 'control.mode': LEGATO, 'control.glide': 0.11, 'vca.spread': 0, 'lfo2.rate': 0.18,
  }, 'lfo2.out>filter.cv*0.16'),
  // ---- Keys
  make('felt', 'Felt room', 'Keys', 'Soft struck tines in a small wooden room.', CMINOR, {
    'mixer.a': 0, 'mixer.sampler': 0.85, 'sampler.sample': FELT, 'filter.cutoff': 3200, 'filter.env': 0, 'filter.res': 0, 'env2.sustain': 1, 'env2.release': 0.5, 'vca.velocity': 0.75, 'vca.level': 0.8,
    'reverb.on': 1, 'reverb.size': 0.42, 'reverb.damp': 0.6, 'reverb.mix': 0.28,
  }, 'control.velocity>filter.cv*0.3'),
  make('stage', 'Late stage', 'Keys', 'Electric piano from two-operator FM, with slow tremolo.', CMINOR, {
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
  make('unison', 'Four of us', 'Lead', 'Four stacked voices, wide and loud.', [55, 62], {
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
  make('arpeggio', 'Stairwell', 'Pluck', 'Arpeggiator climbing two octaves. Hold three notes.', [48, 55, 63], {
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
  make('drone', 'Closed loop', 'Texture', 'The filter feeds itself through the mixer. Hold one low note and touch nothing.', [36], {
    'oscA.octave': 1, 'mixer.a': 0.4, 'mixer.noise': 0.72, 'filter.mode': LP12, 'filter.cutoff': 340, 'filter.res': 0.6, 'filter.env': 0, 'filter.drive': 0.7, 'env2.attack': 1, 'env2.sustain': 1, 'env2.release': 2, 'lfo2.rate': 0.07, 'lfo1.shape': 4, 'lfo1.rate': 0.6,
    'phaser.on': 1, 'phaser.rate': 0.05, 'reverb.on': 1, 'reverb.size': 0.7, 'reverb.mix': 0.34, 'drive.on': 1, 'drive.amount': 0.3, 'drive.tone': 0.35,
  }, 'filter.out>mixer.noise*0.9 lfo2.out>filter.cv*0.25'),
  make('static', 'Shortwave', 'Texture', 'Sample-and-hold steers a band-pass across noise, in time.', [48, 60], {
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
]
export const presetById = new Map(PRESETS.map((p) => [p.id, p]))
