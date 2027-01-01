import { SLOW, hand } from './hand.ts'

/**
 * The line of the page. Its course is measured from what really stands there: the dot of every station, the place where it leaves the
 * instrument, and the picture it ends in. Every section draws its own piece, so only what is on the screen has to be painted. As it is
 * built the line is complete; `motion.ts` winds it back and lets it run with the page.
 */
export interface Piece {
  section: HTMLElement
  dot: HTMLElement | null
  /** Turning points of the page's scroll, in pixels from the top of the section, and how long the line is there. */
  stops: [y: number, length: number][]
  /** Where the scroll stands when the line reaches the dot. */
  reached: number
  run: SVGPathElement
  /** A second line that begins at this one. */
  branch: { path: SVGPathElement; from: number; to: number } | null
  sway: Sway | null
}
export interface Sway { path: SVGPathElement; x: number; from: number; to: number; end: number; /** How far down it is drawn. */ tip: number }

const NS = 'http://www.w3.org/2000/svg', R = () => (innerWidth < 760 ? 20 : 40)
/** From one upright to another: down, round a corner, across, round a corner, down. */
function bend(x0: number, x1: number, y: number): string {
  const s = Math.sign(x1 - x0), r = Math.min(R(), Math.abs(x1 - x0) / 2)
  if (Math.abs(x1 - x0) < 1) return ''
  return `V${y - r}A${r} ${r} 0 0 ${s > 0 ? 0 : 1} ${x0 + s * r} ${y}H${x1 - s * r}A${r} ${r} 0 0 ${s > 0 ? 1 : 0} ${x1} ${y + r}`
}
const middle = (el: Element, of: DOMRect) => { const b = el.getBoundingClientRect(); return [b.left + b.width / 2 - of.left, b.top + b.height / 2 - of.top] as const }

function swaying(s: Sway, t: number): string {
  const reach = hand.depth * Math.min(150, innerWidth * 0.12), down = Math.min(s.tip, s.end)
  let d = `M${s.x} ${s.from}`
  for (let y = s.from; y < Math.min(down, s.to); y += 7) {
    const k = (y - s.from) / (s.to - s.from), swell = Math.sin(Math.PI * k) ** 0.7
    d += `L${(s.x + reach * swell * Math.sin(2 * Math.PI * (k * 2.5 - t * SLOW))).toFixed(1)} ${y}`
  }
  return down > s.to ? `${d}L${s.x} ${s.to}V${down}` : d
}
export const drawSway = (s: Sway, t: number) => s.path.setAttribute('d', swaying(s, t))

/** Measures the page and draws the whole line anew. */
export function layLine(): Piece[] {
  for (const old of document.querySelectorAll('svg.line')) old.remove()
  const pieces: Piece[] = []
  let x0 = 0
  for (const section of document.querySelectorAll<HTMLElement>('[data-line]')) {
    const box = section.getBoundingClientRect(), h = box.height, dot = section.querySelector<HTMLElement>('.dot:not(.blue)'), station = section.querySelector<HTMLElement>('.dot.blue'), out = section.querySelector('.out'), exit = section.querySelector('.exit'), into = section.querySelector('.into'), level = section.querySelector('[data-bend]')
    const svg = document.createElementNS(NS, 'svg')
    svg.setAttribute('class', 'line')
    svg.setAttribute('aria-hidden', 'true')
    const draw = (kind: string, d: string, under = false) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('class', kind); p.setAttribute('d', d); if (under) svg.prepend(p); else svg.append(p); return p }
    let d: string, x: number, y = Number.parseFloat(getComputedStyle(section).paddingTop) * 0.45, sway: Sway | null = null, end = h
    if (out && exit) {
      const [ox, oy] = middle(out, box)
      x = middle(exit, box)[0]
      y = oy
      const r = Math.min(R(), Math.abs(x - ox))
      d = `M${ox} ${oy}H${x - r}A${r} ${r} 0 0 1 ${x} ${oy + r}V${h}`
    } else if (into) {
      const b = into.getBoundingClientRect(), iy = b.top - box.top + b.height * Number(getComputedStyle(into).getPropertyValue('--in')), ix = b.left - box.left + 2, r = Math.min(R(), Math.abs(ix - x0))
      x = ix
      y = end = iy
      d = ix - x0 > 4 ? `M${x0} 0V${iy - r}A${r} ${r} 0 0 0 ${x0 + r} ${iy}H${ix}` : `M${x0} 0V${b.top - box.top + 2}`
    } else {
      x = dot ? middle(dot, box)[0] : x0
      if (level) y = middle(level, box)[1]
      const swing = section.querySelector('.swing')
      if (swing) { const b = swing.getBoundingClientRect(); sway = { path: draw('run', ''), x, from: b.top - box.top, to: b.bottom - box.top, end: h, tip: h }; end = sway.from }
      d = `M${x0} 0${bend(x0, x, y)}V${end}`
    }
    const run = draw('run', d)
    draw('way', sway ? `M${x0} 0${bend(x0, x, y)}V${h}` : d, true)
    // The other instruments come in from their rows, meet the line and go on with it.
    for (const row of section.querySelectorAll<HTMLElement>('[data-joins]')) {
      const b = row.getBoundingClientRect(), ry = b.top + b.height / 2 - box.top, left = b.right - box.left < x, rx = (left ? b.right : b.left) - box.left, r = Math.min(R(), Math.abs(x - rx)), s = left ? 1 : -1
      draw('join', `M${rx} ${ry}H${x - s * r}A${r} ${r} 0 0 ${left ? 1 : 0} ${x} ${ry + r}V${h}`, true).dataset.level = row.dataset.joins
    }
    const length = run.getTotalLength()
    const stops: Piece['stops'] = [[0, 0]]
    if (out) stops.push([h, length])
    else if (into) stops.push([Math.max(1, end - R()), Math.max(0, length - Math.abs(x - x0))], [end + 120, length])
    else if (Math.abs(x - x0) > 1) { const before = Math.max(0, y - R()), rest = end - y - R(); stops.push([before, before], [Math.min(y + 180, end - 1), length - rest], [end, length]) } else stops.push([end, length])
    // The cables are another wiring: a blue line leaves the yellow one and ends in a jack.
    let branch: Piece['branch'] = null
    const plug = section.querySelector('.plug')
    if (station && plug) {
      const [sx, sy] = middle(station, box), [px, py] = middle(plug, box), by = Math.max(R(), sy - 150)
      const r = Math.min(R(), Math.abs(sx - x) / 2), down = Math.abs(px - sx) < 2 ? `V${py}` : `${bend(sx, px, sy + (py - sy) / 2)}V${py}`
      branch = { path: draw('blue', `M${x} ${by - r}A${r} ${r} 0 0 0 ${x + r} ${by}H${sx - r}A${r} ${r} 0 0 1 ${sx} ${by + r}${down}`, true), from: by - r, to: py }
    }
    section.prepend(svg)
    const [, dy] = dot ? middle(dot, box) : [0, 0]
    pieces.push({ section, dot: dot ?? station, stops, reached: station ? middle(station, box)[1] : Math.max(dy, Math.min(y + 180, end - 1)), run, branch, sway })
    x0 = into ? x0 : x
  }
  for (const p of pieces) if (p.sway) drawSway(p.sway, 0.1)
  return pieces
}
