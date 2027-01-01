import { SIGNAL_COLORS } from '../patch/colors.ts'
import { type Finish, FINISHES, SIGNALS } from '../spec/finish.ts'
import type { PortDef } from '../spec/types.ts'
import type { Skin } from '../ui/ui.ts'

/**
 * What the instrument is made of in each finish, by material of the model. Every value comes from `src/spec/finish.ts`, so the page
 * and the instrument change together. What is not listed stays as it was modelled: metal, holes, glass, boards, the wires of the bay.
 *
 * `Shell` is the case, `Plate` the light tiles, `Graphite` the dark ones and the patch bay, `Raised` what stands proud of them (caps of
 * the plain knobs, steps, keys of the effects), `Dark` the barrels, the dark keys and the sharps. `Ink` is the print on the light
 * tiles, `InkShell` the print on the case, `InkLight` the print on dark tiles. The coloured ones mean something and are the same in every finish.
 */
const make = (f: Finish) => ({
  Shell: f.shell, Plate: f.plate, Raised: f.raised, Graphite: f.graphite, Dark: f.graphite, Ink: f.ink, InkShell: f.onShell, InkLight: f.onDark,
  // The keyboard stays light: in the dark finish black and white keys could not be told apart.
  KeyWhite: f.dark ? '#d9dbd7' : f.raised,
  Yellow: SIGNALS.yellow, Red: SIGNALS.red, Blue: SIGNALS.blue, BlueLight: SIGNALS.onDark.blue, GreenLight: SIGNALS.onDark.green,
})
export const FINISH = Object.fromEntries(Object.entries(FINISHES).map(([id, f]) => [id, make(f)])) as Record<Skin, ReturnType<typeof make>>
/** A lamp and a printed wire and a lead without a colour of its own say by their colour what runs through them. */
export const SIGNAL: Readonly<Record<PortDef['type'], string>> = SIGNAL_COLORS
