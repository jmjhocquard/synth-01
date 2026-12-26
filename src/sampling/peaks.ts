/** The lowest and highest values of a recording at several scales, so that a picture of any stretch of it reads a few numbers for each column and not every sample. */
export interface Level { step: number; lo: Float32Array; hi: Float32Array }
export interface Peaks { frames: number; levels: Level[] }
const BASE = 64, UP = 8

export function peaksOf(data: Float32Array): Peaks {
  const levels: Level[] = [], n = data.length
  let count = Math.ceil(n / BASE), lo = new Float32Array(count), hi = new Float32Array(count)
  for (let k = 0; k < count; k++) {
    let a = Infinity, b = -Infinity
    for (let i = k * BASE, e = Math.min(n, i + BASE); i < e; i++) { const v = data[i]; if (v < a) a = v; if (v > b) b = v }
    lo[k] = a; hi[k] = b
  }
  if (count) levels.push({ step: BASE, lo, hi })
  while (count > 512) {
    const from = levels[levels.length - 1], next = Math.ceil(count / UP)
    lo = new Float32Array(next); hi = new Float32Array(next)
    for (let k = 0; k < next; k++) {
      let a = Infinity, b = -Infinity
      for (let i = k * UP, e = Math.min(count, i + UP); i < e; i++) { if (from.lo[i] < a) a = from.lo[i]; if (from.hi[i] > b) b = from.hi[i] }
      lo[k] = a; hi[k] = b
    }
    levels.push({ step: from.step * UP, lo, hi })
    count = next
  }
  return { frames: n, levels }
}
/** Lowest and highest value between two frames, exact at both ends: coarse steps in the middle, finer ones towards the ends. */
export function reach(data: Float32Array, p: Peaks, from: number, to: number): [number, number] {
  let a = Infinity, b = -Infinity
  const see = (i: number, e: number, level: number) => {
    if (level < 0) { for (; i < e; i++) { const v = data[i]; if (v < a) a = v; if (v > b) b = v } return }
    const { step, lo, hi } = p.levels[level], first = Math.ceil(i / step), last = Math.floor(e / step)
    if (last <= first) return see(i, e, level - 1)
    see(i, first * step, level - 1)
    for (let k = first; k < last; k++) { if (lo[k] < a) a = lo[k]; if (hi[k] > b) b = hi[k] }
    see(last * step, e, level - 1)
  }
  const i = Math.max(0, Math.floor(from)), e = Math.min(p.frames, Math.max(i + 1, Math.ceil(to)))
  if (e > i) see(i, e, p.levels.length - 1)
  return a <= b ? [a, b] : [0, 0]
}
/** The place nearest to a frame where the wave goes through zero: a cut there does not click. The frame itself when there is none within reach. */
export function nearZero(data: Float32Array, at: number, within: number): number {
  const n = data.length, p = Math.max(0, Math.min(n, Math.round(at)))
  const quiet = (i: number) => i <= 0 || i >= n || data[i] === 0 || (data[i - 1] < 0) !== (data[i] < 0)
  for (let d = 0; d <= within; d++) { if (quiet(p - d)) return Math.max(0, p - d); if (quiet(p + d)) return Math.min(n, p + d) }
  return p
}
/** The next such place in one direction, or a step of `least` when there is none within reach. Silence is walked through in steps. */
export function nextZero(data: Float32Array, at: number, way: -1 | 1, least: number, within: number): number {
  const n = data.length, far = Math.max(least, within)
  for (let d = Math.max(1, least); d <= far; d++) {
    const i = at + way * d
    if (i <= 0 || i >= n) return Math.max(0, Math.min(n, i))
    if (data[i] === 0 || (data[i - 1] < 0) !== (data[i] < 0)) return i
  }
  return Math.max(0, Math.min(n, at + way * least))
}
