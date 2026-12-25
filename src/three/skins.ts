import type { Skin } from '../ui/ui.ts'

/**
 * What the instrument is finished in, for each skin. Names are materials of the model; what is not listed stays as it was modelled.
 * `Case` and `CaseInk` are the body and what is printed on it, `Ink` the lettering of the two light plates, `Cream` and `CreamDark`
 * those plates, `Graphite` the plate of the effects, whose lettering is always light, `Orange` the coloured caps and `Charcoal` the dark ones.
 */
export const FINISH: Record<Skin, Readonly<Record<string, string>>> = {
  signal: { Case: '#e9571a', CaseInk: '#120a05', Cream: '#d3d7d4', CreamDark: '#b3b9b6', Graphite: '#262928' },
  ivory: {},
  // Its plates stay light enough for dark lettering: the surround of the display and the meter are printed in the same ink.
  graphite: { Case: '#1b1e20', CaseInk: '#e8ecea', Cream: '#8f979a', CreamDark: '#7b8386', Graphite: '#1c2022', Orange: '#ff7a3d', KeyWhite: '#d5dad9' },
  olive: { Case: '#4f5a34', CaseInk: '#f3f1dc', Cream: '#d6d7c4', CreamDark: '#b2b698', Graphite: '#2b3021', Orange: '#dfa21c' },
  cobalt: { Case: '#1c3f9c', CaseInk: '#ffffff', Cream: '#dde1e6', CreamDark: '#b0bccf', Graphite: '#17213f', Orange: '#f4bd1e' },
}
