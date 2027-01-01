import { FACTS } from './facts.ts'

/** The places the line runs through, in the order of the studio. CABLES is the other wiring, so it stands on a line of its own. */
export const STATIONS = ['play', 'notes', 'source', 'tone', 'motion', 'effects', 'mix', 'song', 'cables'] as const

/**
 * Views of the instrument. Each has a still of the same name in `pictures/` and a camera of the same name in `scripts/stage.ts`. The
 * stills are made from that camera (`site/scripts/shots.mjs`), so the instrument takes the place of its picture without a jump.
 */
export interface Scene {
  id: string
  /** Width to height, of the still and of the room the instrument stands in. */
  ratio: readonly [number, number]
  /** Modules that are named with it, in the print of the panel. */
  of?: readonly string[]
  alt: string
}
export const SCENES: readonly Scene[] = [
  { id: 'hero', ratio: [2000, 1000], alt: 'The instrument from the front: a flat aluminium case with one light plate, a yellow line that runs across it in three turns, a black display, jacks along the rear and three octaves of keys' },
  { id: 'hero-tall', ratio: [1000, 1120], alt: 'The instrument from above, turned across the picture' },
  { id: 'hands', ratio: [2000, 900], alt: 'The keyboard from the front, with its two wheels and the row of steps above the keys' },
  { id: 'source', ratio: [1600, 1100], of: ['oscA', 'oscB', 'noise', 'sampler', 'grains', 'mixer'], alt: 'The two oscillators on the light plate with their black knobs, and cables in the jacks behind them' },
  { id: 'tone', ratio: [2200, 1000], of: ['filter', 'env1', 'env2', 'vca'], alt: 'The filter with its large yellow knob, and the faders of the two envelopes' },
  { id: 'motion', ratio: [1600, 1100], of: ['lfo1', 'lfo2', 'util', 'control', 'arp'], alt: 'The two slow oscillators and the arpeggiator on the light plate, above the black display' },
  { id: 'effects', ratio: [2200, 1000], of: ['drive', 'phaser', 'chorus', 'delay', 'reverb', 'master'], alt: 'The row of effects on the light plate, right above the keys, with the yellow volume knob at its right' },
  { id: 'wired', ratio: [2000, 1000], alt: 'The patch bay along the rear of the panel: two rows of jacks with coloured collars, printed lines between them, and three cables' },
  { id: 'back', ratio: [2000, 760], alt: 'The back of the instrument: sockets for sound, headphones, MIDI, USB and power between two rows of slots' },
  { id: 'inside', ratio: [1600, 1500], alt: 'The instrument taken apart: panel, circuit boards, keyboard and case float above one another' },
]
export const scene = (id: string) => SCENES.find((s) => s.id === id)!

/** Real pictures of the studio: `ui-<id>` on a wide screen and `phone-<id>` on a phone. */
export interface Page { id: string; name: string; text: string; alt: string }
export const PAGES: readonly Page[] = [
  { id: 'perform', name: 'Play', text: 'The whole instrument, the knobs of the sound you chose, and the keys.', alt: 'The studio at Play: the instruments along the top, the front panel of the instrument in 3D over the whole width, a display and the main knobs below it, and the keys along the foot' },
  { id: 'sequence', name: 'Notes', text: 'The roll, the steps and the automation of one pattern.', alt: 'The studio at Notes: green notes on a black piano roll, with their velocity below' },
  { id: 'shape', name: 'Tone', text: 'One module leads. The others stand beside it, with all their knobs.', alt: 'The studio at Tone: the curve of the filter on a large display with the yellow cutoff knob below it, and the two envelopes at the right' },
  { id: 'mix', name: 'Mix', text: 'A strip for every instrument, and one for all of them.', alt: 'The studio at Mix: four channel strips with faders and meters, and the output with its yellow fader' },
  { id: 'song', name: 'Song', text: 'Scenes one after the other, and the pattern each instrument plays in them.', alt: 'The studio at Song: a map of the whole piece, scenes across and instruments down' },
  { id: 'patch', name: 'Cables', text: 'The same cables as a plan. Press an output, then an input.', alt: 'The studio at Cables: the modules as a diagram with printed lines and two blue cables' },
  { id: 'sampler', name: 'Sampler', text: 'Bring in a file or record with the microphone. Then cut a loop, slices or a kit of drums on the picture of the sound.', alt: 'The sample editor with the wave of a drum loop and its slices' },
  { id: 'midi', name: 'MIDI', text: 'See what arrives from a keyboard or a controller, and teach each of its knobs what to turn here.', alt: 'The MIDI window with its connected devices' },
  { id: 'export', name: 'Export', text: 'The mix, a closed loop or a file for each instrument, made by the same engine you hear.', alt: 'The export window with the choice of format and length' },
]
/** What goes in and out is shown behind three words. */
export const PORTS = ['sampler', 'midi', 'export'] as const

/** One sentence for each place, and the small print below it. */
export const WORDS: Readonly<Record<(typeof STATIONS)[number], { text: string; small?: string }>> = {
  play: { text: 'Play it with your fingers on a touch screen, with a MIDI keyboard or with the letters of your computer.' },
  notes: { text: 'Set steps, draw notes in the roll, or play them in.' },
  source: { text: 'Two oscillators, noise, a sampler for your own recordings and a cloud of grains. A fader for each.' },
  tone: { text: 'The yellow knob opens and closes the filter. Turn it.' },
  motion: { text: 'Two slow oscillators and an arpeggiator turn knobs for you, free or in time with the song.' },
  effects: { text: 'Drive, phaser, chorus, delay and reverb, one after the other. Each has a switch of its own.' },
  mix: { text: 'Every instrument is a line. Here they meet.' },
  song: { text: 'Patterns in a row become a song.' },
  cables: { text: `The instrument is wired before you touch it: ${FACTS.wired} connections, printed on the panel. Plug in a cable, and it takes the place of the line.` },
}
