import { FACTS } from './facts.ts'

/** The way through the instrument: it follows the signal, from the first wire to the boards under the panel. */
export interface Scene {
  id: string
  /** The number of the stage, as on the panel. */
  tab?: string
  title: string
  text: string
  /** Modules that are named under the text. */
  of?: readonly string[]
  alt: string
}
export const SCENES: readonly Scene[] = [
  {
    id: 'wired', title: 'Wired before you touch it',
    text: `Fine lines printed on the panel show which output feeds which input: ${FACTS.wired} connections, made inside. So it plays at once. Plug in a cable, and it takes the place of the line.`,
    alt: 'The patch bay along the rear of the panel: two rows of jacks with coloured collars, and printed lines between them',
  },
  {
    id: 'source', tab: '1', title: 'Six places to start from',
    text: 'Two oscillators with wavetables, FM and sync. A sub, noise, a sampler for your own recordings and a cloud of grains. A fader for each.',
    of: ['oscA', 'oscB', 'noise', 'sampler', 'grains', 'mixer'],
    alt: 'The row of sources: two oscillators, noise, sampler, grains and the six faders of the mixer',
  },
  {
    id: 'tone', tab: '2', title: 'The big yellow knob',
    text: 'It opens and closes the filter. What moves it on its own stands right beside it, with a blue collar: an envelope, and the key you play.',
    of: ['filter', 'env1', 'env2', 'vca'],
    alt: 'The filter with its large yellow knob, and the faders of the two envelopes',
  },
  {
    id: 'motion', tab: '3', title: 'It moves by itself',
    text: 'Two slow oscillators and an arpeggiator turn knobs for you, free or in time with the song. Nearly everything they can reach has a jack.',
    of: ['lfo1', 'lfo2', 'util', 'control', 'arp'],
    alt: 'The plates of the two low-frequency oscillators and the arpeggiator',
  },
  {
    id: 'effects', tab: '4', title: 'The dark plate comes last',
    text: 'Drive, phaser, chorus, delay and reverb, one after the other, each with a switch of its own. Beside them the glass shows the wave you hear.',
    of: ['drive', 'phaser', 'chorus', 'delay', 'reverb', 'master'],
    alt: 'The dark row of effects with the black glass of the display at its left',
  },
  {
    id: 'hands', title: 'Play it with what you have',
    text: 'The letters of your computer play notes. A touch screen has keys and pads. A MIDI keyboard works with its wheels and pedals, and you can teach each of its knobs what to turn here.',
    alt: 'The keyboard from the front, with its two wheels and the row of steps above the keys',
  },
  {
    id: 'back', title: 'It has a back as well',
    text: 'Sound out, MIDI in and out, USB, power. The window for your MIDI gear is drawn like this side of the instrument: plug something in, and its socket says so.',
    alt: 'The back of the instrument: sockets for sound, headphones, MIDI, USB and power between two rows of slots',
  },
  {
    id: 'inside', title: 'There is something inside',
    text: 'The instrument comes apart into panel, boards, keyboard and case. It was drawn for the screen and is no plan for building one. But every part has its place.',
    alt: 'The instrument taken apart: panel, circuit boards, keyboard and case float above one another',
  },
]

export interface Page { id: string; name: string; text: string; alt: string }
export const PAGES: readonly Page[] = [
  { id: 'perform', name: 'Perform', text: 'The instrument, four knobs for the sound you chose, and every sound within reach.', alt: 'Perform: the instrument in 3D, the display with a wave, four quick knobs and the list of sounds' },
  { id: 'shape', name: 'Shape', text: 'All modules laid out to be read. Each draws what it does while you turn it.', alt: 'Shape: filter, envelopes and modulation with their curves, and a line that shows the way of the signal' },
  { id: 'patch', name: 'Patch', text: 'The same cables as a plan. Press an output, then an input.', alt: 'Patch: the modules as a diagram with printed lines and two coloured cables' },
  { id: 'sequence', name: 'Sequence', text: 'Steps, a piano roll, a mixer, automation and whole songs, for up to eight instruments.', alt: 'Sequence: the steps of a pattern above, the same notes in the piano roll below, and the line where the song plays' },
  { id: 'sampler', name: 'Sampler', text: 'Record or import, then cut a loop, slices or a kit of drums.', alt: 'The sample editor with the wave of a drum loop and its slices' },
  { id: 'midi', name: 'MIDI', text: 'Keyboards, controllers, clock and MPE. See what arrives and teach it what to do.', alt: 'The MIDI window with two connected devices and a keyboard split between two instruments' },
  { id: 'export', name: 'Export', text: 'The mix, a closed loop or a file for each instrument, made by the same engine you hear.', alt: 'The export window with the choice of format and length' },
]
