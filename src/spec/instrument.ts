import type { ControlKind, Curve, Domain, ModuleDef, ParamDef, PortDef, SignalType, Unit } from './types.ts'

/**
 * SYNTH-01 is described once, here. The DSP kernel, the patch rules, the 2D
 * controls, the 3D bindings and the Blender build all read this file.
 * Lengths are millimetres. Surface origins are lower-left, x right, y away from the player.
 */

export const BODY = {
  width: 660,
  cheek: 12,
  /** Horizontal playing deck: keyboard and sequencer strip. */
  deck: { w: 636, d: 210, height: 46 },
  /** Raked module panel, hinged at the rear edge of the deck. */
  panel: { w: 636, h: 280, rakeDeg: 35 },
  /** The visible window. Its housing stands `bezel` proud of it on every side. */
  display: { x: 454, y: 200, w: 172, h: 64, bezel: 6 },
} as const

const ROW_Y = { top: 188, mid: 96, low: 4 } as const
const MODULE_H = 88
const KNOB_Y = [65, 37] as const
const FADER_Y = 48
const JACK_Y = 11

type P = [
  key: string, label: string, name: string, kind: ControlKind, curve: Curve,
  min: number, max: number, def: number, unit: Unit, help: string, options?: readonly string[],
]
type I = [key: string, label: string, name: string, type: SignalType, normal?: string]
type O = [key: string, label: string, name: string, type: SignalType]
interface Raw {
  id: string; title: string; name: string; domain: Domain; w: number; help: string
  params: P[]; ins: I[]; outs: O[]
  /** Explicit control positions relative to the module, for irregular layouts. */
  at?: Record<string, readonly [number, number]>
}

export const OCTAVES = ['-2', '-1', '0', '+1', '+2'] as const
export const TABLES = ['Prism', 'Vowel', 'Reed', 'Glass', 'Alloy', 'Drawbar'] as const
export const SAMPLES = ['Felt', 'Choir', 'Bottle', 'Tape', 'Kit', 'User'] as const
export const DIVISIONS = ['1/32', '1/16T', '1/16', '1/8T', '1/8', '1/8D', '1/4', '1/4D', '1/2', '1 bar'] as const
/** Length of each division in sixteenth steps. */
export const DIVISION_STEPS = [0.5, 2 / 3, 1, 4 / 3, 2, 3, 4, 6, 8, 16] as const

const oct = (): P => ['octave', 'OCT', 'Octave', 'selector', 'enum', 0, 4, 2, 'oct', 'Shifts the oscillator by whole octaves.', OCTAVES]
const env = (id: string, title: string, name: string, help: string, d: [number, number, number, number]): Raw => ({
  id, title, name, domain: 'voice', w: 64, help,
  params: [
    ['attack', 'A', 'Attack', 'fader', 'exp', 0.001, 8, d[0], 's', 'Time to rise from silence to full level.'],
    ['decay', 'D', 'Decay', 'fader', 'exp', 0.002, 12, d[1], 's', 'Time to fall from full level to sustain.'],
    ['sustain', 'S', 'Sustain', 'fader', 'lin', 0, 1, d[2], '%', 'Level held while the key is down.'],
    ['release', 'R', 'Release', 'fader', 'exp', 0.002, 16, d[3], 's', 'Time to fall to silence after the key is lifted.'],
  ],
  ins: [['gate', 'GATE', 'Gate', 'gate', 'control.gate']],
  outs: [['out', 'OUT', 'Envelope', 'cv']],
})
const lfo = (n: 1 | 2, rate: number): Raw => ({
  id: `lfo${n}`, title: `LFO ${n}`, name: `LFO ${n}`, domain: 'global', w: 60,
  help: 'A slow wave for vibrato, sweeps and rhythm.',
  params: [
    ['shape', 'SHAPE', 'Shape', 'selector', 'enum', 0, 4, 0, '', 'The shape of the movement.', ['Sine', 'Triangle', 'Ramp', 'Square', 'Random']],
    ['rate', 'RATE', 'Rate', 'knob', 'exp', 0.02, 40, rate, 'Hz', 'Speed. In sync mode this picks a note division.'],
    ['depth', 'DEPTH', 'Depth', 'knob', 'lin', 0, 1, 1, '%', 'Output level.'],
    ['sync', 'SYNC', 'Tempo sync', 'switch', 'enum', 0, 1, 0, '', 'Locks the rate to the sequencer tempo.', ['Free', 'Tempo']],
  ],
  ins: [['rate', 'RATE', 'Rate CV', 'cv'], ['reset', 'RST', 'Reset', 'gate']],
  outs: [['out', 'OUT', 'LFO', 'cv']],
})
const fxOn = (name: string): P => ['on', '', `${name} on`, 'button', 'enum', 0, 1, 0, '', 'Switches the effect in or out.', ['Off', 'On']]
const fxMix = (def: number): P => ['mix', 'MIX', 'Mix', 'knob', 'lin', 0, 1, def, '%', 'Balance of dry and processed sound.']

const TOP: Raw[] = [
  {
    id: 'oscA', title: 'OSCILLATOR A', name: 'Oscillator A', domain: 'voice', w: 102,
    help: 'The classic waves, from sine to pulse. Other modules can shake its pitch or its width, and a sub plays along below.',
    params: [
      ['wave', 'WAVE', 'Waveform', 'selector', 'enum', 0, 3, 2, '', 'Sine, triangle, saw or pulse.', ['Sine', 'Triangle', 'Saw', 'Pulse']],
      oct(),
      ['tune', 'TUNE', 'Tune', 'knob', 'int', -12, 12, 0, 'st', 'Transposes in semitones.'],
      ['fine', 'FINE', 'Fine tune', 'knob', 'lin', -50, 50, 0, 'ct', 'Detunes in cents.'],
      ['width', 'WIDTH', 'Pulse width', 'knob', 'lin', 0.05, 0.95, 0.5, '%', 'Duty cycle of the pulse wave.'],
      ['pwm', 'PWM', 'Pulse-width modulation', 'knob', 'lin', 0, 1, 0, '%', 'How far the PWM input moves the width.'],
      ['fm', 'FM', 'FM index', 'knob', 'lin', 0, 1, 0, '%', 'Depth of linear through-zero FM.'],
      ['sub', 'SUB', 'Sub octave', 'selector', 'enum', 0, 2, 0, '', 'Shape and depth of the sub oscillator.', ['-1 Sine', '-1 Square', '-2 Square']],
    ],
    ins: [
      ['pitch', 'PITCH', 'Pitch', 'pitch', 'control.pitch'], ['fm', 'FM', 'FM', 'audio', 'oscB.out'],
      ['pwm', 'PWM', 'PWM', 'cv', 'lfo1.out'], ['sync', 'SYNC', 'Hard sync', 'audio'],
    ],
    outs: [['sub', 'SUB', 'Sub', 'audio'], ['out', 'OUT', 'Oscillator A', 'audio']],
  },
  {
    id: 'oscB', title: 'OSCILLATOR B', name: 'Oscillator B', domain: 'voice', w: 102,
    help: 'Moves through a row of related waves, from plain to rich.',
    params: [
      ['table', 'TABLE', 'Wavetable', 'selector', 'enum', 0, 5, 0, '', 'The family of spectra.', TABLES],
      oct(),
      ['tune', 'TUNE', 'Tune', 'knob', 'int', -12, 12, 0, 'st', 'Transposes in semitones.'],
      ['fine', 'FINE', 'Fine tune', 'knob', 'lin', -50, 50, 6, 'ct', 'Detunes in cents.'],
      ['position', 'SCAN', 'Scan position', 'knob', 'lin', 0, 1, 0.3, '%', 'Position in the wavetable.'],
      ['scan', 'MOD', 'Scan modulation', 'knob', 'lin', -1, 1, 0, '%', 'How far the scan input moves the position.'],
      ['fm', 'FM', 'FM index', 'knob', 'lin', 0, 1, 0, '%', 'Depth of linear through-zero FM.'],
      ['sync', 'SYNC', 'Sync to A', 'switch', 'enum', 0, 1, 0, '', 'Restarts B on every cycle of A.', ['Off', 'On']],
    ],
    ins: [['pitch', 'PITCH', 'Pitch', 'pitch', 'control.pitch'], ['fm', 'FM', 'FM', 'audio'], ['scan', 'SCAN', 'Scan', 'cv', 'lfo2.out']],
    outs: [['out', 'OUT', 'Oscillator B', 'audio']],
  },
  {
    id: 'noise', title: 'NOISE', name: 'Noise', domain: 'voice', w: 60,
    help: 'Three colours of noise, and a sample-and-hold that keeps one value until the next trigger.',
    params: [
      ['color', 'COLOR', 'Noise colour', 'selector', 'enum', 0, 2, 1, '', 'White is bright, pink is even, brown is deep.', ['White', 'Pink', 'Brown']],
      ['slew', 'SLEW', 'Hold slew', 'knob', 'lin', 0, 1, 0, '%', 'Smooths the steps of the sample-and-hold.'],
    ],
    at: { color: [17, 51], slew: [43, 51] },
    ins: [['in', 'S&H', 'Sample-and-hold input', 'cv', 'noise.out'], ['trig', 'TRIG', 'Sample-and-hold trigger', 'gate', 'control.clock']],
    outs: [['hold', 'HOLD', 'Sample-and-hold', 'cv'], ['out', 'OUT', 'Noise', 'audio']],
  },
  {
    id: 'sampler', title: 'SAMPLER', name: 'Sampler', domain: 'voice', w: 82,
    help: 'Plays a built-in sample or an audio file from your device.',
    params: [
      ['sample', 'SAMPLE', 'Sample', 'selector', 'enum', 0, 5, 0, '', 'The sound held in memory. The grain cloud shares it.', SAMPLES],
      ['tune', 'TUNE', 'Tune', 'knob', 'int', -24, 24, 0, 'st', 'Transposes in semitones.'],
      ['mode', 'MODE', 'Play mode', 'selector', 'enum', 0, 3, 0, '', 'How the sample plays.', ['Once', 'Loop', 'Ping-pong', 'Reverse']],
      ['start', 'START', 'Start', 'knob', 'lin', 0, 0.99, 0, '%', 'Where playback begins.'],
      ['length', 'LENGTH', 'Length', 'knob', 'lin', 0.01, 1, 1, '%', 'How much of the sample is used.'],
      ['level', 'LEVEL', 'Level', 'knob', 'lin', 0, 1, 0.8, '%', 'Output level before the mixer.'],
    ],
    ins: [['pitch', 'PITCH', 'Pitch', 'pitch', 'control.pitch'], ['gate', 'GATE', 'Gate', 'gate', 'control.gate'], ['start', 'START', 'Start CV', 'cv']],
    outs: [['out', 'OUT', 'Sampler', 'audio']],
  },
  {
    id: 'grains', title: 'GRAINS', name: 'Grains', domain: 'voice', w: 82,
    help: 'Breaks the sample into many small grains that overlap.',
    params: [
      ['position', 'POSITION', 'Position', 'knob', 'lin', 0, 1, 0.25, '%', 'Where grains are read from.'],
      ['size', 'SIZE', 'Grain size', 'knob', 'exp', 0.01, 0.5, 0.12, 's', 'Length of each grain.'],
      ['density', 'DENSITY', 'Density', 'knob', 'exp', 1, 60, 18, 'grains/s', 'Grains started per second.'],
      ['spray', 'SPRAY', 'Spray', 'knob', 'lin', 0, 1, 0.2, '%', 'Random spread of the read position.'],
      ['tune', 'TUNE', 'Tune', 'knob', 'int', -24, 24, 0, 'st', 'Transposes grains in semitones.'],
      ['scatter', 'SCATTER', 'Pitch scatter', 'knob', 'lin', 0, 1, 0, '%', 'Random detune, up to an octave each way.'],
    ],
    ins: [['pitch', 'PITCH', 'Pitch', 'pitch', 'control.pitch'], ['position', 'POS', 'Position CV', 'cv']],
    outs: [['out', 'OUT', 'Grains', 'audio']],
  },
]

const MID: Raw[] = [
  {
    id: 'mixer', title: 'MIXER', name: 'Mixer', domain: 'voice', w: 114,
    help: 'Balances the six sound sources before the filter.',
    params: [
      ['a', 'A', 'Oscillator A level', 'fader', 'lin', 0, 1, 0.75, '%', 'Level of oscillator A.'],
      ['b', 'B', 'Oscillator B level', 'fader', 'lin', 0, 1, 0, '%', 'Level of oscillator B.'],
      ['sub', 'SUB', 'Sub level', 'fader', 'lin', 0, 1, 0, '%', 'Level of the sub oscillator.'],
      ['noise', 'NOISE', 'Noise level', 'fader', 'lin', 0, 1, 0, '%', 'Level of the noise source.'],
      ['sampler', 'SMPL', 'Sampler level', 'fader', 'lin', 0, 1, 0, '%', 'Level of the sampler.'],
      ['grains', 'GRAIN', 'Grains level', 'fader', 'lin', 0, 1, 0, '%', 'Level of the grain cloud.'],
    ],
    ins: [
      ['a', 'A', 'Channel A', 'audio', 'oscA.out'], ['b', 'B', 'Channel B', 'audio', 'oscB.out'],
      ['sub', 'SUB', 'Sub channel', 'audio', 'oscA.sub'], ['noise', 'NOISE', 'Noise channel', 'audio', 'noise.out'],
      ['sampler', 'SMPL', 'Sampler channel', 'audio', 'sampler.out'], ['grains', 'GRAIN', 'Grains channel', 'audio', 'grains.out'],
    ],
    outs: [['out', 'OUT', 'Mix', 'audio']],
  },
  {
    id: 'filter', title: 'FILTER', name: 'Filter', domain: 'voice', w: 108,
    help: 'Takes the high or the low part of the tone away. With a lot of resonance it sings on its own.',
    params: [
      ['cutoff', 'CUTOFF', 'Cutoff', 'knobL', 'exp', 20, 18000, 2400, 'Hz', 'The corner frequency.'],
      ['mode', 'MODE', 'Mode', 'selector', 'enum', 0, 4, 0, '', 'The filter response.', ['Low 24', 'Low 12', 'Band', 'High', 'Notch']],
      ['res', 'RES', 'Resonance', 'knob', 'lin', 0, 1, 0.15, '%', 'Emphasis at the cutoff.'],
      ['env', 'ENV', 'Envelope amount', 'knob', 'lin', -1, 1, 0.3, '%', 'How far the envelope moves the cutoff, up to six octaves.'],
      ['track', 'TRACK', 'Key tracking', 'knob', 'lin', 0, 1, 0.3, '%', 'How closely the cutoff follows the keyboard.'],
      ['drive', 'DRIVE', 'Drive', 'knob', 'lin', 0, 1, 0.1, '%', 'Saturation inside the filter.'],
    ],
    at: { cutoff: [25, 51], mode: [54, 65], res: [75, 65], env: [96, 65], track: [64.5, 37], drive: [85.5, 37] },
    ins: [['in', 'IN', 'Audio', 'audio', 'mixer.out'], ['env', 'ENV', 'Envelope', 'cv', 'env1.out'], ['cv', 'CUTOFF', 'Cutoff CV', 'cv']],
    outs: [['out', 'OUT', 'Filter', 'audio']],
  },
  env('env1', 'ENVELOPE 1', 'Envelope 1', 'Shapes the filter by default.', [0.004, 0.5, 0.35, 0.35]),
  env('env2', 'ENVELOPE 2', 'Envelope 2', 'Shapes loudness by default.', [0.004, 0.6, 0.7, 0.3]),
  {
    id: 'vca', title: 'VCA', name: 'VCA', domain: 'voice', w: 60,
    help: 'The amplifier: how loud each voice is, and where it sits between the speakers.',
    params: [
      ['level', 'LEVEL', 'Level', 'knob', 'lin', 0, 1, 0.7, '%', 'Voice loudness.'],
      ['velocity', 'VEL', 'Velocity amount', 'knob', 'lin', 0, 1, 0.5, '%', 'How strongly velocity changes loudness.'],
      ['spread', 'SPREAD', 'Stereo spread', 'knob', 'lin', 0, 1, 0.3, '%', 'Places voices left and right.'],
    ],
    at: { level: [30, 65], velocity: [18, 37], spread: [42, 37] },
    ins: [['in', 'IN', 'Audio', 'audio', 'filter.out'], ['cv', 'CV', 'Level CV', 'cv', 'env2.out'], ['am', 'AM', 'Amplitude modulation', 'cv']],
    outs: [['out', 'OUT', 'VCA', 'audio']],
  },
  lfo(1, 2.2),
  lfo(2, 0.35),
  {
    id: 'util', title: 'UTILITY', name: 'Utility', domain: 'voice', w: 78,
    help: 'Makes control signals larger or smaller, turns them over, shifts and adds them.',
    params: [
      ['a', 'A', 'Amount A', 'knob', 'lin', -1, 1, 0.5, '%', 'Scales or inverts input A.'],
      ['b', 'B', 'Amount B', 'knob', 'lin', -1, 1, 0.5, '%', 'Scales or inverts input B.'],
      ['offset', 'OFFSET', 'Offset', 'knob', 'lin', -1, 1, 0, '%', 'A constant added to the sum.'],
    ],
    at: { a: [20, 65], b: [58, 65], offset: [39, 40] },
    ins: [['a', 'IN A', 'Input A', 'cv', 'lfo1.out'], ['b', 'IN B', 'Input B', 'cv', 'env1.out']],
    outs: [['a', 'A', 'Output A', 'cv'], ['b', 'B', 'Output B', 'cv'], ['sum', 'SUM', 'Sum', 'cv']],
  },
]

const LOW: Raw[] = [
  {
    id: 'control', title: 'CONTROL', name: 'Control', domain: 'voice', w: 104,
    help: 'Turns keys, sequencer and MIDI into signals the other modules can use.',
    params: [
      ['mode', 'VOICES', 'Voice mode', 'selector', 'enum', 0, 3, 2, '', 'One voice, sliding legato, chords, or stacked unison.', ['Mono', 'Legato', 'Poly', 'Unison']],
      ['glide', 'GLIDE', 'Glide', 'knob', 'lin', 0, 1, 0, 's', 'Time to slide between notes.'],
      ['detune', 'DETUNE', 'Unison detune', 'knob', 'lin', 0, 1, 0.2, '%', 'Spread of the stacked voices.'],
      ['bend', 'BEND', 'Bend range', 'knob', 'int', 0, 12, 2, 'st', 'Travel of the pitch wheel.'],
    ],
    at: { mode: [16, 51], glide: [40, 51], detune: [64, 51], bend: [88, 51] },
    ins: [],
    outs: [
      ['pitch', 'PITCH', 'Pitch', 'pitch'], ['gate', 'GATE', 'Gate', 'gate'], ['velocity', 'VEL', 'Velocity', 'cv'],
      ['mod', 'WHEEL', 'Mod wheel', 'cv'], ['random', 'RAND', 'Random per note', 'cv'], ['clock', 'CLOCK', 'Sixteenth clock', 'gate'],
    ],
  },
  {
    id: 'arp', title: 'ARPEGGIATOR', name: 'Arpeggiator', domain: 'global', w: 84,
    help: 'Plays held notes one after another in time.',
    params: [
      ['on', '', 'Arpeggiator on', 'button', 'enum', 0, 1, 0, '', 'Starts the arpeggiator.', ['Off', 'On']],
      ['mode', 'ORDER', 'Order', 'selector', 'enum', 0, 6, 0, '', 'The order notes are played in. Chord strikes them together.', ['Up', 'Down', 'Up-down', 'Played', 'Random', 'Down-up', 'Chord']],
      ['rate', 'RATE', 'Rate', 'selector', 'enum', 0, 9, 2, '', 'Note division.', DIVISIONS],
      ['octaves', 'RANGE', 'Octave range', 'selector', 'int', 1, 4, 1, 'oct', 'How many octaves the pattern climbs.'],
      ['gate', 'LENGTH', 'Note length', 'knob', 'lin', 0.05, 1, 0.5, '%', 'How long each note is held.'],
    ],
    at: { on: [75, 81], mode: [18, 62], rate: [42, 62], octaves: [66, 62], gate: [42, 32] },
    ins: [], outs: [],
  },
  {
    id: 'drive', title: 'DRIVE', name: 'Drive', domain: 'global', w: 60, help: 'Adds overtones: warmth at first, then grit.',
    params: [
      fxOn('Drive'),
      ['amount', 'DRIVE', 'Drive', 'knob', 'lin', 0, 1, 0.35, '%', 'How hard the signal is pushed.'],
      ['tone', 'TONE', 'Tone', 'knob', 'lin', 0, 1, 0.6, '%', 'Dark to bright.'],
      fxMix(1),
    ],
    at: { on: [51, 81], amount: [30, 65], tone: [18, 37], mix: [42, 37] },
    ins: [['in', 'IN', 'Audio', 'audio', 'vca.out']], outs: [['out', 'OUT', 'Drive', 'audio']],
  },
  {
    id: 'phaser', title: 'PHASER', name: 'Phaser', domain: 'global', w: 60, help: 'Notches that sweep through the sound and make it swirl.',
    params: [
      fxOn('Phaser'),
      ['rate', 'RATE', 'Rate', 'knob', 'exp', 0.02, 8, 0.25, 'Hz', 'Sweep speed.'],
      ['depth', 'DEPTH', 'Depth', 'knob', 'lin', 0, 1, 0.7, '%', 'Sweep width.'],
      ['feedback', 'FDBK', 'Feedback', 'knob', 'lin', 0, 0.92, 0.4, '%', 'Sharpens the notches.'],
      fxMix(0.5),
    ],
    at: { on: [51, 81], rate: [18, 65], depth: [42, 65], feedback: [18, 37], mix: [42, 37] },
    ins: [['in', 'IN', 'Audio', 'audio', 'drive.out']], outs: [['out', 'OUT', 'Phaser', 'audio']],
  },
  {
    id: 'chorus', title: 'CHORUS', name: 'Chorus', domain: 'global', w: 60, help: 'Detuned copies that widen the sound.',
    params: [
      fxOn('Chorus'),
      ['rate', 'RATE', 'Rate', 'knob', 'exp', 0.05, 6, 0.6, 'Hz', 'Speed of the drift.'],
      ['depth', 'DEPTH', 'Depth', 'knob', 'lin', 0, 1, 0.45, '%', 'Amount of the drift.'],
      fxMix(0.5),
    ],
    at: { on: [51, 81], rate: [18, 65], depth: [42, 65], mix: [30, 37] },
    ins: [['in', 'IN', 'Audio', 'audio', 'phaser.out']], outs: [['out', 'OUT', 'Chorus', 'audio']],
  },
  {
    id: 'delay', title: 'DELAY', name: 'Delay', domain: 'global', w: 82, help: 'Ping-pong echoes, free or locked to tempo.',
    params: [
      fxOn('Delay'),
      ['time', 'TIME', 'Time', 'knob', 'exp', 0.01, 1.5, 0.36, 's', 'Echo spacing. In sync mode this picks a note division.'],
      ['feedback', 'FDBK', 'Feedback', 'knob', 'lin', 0, 0.98, 0.42, '%', 'How long the echoes last.'],
      ['sync', 'SYNC', 'Tempo sync', 'switch', 'enum', 0, 1, 1, '', 'Locks the echoes to tempo.', ['Free', 'Tempo']],
      ['tone', 'TONE', 'Tone', 'knob', 'lin', 0, 1, 0.55, '%', 'Each echo gets darker below the middle.'],
      fxMix(0.3),
    ],
    at: { on: [73, 81], time: [17, 65], feedback: [41, 65], sync: [65, 65], tone: [29, 37], mix: [53, 37] },
    ins: [['in', 'IN', 'Audio', 'audio', 'chorus.out']], outs: [['out', 'OUT', 'Delay', 'audio']],
  },
  {
    id: 'reverb', title: 'REVERB', name: 'Reverb', domain: 'global', w: 60, help: 'A space around the sound, from a room to a hall.',
    params: [
      fxOn('Reverb'),
      ['size', 'SIZE', 'Size', 'knob', 'lin', 0, 1, 0.55, '%', 'Decay time and scale of the space.'],
      ['damp', 'DAMP', 'Damping', 'knob', 'lin', 0, 1, 0.45, '%', 'How quickly high frequencies fade.'],
      ['pre', 'PRE', 'Pre-delay', 'knob', 'lin', 0, 0.2, 0.02, 's', 'Gap before the space answers.'],
      fxMix(0.25),
    ],
    at: { on: [51, 81], size: [18, 65], damp: [42, 65], pre: [18, 37], mix: [42, 37] },
    ins: [['in', 'IN', 'Audio', 'audio', 'delay.out']], outs: [['out', 'OUT', 'Reverb', 'audio']],
  },
  {
    id: 'master', title: 'OUTPUT', name: 'Output', domain: 'global', w: 104, help: 'The final level. A limiter protects your ears and speakers.',
    params: [['volume', 'VOLUME', 'Volume', 'knobL', 'lin', 0, 1, 0.7, '%', 'Level of this part.']],
    at: { volume: [76, 51] },
    ins: [['in', 'IN', 'Audio', 'audio', 'reverb.out']], outs: [],
  },
]

const params: ParamDef[] = []
const inputs: PortDef[] = []
const outputs: PortDef[] = []

function lay(row: Raw[], y0: number, fullWidth: number): ModuleDef[] {
  const gap = (fullWidth - row.reduce((s, m) => s + m.w, 0)) / Math.max(1, row.length - 1)
  let x = 0
  return row.map((m) => {
    const faders = m.params.some((p) => p[3] === 'fader')
    const cols = faders ? m.params.length : Math.ceil(m.params.length / 2)
    const nJacks = m.ins.length + m.outs.length
    const jackPitch = Math.min(15.5, (m.w - 14) / Math.max(1, nJacks - 1))
    const r1 = (v: number) => Math.round(v * 100) / 100
    const mParams = m.params.map((p, i): ParamDef => {
      const [key, label, name, kind, curve, min, max, def, unit, help, options] = p
      let px: number, py: number
      const at = m.at?.[key]
      if (at) [px, py] = at
      else if (faders) {
        px = m.id === 'mixer' ? 10 + i * 16 : m.w / 2 + (i - (cols - 1) / 2) * 13.5
        py = FADER_Y
      } else {
        px = m.w / 2 + ((i % cols) - (cols - 1) / 2) * 24
        py = KNOB_Y[Math.floor(i / cols) as 0 | 1]
      }
      const def_: ParamDef = {
        id: `${m.id}.${key}`, module: m.id, key, label, name, kind, curve, min, max, def, unit, help,
        x: r1(x + px), y: r1(y0 + py), index: params.length, ...(options ? { options } : {}),
      }
      params.push(def_)
      return def_
    })
    const port = (i: number, dir: 'in' | 'out', [key, label, name, type, normal]: I): PortDef => {
      const px = m.id === 'mixer' ? 10 + i * 16 : nJacks === 1 ? 76 : m.w / 2 + (i - (nJacks - 1) / 2) * jackPitch
      const list = dir === 'in' ? inputs : outputs
      const d: PortDef = {
        id: `${m.id}.${key}`, module: m.id, key, label, name: `${m.name} · ${name}`, dir, type,
        x: r1(x + px), y: r1(y0 + JACK_Y), index: list.length, ...(normal ? { normal } : {}),
      }
      list.push(d)
      return d
    }
    const def: ModuleDef = {
      id: m.id, title: m.title, name: m.name, domain: m.domain, help: m.help,
      x: r1(x), y: y0, w: m.w, h: MODULE_H,
      params: mParams,
      inputs: m.ins.map((p, i) => port(i, 'in', p)),
      outputs: m.outs.map((p, i) => port(m.ins.length + i, 'out', p)),
    }
    x += m.w + gap
    return def
  })
}

export const MODULES: readonly ModuleDef[] = [
  ...lay(TOP, ROW_Y.top, BODY.display.x - BODY.display.bezel - 3),
  ...lay(MID, ROW_Y.mid, BODY.panel.w),
  ...lay(LOW, ROW_Y.low, BODY.panel.w),
]
export const PARAMS: readonly ParamDef[] = params
export const INPUTS: readonly PortDef[] = inputs
export const OUTPUTS: readonly PortDef[] = outputs

export const moduleById = new Map(MODULES.map((m) => [m.id, m]))
export const paramById = new Map(PARAMS.map((p) => [p.id, p]))
export const inputById = new Map(INPUTS.map((p) => [p.id, p]))
export const outputById = new Map(OUTPUTS.map((p) => [p.id, p]))

export function mustParam(id: string): ParamDef {
  const p = paramById.get(id)
  if (!p) throw new Error(`Unknown parameter ${id}`)
  return p
}

/** Controls on the horizontal deck. Same units, deck origin. */
export const DECK = {
  keys: { first: 48, count: 37, x: 118, y: 6, whitePitch: 23.5, whiteW: 22.7, whiteL: 128, blackW: 12.6, blackL: 82 },
  wheels: [
    { id: 'bend', label: 'BEND', x: 36, y: 82 },
    { id: 'mod', label: 'MOD', x: 80, y: 82 },
  ],
  buttons: [
    { id: 'play', label: 'PLAY', x: 16, y: 178 },
    { id: 'stop', label: 'STOP', x: 37, y: 178 },
    { id: 'record', label: 'REC', x: 58, y: 178 },
    ...(['A', 'B', 'C', 'D'] as const).map((l, i) => ({ id: `part${i}`, label: l, x: 552.75 + i * 23.5, y: 190 })),
    ...[0, 1, 2, 3].map((i) => ({ id: `page${i}`, label: `${i * 16 + 1}`, x: 552.75 + i * 23.5, y: 167 })),
  ],
  knobs: [
    { id: 'tempo', label: 'TEMPO', x: 85, y: 180 },
    { id: 'swing', label: 'SWING', x: 112, y: 180 },
  ],
  /** One step above each white key, from the second. */
  steps: { count: 16, x: 153.25, y: 175, pitch: 23.5 },
} as const
