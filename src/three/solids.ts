/** Sizes of the parts, as `blender/scripts/synth01/spec.py` builds them. A fader and a switch answer along their whole slot. */
export const SOLID = {
  knob: { r: 5.9, top: 9 }, selector: { r: 5.9, top: 7.2 }, knobL: { r: 12.3, top: 11 }, fader: { rx: 5.3, ry: 15.5, top: 7 }, switch: { rx: 6, ry: 2.9, top: 3 }, button: { rx: 6, ry: 2.9, top: 3 },
  jack: { r: 5, top: 2 }, key: { white: 4.6, black: 13.1 }, step: { rx: 9, ry: 5.5, top: 2.6 }, transport: { rx: 9, ry: 5.5, top: 2.6 }, small: { rx: 6.35, ry: 5.5, top: 2.6 }, wheel: { rx: 6, ry: 13.7, top: 7 },
} as const
