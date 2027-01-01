/**
 * Brings both ends of a stretch to silence over `frames`. The fades are in the sound itself and not in the time of a volume control, so a
 * stretch that starts late is still heard whole. One that is too short for both gets the half of its length for each.
 */
export function soften(ch: Float32Array, frames: number) {
  const n = ch.length, f = Math.min(Math.round(frames), n >> 1)
  for (let i = 0; i < f; i++) { ch[i] *= i / f; ch[n - 1 - i] *= i / f }
}
