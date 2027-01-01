/** Draws a stretch of a recording. Colours come from the skin, through the style of the canvas. */
import { reach } from '../../sampling/peaks.ts'
import type { Zone } from '../../sampling/zone.ts'
import type { Loaded } from './sound.ts'
import { type Look, clock, xOf } from './view.ts'

export interface Shown {
  zone?: Zone
  /** Beginnings of slices: of the zones, and proposed ones. */
  cuts: readonly { at: number; name: string; chosen: boolean }[]
  proposed: readonly number[]
  sel: readonly [number, number] | null
  cursor: number
  loop: boolean
}
/** The line of times under the wave. The sheet of the editor has the same height for it. */
const FOOT = 20
const STEPS = [0.00001, 0.0001, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300, 600]
/** Sizes a canvas to its box in real pixels and clears it. Null while it has no size. */
export function paper(c: HTMLCanvasElement): { g: CanvasRenderingContext2D; w: number; h: number; ink: (name: string) => string } | null {
  const w = c.clientWidth, h = c.clientHeight, by = Math.min(3, devicePixelRatio || 1), g = c.getContext('2d')
  if (!w || !h || !g) return null
  const W = Math.round(w * by), H = Math.round(h * by)
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H }
  g.setTransform(W / w, 0, 0, H / h, 0, 0)
  g.clearRect(0, 0, w, h)
  const style = getComputedStyle(c)
  return { g, w, h, ink: (n) => style.getPropertyValue(n).trim() || '#888' }
}
/** The wave itself: a column of lowest to highest for each pixel, or from sample to sample when they are far enough apart to be seen. */
export function wave(g: CanvasRenderingContext2D, x: Loaded, l: Look, w: number, top: number, bottom: number) {
  const mid = (top + bottom) / 2, half = (bottom - top) / 2, y = (v: number) => mid - Math.max(-1, Math.min(1, v)) * half
  if (l.per > 1.5) {
    g.beginPath()
    // Columns lie on whole steps of the recording, so that the picture does not shimmer while it is moved.
    const by = 1 / Math.min(2, devicePixelRatio || 1), step = by * l.per
    for (let k = Math.floor(l.from / step); k * step < Math.min(x.peaks.frames, l.from + w * l.per); k++) {
      const [lo, hi] = reach(x.mono, x.peaks, k * step, (k + 1) * step)
      g.rect(xOf(l, k * step), y(hi) - 0.5, by, y(lo) - y(hi) + 1)
    }
    g.fill()
    return
  }
  g.beginPath()
  const first = Math.max(0, Math.floor(l.from)), last = Math.min(x.peaks.frames - 1, Math.ceil(l.from + w * l.per))
  for (let i = first; i <= last; i++) { const px = xOf(l, i); if (i === first) g.moveTo(px, y(x.mono[i])); else g.lineTo(px, y(x.mono[i])) }
  g.stroke()
  if (l.per < 0.15) for (let i = first; i <= last; i++) { g.beginPath(); g.arc(xOf(l, i), y(x.mono[i]), 2.5, 0, 7); g.fill() }
}
export function drawWave(c: HTMLCanvasElement, x: Loaded, l: Look, s: Shown) {
  const p = paper(c)
  if (!p) return
  const { g, w, h, ink } = p, foot = h - FOOT, z = s.zone, at = (f: number) => xOf(l, f), trace = ink('--yellow-0'), loops = ink('--blue-lit'), pale = ink('--on-glass')
  g.lineWidth = 1.5
  g.lineJoin = 'round'
  // Times under the wave.
  const each = STEPS.find((t) => (t * x.rate) / l.per > 84) ?? 1200, digits = each >= 1 ? 0 : each >= 0.1 ? 1 : each >= 0.01 ? 2 : each >= 0.001 ? 3 : 5
  g.font = `12.5px ${ink('--text')}`
  g.textBaseline = 'middle'
  for (let t = Math.ceil(l.from / x.rate / each) * each; t <= (l.from + w * l.per) / x.rate; t += each) {
    const px = at(t * x.rate)
    g.globalAlpha = 0.13; g.fillStyle = pale; g.fillRect(px, 0, 1, foot)
    g.globalAlpha = 0.72
    if (px + 4 < w - 36) g.fillText(clock(t, digits), px + 4, h - FOOT / 2 + 0.5)
  }
  g.globalAlpha = 0.3
  g.fillRect(0, foot / 2, w, 1)
  g.globalAlpha = 1
  // What does not play is there and dim.
  const a = z ? Math.max(0, at(z.from)) : 0, b = z ? Math.min(w, at(z.to)) : w
  g.fillStyle = g.strokeStyle = trace
  g.globalAlpha = 0.34
  wave(g, x, l, w, 8, foot - 6)
  g.globalAlpha = 1
  if (b > a) { g.save(); g.beginPath(); g.rect(a, 0, b - a, foot); g.clip(); wave(g, x, l, w, 8, foot - 6); g.restore() }
  if (z?.loop && s.loop) {
    const p1 = at(z.loop.from), p2 = at(z.loop.to)
    g.fillStyle = loops; g.globalAlpha = 0.16; g.fillRect(p1, 0, p2 - p1, foot)
    g.globalAlpha = 1; g.fillRect(p1 - 0.5, 0, 1.5, foot); g.fillRect(p2 - 0.5, 0, 1.5, foot)
    // The crossfade: what is mixed into the end.
    const f = z.loop.fade * x.rate / l.per
    if (f > 2) { g.strokeStyle = loops; g.beginPath(); g.moveTo(p2 - f, foot); g.lineTo(p2, 0); g.moveTo(p2 - f, 0); g.lineTo(p2, foot); g.stroke() }
  }
  if (z) {
    // Played backward, the sound begins at the end.
    const fi = (z.reverse ? z.fadeOut : z.fadeIn) * x.rate / l.per, fo = (z.reverse ? z.fadeIn : z.fadeOut) * x.rate / l.per, p1 = at(z.from), p2 = at(z.to)
    g.strokeStyle = pale
    if (fi > 1) { g.beginPath(); g.moveTo(p1, foot); g.lineTo(p1 + fi, 0); g.stroke() }
    if (fo > 1) { g.beginPath(); g.moveTo(p2, foot); g.lineTo(p2 - fo, 0); g.stroke() }
  }
  if (s.sel) {
    const p1 = at(s.sel[0]), p2 = at(s.sel[1])
    g.fillStyle = pale; g.globalAlpha = 0.2; g.fillRect(p1, 0, p2 - p1, foot)
    g.globalAlpha = 1; g.fillRect(p1, 0, 1, foot); g.fillRect(p2 - 1, 0, 1, foot)
  }
  let free = -1
  for (const m of s.cuts) {
    const px = at(m.at)
    if (px < -40 || px > w + 2) continue
    g.fillStyle = m.chosen ? trace : pale
    g.fillRect(px - 0.5, 0, m.chosen ? 2 : 1.25, foot)
    const wide = g.measureText(m.name).width + 8
    if (px < free) continue
    // A flag with its number, where there is room beside the one before.
    g.fillRect(px, foot - 19, wide, 19)
    g.fillStyle = ink('--glass')
    g.fillText(m.name, px + 4, foot - 9)
    free = px + wide + 2
  }
  g.setLineDash([4, 4])
  g.strokeStyle = pale
  g.lineWidth = 1.5
  for (const m of s.proposed) { const px = at(m); if (px < 0 || px > w) continue; g.beginPath(); g.moveTo(px, 0); g.lineTo(px, foot); g.stroke() }
  g.setLineDash([])
  if (!s.sel) { g.fillStyle = pale; g.globalAlpha = 0.9; for (let y = 0; y < foot; y += 5) g.fillRect(at(s.cursor), y, 1, 2.5); g.globalAlpha = 1 }
}
/** All of the recording, small, for the strip under the wave. */
export function drawStrip(c: HTMLCanvasElement, x: Loaded, zones: readonly Zone[], chosen: number) {
  const p = paper(c)
  if (!p) return
  const { g, w, h, ink } = p, l = { from: 0, per: x.peaks.frames / w }
  g.fillStyle = g.strokeStyle = ink('--yellow-0')
  g.globalAlpha = 0.45
  wave(g, x, l, w, 3, h - 3)
  for (const z of zones) if (z.id === chosen) { g.save(); g.beginPath(); g.rect(xOf(l, z.from), 0, Math.max(1.5, (z.to - z.from) / l.per), h); g.clip(); g.globalAlpha = 1; wave(g, x, l, w, 3, h - 3); g.restore() }
}
/** The place under the hand, much nearer: what the finger covers is seen here. */
export function drawNear(c: HTMLCanvasElement, x: Loaded, at: number, per: number) {
  const p = paper(c)
  if (!p) return
  const { g, w, h, ink } = p, near = Math.max(1 / 6, Math.min(per / 8, 12)), l = { from: at - (w / 2) * near, per: near }
  g.lineWidth = 1.5
  g.fillStyle = g.strokeStyle = ink('--yellow-0')
  wave(g, x, l, w, 4, h - 4)
  g.fillStyle = ink('--on-glass')
  g.globalAlpha = 0.3; g.fillRect(0, h / 2, w, 1)
  g.globalAlpha = 1; g.fillRect(w / 2 - 0.75, 0, 1.5, h)
}
