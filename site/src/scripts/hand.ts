/** What the reader has set on the page. The controls write it, the sound, the drawings and the instrument read it. Values from 0 to 1. */
export const hand = {
  /** Sine, triangle, sawtooth, pulse, in the order of the instrument. */
  wave: 2,
  cutoff: 0.58,
  depth: 0.5,
  effects: new Set<string>(),
  /** Keys that are down, as MIDI notes. */
  keys: new Set<number>(),
  /** Goes up with every change, so a reader of it knows when to draw again. */
  turn: 0,
}
const ears = new Set<() => void>()
export const onHand = (f: () => void) => { ears.add(f); return () => ears.delete(f) }
export const touched = () => { hand.turn++; for (const f of ears) f() }
/** Cycles of the slow oscillator in a second. */
export const SLOW = 0.5
