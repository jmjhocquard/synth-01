import type { Mode } from '../state/store.ts'
import type { Pattern } from '../dsp/score.ts'
import { drums, line } from './notation.ts'
import type { Patch } from '../project/schema.ts'

type Sound = Pick<Patch, 'params' | 'cables'>
export interface Step {
  text: string
  view: Mode
  /** The module it speaks of, where no control is named. */
  module?: string
  /** The control or connection it is about. */
  at?: string
  /** Where its cable comes from. */
  from?: string
  /** It asks for Play, which is marked until the song runs. */
  play?: true
  /** When the player has done it. A step without one is only read. */
  done?: (p: Sound) => boolean
}
/** A sound built by hand in a few steps, over a phrase that keeps playing. */
export interface Lesson { id: string; name: string; about: string; tempo: number; params: Record<string, number>; pattern: Pattern; steps: readonly Step[] }
const wired = (p: Sound, from: string, to: string) => p.cables.some((c) => c.from === from && c.to === to)

export const LESSONS: readonly Lesson[] = [
  {
    id: 'bass', name: 'A bass from one wave', about: 'Take away what is too much. The filter is the instrument.', tempo: 112,
    params: { 'oscA.octave': 2, 'filter.cutoff': 18000, 'filter.env': 0, 'filter.res': 0, 'env1.decay': 0.5, 'env1.sustain': 0.35, 'env2.sustain': 0.7 },
    pattern: line('0:c2/1.5@.8 3:c2/1@.62 6:eb2/1.5@.74 10:c2/1@.6 12:g1/1.5@.76 14:bb1/1.5@.7', 16),
    steps: [
      { text: 'Press Play. This is a raw saw wave: every overtone at once.', view: 'shape', module: 'oscA', play: true },
      { text: 'Turn Cutoff down to about 500 Hz. The overtones above it go, the note stays.', view: 'shape', at: 'filter.cutoff', done: (p) => p.params['filter.cutoff'] < 700 },
      { text: 'Turn Envelope amount up to about 50%. Each note now opens the filter for a moment.', view: 'shape', at: 'filter.env', done: (p) => p.params['filter.env'] > 0.35 },
      { text: 'Shorten the Decay of Envelope 1 to about 0.2 s, so that the opening becomes a pluck.', view: 'shape', at: 'env1.decay', done: (p) => p.params['env1.decay'] < 0.3 },
      { text: 'Raise the Sub level for weight underneath.', view: 'shape', at: 'mixer.sub', done: (p) => p.params['mixer.sub'] > 0.3 },
      { text: 'That is most of the basses in the library. Save it if you like it, or change the wave and start over.', view: 'perform' },
    ],
  },
  {
    id: 'bell', name: 'A bell from two waves', about: 'Frequency modulation: one oscillator shakes the other, very fast.', tempo: 92,
    params: { 'oscA.wave': 0, 'oscB.table': 0, 'oscB.position': 0, 'oscB.fine': 0, 'filter.cutoff': 18000, 'filter.env': 0, 'env2.decay': 2.5, 'env2.sustain': 0, 'env2.release': 1.6 },
    pattern: line('0:c4/3@.8 4:g4/3@.6 8:eb4/3@.7 12:bb4/3@.6 | 0:ab3/3@.8 4:eb4/3@.6 8:c5/3@.74 12:g4/3@.56', 32),
    steps: [
      { text: 'Press Play. Oscillator A is a plain sine: one frequency and nothing else.', view: 'shape', module: 'oscA', play: true },
      { text: 'Oscillator B is silent, but it is wired to the FM input of A. Turn FM index on A up to about 30%.', view: 'shape', at: 'oscA.fm', done: (p) => p.params['oscA.fm'] > 0.18 },
      { text: 'Tune oscillator B 7 semitones up. The overtones stop fitting the note, and it turns to metal.', view: 'shape', at: 'oscB.tune', done: (p) => p.params['oscB.tune'] >= 5 },
      { text: 'Open Cables and run a cable from Envelope 2, Output to FM on oscillator B, so that B can change while the note rings.', view: 'patch', at: 'oscB.fm', from: 'env2.out', done: (p) => wired(p, 'env2.out', 'oscB.fm') },
      { text: 'Turn up FM index on B, and hear the strike get harder than the tail.', view: 'shape', at: 'oscB.fm', done: (p) => p.params['oscB.fm'] > 0.1 },
      { text: 'Small changes of B make other bells, tines and bars. Try its Octave.', view: 'shape', at: 'oscB.octave' },
    ],
  },
  {
    id: 'motion', name: 'Something that moves', about: 'A first cable: a slow wave turns a knob for you.', tempo: 84,
    params: { 'oscA.wave': 2, 'mixer.b': 0.5, 'filter.cutoff': 900, 'filter.res': 0.35, 'filter.env': 0, 'env2.attack': 0.6, 'env2.release': 1.8, 'lfo1.rate': 2.2 },
    pattern: line('0:c3+g3+eb4/30@.6 | | 0:ab2+eb3+c4/30@.6'),
    steps: [
      { text: 'Press Play. A chord, and nothing happens in it.', view: 'patch', play: true },
      { text: 'Press the output of LFO 1, then the Cutoff input of the filter. The wave now moves the filter.', view: 'patch', at: 'filter.cv', from: 'lfo1.out', done: (p) => wired(p, 'lfo1.out', 'filter.cv') },
      { text: 'It goes too far. In the list of cables, set the amount of this one to about 25%.', view: 'patch', done: (p) => p.cables.some((c) => c.from === 'lfo1.out' && c.to === 'filter.cv' && Math.abs(c.amount) <= 0.4) },
      { text: 'Slow LFO 1 down below 0.3 Hz. It stops being a wobble and starts to breathe.', view: 'shape', at: 'lfo1.rate', done: (p) => p.params['lfo1.rate'] < 0.4 },
      { text: 'Any output can go to any input of the same or another module. A cable takes the place of the wire that was built in.', view: 'patch' },
    ],
  },
  {
    id: 'kick', name: 'A drum from a sine', about: 'No sample: a falling pitch and a short envelope.', tempo: 124,
    params: { 'oscA.wave': 0, 'oscA.octave': 0, 'filter.cutoff': 18000, 'filter.env': 0, 'filter.track': 0, 'vca.spread': 0, 'control.mode': 0, 'env1.attack': 0.001, 'env1.decay': 0.6, 'env1.sustain': 0, 'env2.attack': 0.001, 'env2.decay': 0.6, 'env2.sustain': 0.7 },
    pattern: drums({ kick: 'X--- X--- X--- X---' }, 16, { kick: 48 }),
    steps: [
      { text: 'Press Play. A very low sine, four to the bar.', view: 'shape', module: 'oscA', play: true },
      { text: 'Take the Sustain of Envelope 2 to zero, so each note dies away by itself.', view: 'shape', at: 'env2.sustain', done: (p) => p.params['env2.sustain'] < 0.05 },
      { text: 'Run a cable from Envelope 1, Output to FM on oscillator A. The envelope will push the pitch.', view: 'patch', at: 'oscA.fm', from: 'env1.out', done: (p) => wired(p, 'env1.out', 'oscA.fm') },
      { text: 'Turn FM index on A all the way up.', view: 'shape', at: 'oscA.fm', done: (p) => p.params['oscA.fm'] > 0.8 },
      { text: 'Shorten the Decay of Envelope 1 to about 0.1 s. The fall becomes a knock.', view: 'shape', at: 'env1.decay', done: (p) => p.params['env1.decay'] < 0.16 },
      { text: 'Add Drive in the filter for a harder skin. A longer Decay on Envelope 2 gives more floor.', view: 'shape', at: 'filter.drive' },
    ],
  },
  {
    id: 'cloud', name: 'Weather from one second', about: 'A short sound cut into grains and spread out in time.', tempo: 70,
    params: { 'sampler.sample': 1, 'mixer.a': 0, 'mixer.sampler': 0.7, 'filter.cutoff': 9000, 'filter.env': 0, 'env2.attack': 0.3, 'env2.sustain': 1, 'env2.release': 2, 'grains.size': 0.03, 'grains.density': 8, 'grains.spray': 0 },
    pattern: line('0:c3+g3+e4/30@.6 | | 0:a2+e3+c4/30@.6'),
    steps: [
      { text: 'Press Play. The sampler plays a choir once and stops.', view: 'shape', module: 'sampler', play: true },
      { text: 'Turn the Sampler level down and the Grains level up. The same sound, now in crumbs.', view: 'shape', at: 'mixer.grains', done: (p) => p.params['mixer.grains'] > 0.4 && p.params['mixer.sampler'] < 0.2 },
      { text: 'Make the Grain size larger, about 0.3 s, until the crumbs overlap.', view: 'shape', at: 'grains.size', done: (p) => p.params['grains.size'] > 0.18 },
      { text: 'Raise Density above 15 grains a second. The gaps close.', view: 'shape', at: 'grains.density', done: (p) => p.params['grains.density'] > 14 },
      { text: 'Add Spray, so that no two grains start in the same place.', view: 'shape', at: 'grains.spray', done: (p) => p.params['grains.spray'] > 0.25 },
      { text: 'Switch on Reverb. Then load a sound of your own in the sampler and do the same with it.', view: 'shape', at: 'reverb.on', done: (p) => p.params['reverb.on'] > 0.5 },
    ],
  },
]
