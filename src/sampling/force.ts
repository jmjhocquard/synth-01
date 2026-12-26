/** How hard a key is struck, in the 127 steps a keyboard knows. Apart from zone.ts, so that the audio thread reads it without what checks files there. */

const NEAR = 1e-6
/**
 * The first and the last of those steps that a zone answers to. Between two steps there is nothing, so layers that meet leave none of them out.
 * Before the steps, ends were set in hundredths: there a zone reaches up to where its neighbour, one hundredth on, begins.
 */
export function strikes(force: readonly [number, number]): [number, number] {
  const lo = Math.ceil(force[0] * 127 - NEAR), at = force[1] * 127, whole = Math.round(at)
  return [Math.max(1, lo), Math.abs(at - whole) < NEAR ? whole : Math.min(127, Math.ceil(at + 1.27 - NEAR) - 1)]
}
export function struck(force: readonly [number, number] | undefined, velocity: number): boolean {
  if (!force) return true
  const v = Math.max(1, Math.round(velocity * 127)), [lo, hi] = strikes(force)
  return v >= lo && v <= hi
}
/** The other way, for the sliders. From the first step on means from nothing. */
export const forceOf = (lo: number, hi: number): [number, number] => [lo <= 1 ? 0 : lo / 127, hi / 127]
