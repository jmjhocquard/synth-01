/** Sizes of the parts, as `blender/scripts/synth01/spec.py` builds them. A fader and a switch answer along their whole slot. */
export const SOLID = {
  knob: { r: 5.9, top: 9 }, selector: { r: 5.9, top: 7.2 }, knobL: { r: 12.3, top: 11 }, fader: { rx: 5.3, ry: 15.5, top: 7 }, switch: { rx: 6, ry: 2.9, top: 3 }, button: { rx: 6, ry: 2.9, top: 3 },
  jack: { r: 5, top: 2 }, key: { white: 4.6, black: 6.2, bed: -1 }, step: { top: 2.6 }, pad: { top: 3.6 }, machine: { top: 4.4 }, small: { top: 2.6 }, wheel: { rx: 6, ry: 13.7, top: 7 },
} as const
