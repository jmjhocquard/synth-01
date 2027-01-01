import { SIGNAL_COLORS } from '../patch/colors.ts'
import { type Finish, FINISHES, SIGNALS } from '../spec/finish.ts'
import type { PortDef } from '../spec/types.ts'
import type { Skin } from '../ui/ui.ts'

/** So much of one colour in another. */
const mixed = (a: string, share: number, b: string) => `#${[1, 3, 5].map((i) => Math.round(Number.parseInt(a.slice(i, i + 2), 16) * share + Number.parseInt(b.slice(i, i + 2), 16) * (1 - share)).toString(16).padStart(2, '0')).join('')}`

/**
 * What the instrument is made of in each finish, by material of the model. Every value comes from `src/spec/finish.ts`, so the page
 * and the instrument change together. What is not listed stays as it was modelled: metal, holes, glass, boards, the wires of the bay.
 *
 * `Shell` is the case, `Plate` the face and the patch bay, `Graphite` the front edge, `Raised` what stands proud of the plate (caps of the
 * plain knobs, blocks of faders and slides), `Dark` the barrels, `KeyBlack` the sharps, `KeyBed` what they and the naturals stand in, `InkKey` the names of the octaves, `Rubber` the tyres of the wheels, `Cap` the keys of the front edge. `Ink` is the print on
 * the plate, `InkShell` the print on the case, `InkLight` the print on graphite. The coloured ones mean something and are the same in every finish.
 */
const make = (f: Finish) => ({
  Shell: f.shell, Plate: f.plate, Graphite: f.graphite, Dark: f.graphite, KeyBlack: mixed(f.graphite, 0.84, '#ffffff'), KeyBed: '#0d0e0f', Rubber: f.graphite, Ink: f.ink, InkShell: f.onShell, InkLight: f.onDark,
  // Caps and white keys are one white in every finish, as on the page: a knob is found by its cap, and black and white keys must differ.
  Raised: FINISHES.signal.raised, KeyWhite: FINISHES.signal.raised, InkKey: '#17191a',
  Yellow: SIGNALS.yellow, Red: SIGNALS.red, Cap: mixed(f.graphite, 0.84, '#ffffff'), BlueLight: SIGNALS.onDark.blue, GreenLight: SIGNALS.onDark.green,
})
export const FINISH = Object.fromEntries(Object.entries(FINISHES).map(([id, f]) => [id, make(f)])) as Record<Skin, ReturnType<typeof make>>
/** A lamp and a printed wire and a lead without a colour of its own say by their colour what runs through them. */
export const SIGNAL: Readonly<Record<PortDef['type'], string>> = SIGNAL_COLORS
