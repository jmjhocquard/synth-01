/** Which frames of a recording are on the screen, as plain numbers: `from` is at the left edge, `per` frames share a pixel. */
export interface Look { from: number; per: number }
/** A single frame is never wider than this, in pixels. */
const WIDEST = 24

/** Frames in view for a picture `width` pixels wide. */
export const span = (l: Look, width: number) => l.per * width
/** All of the recording, or a stretch of it with a little room beside it. */
export function around(from: number, to: number, width: number, frames: number, room = 0): Look {
  const n = Math.max(1, to - from), side = n * room
  return clampLook({ from: from - side, per: (n + 2 * side) / Math.max(1, width) }, width, frames)
}
/** Keeps the recording in the picture: never wider than all of it, never past its ends. */
export function clampLook(l: Look, width: number, frames: number): Look {
  const w = Math.max(1, width), per = Math.max(1 / WIDEST, Math.min(l.per, Math.max(1 / WIDEST, frames / w)))
  return { per, from: Math.max(0, Math.min(l.from, frames - per * w)) }
}
/** Zooms by a factor above 1 to come nearer. What is under `x` stays there. */
export function zoomAt(l: Look, by: number, x: number, width: number, frames: number): Look {
  const per = clampLook({ from: 0, per: l.per / by }, width, frames).per
  return clampLook({ from: l.from + x * (l.per - per), per }, width, frames)
}
/** Two fingers, by their middle and how far apart they are: what they held stays under them, so the picture is moved and stretched at once. */
export function pinch(l: Look, a: { mid: number; apart: number }, b: { mid: number; apart: number }, width: number, frames: number): Look {
  const held = l.from + a.mid * l.per, per = clampLook({ from: 0, per: (l.per * Math.max(20, a.apart)) / Math.max(20, b.apart) }, width, frames).per
  return clampLook({ from: held - b.mid * per, per }, width, frames)
}
export const xOf = (l: Look, frame: number) => (frame - l.from) / l.per
export const frameAt = (l: Look, x: number, frames: number) => Math.max(0, Math.min(frames, Math.round(l.from + x * l.per)))
/** Brings a place into view with as little movement as possible. */
export function reveal(l: Look, frame: number, width: number, frames: number): Look {
  const x = xOf(l, frame)
  if (x >= 0 && x <= width) return l
  return clampLook({ ...l, from: x < 0 ? frame - width * 0.1 * l.per : frame - width * 0.9 * l.per }, width, frames)
}
/** A time as it is read on a recorder, as exactly as the zoom makes sense of. */
export function clock(seconds: number, exact = 3): string {
  const m = Math.floor(seconds / 60), s = seconds - m * 60
  return m ? `${m}:${s.toFixed(exact).padStart(exact ? exact + 3 : 2, '0')}` : `${s.toFixed(exact)} s`
}
