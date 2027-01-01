import { BAY, BODY, LEAD, MODULES, PARAMS } from '../spec/instrument.ts'
import { SOLID } from './solids.ts'

/** Radius of a patch lead, mm. */
export const LEAD_R = 2.1
/** Where a lead leaves the strain relief of its plug, mm above the panel. */
export const PLUG_TOP = 25.5
/** Points along a lead, and the finer steps used to work out its height. */
export const POINTS = 73
const FINE = (POINTS - 1) * 4 + 1
const AIR = 1
const CELL = 2, W = BODY.panel.w / CELL, H = BODY.panel.h / CELL
/** Leads keep above this line of the panel, mm: they lie in the bay and never hang over a knob or the glass. And this far from its sides. */
const EDGE = BAY.y + 3.5, MARGIN = 6
/** Room around a lead's own plug in which nothing else can stand. */
const OWN = 8
const HIGHEST = 120
/** The most an end of a lead is raised, mm. */
const TALL = 75
/** A way for a lead to lie: how far it hangs, and how far it swings to the right as a share of its length. */
export interface Lie { hang: number; side: number; cost: number }
// A hang below zero leans towards the rear of the bay.
const LIES: readonly Lie[] = [1, 0.2, 2, -0.5, -0.9].flatMap((hang) => [0, -0.12, 0.12].map((side) => ({ hang, side, cost: Math.abs(hang - 1) * 4 + Math.abs(side) * 40 })))

export interface Spot { x: number; y: number }
export interface Run { from: Spot; to: Spot; lane: number }
/** Travel from plug to plug: rounded for a short loop, held back near the plugs for a long run so the bend stays wide. */
const run = (t: number, long: number) => t * t * (3 - 2 * t) * (1 - long) + t * t * t * (10 - 15 * t + 6 * t * t) * long
const smooth = (x: number) => { const t = x < 0 ? 0 : x > 1 ? 1 : x; return t * t * (3 - 2 * t) }

/**
 * What lies on the panel, as the height a lead's centre needs to clear it. Controls never change; plugs and the
 * leads already laid are added on top, so a later lead rests on the earlier ones as real ones do.
 */
export class Bed {
  private base = new Float32Array(W * H)
  private now = new Float32Array(W * H)
  private line = new Float64Array(FINE * 2)
  private need = new Float64Array(FINE)
  private tmp = new Float64Array(FINE)
  private far = new Float64Array(FINE)
  constructor() {
    const { base } = this
    for (const p of PARAMS) {
      switch (p.kind) {
        case 'knobL': case 'knob': case 'selector': { const s = SOLID[LEAD.has(p.id) ? 'knobL' : p.kind]; this.disc(base, p.x, p.y, s.r, s.top); break }
        // Faders and switches are cleared over their whole travel.
        case 'fader': case 'switch': case 'button': this.box(base, p.x, p.y, SOLID[p.kind].rx, SOLID[p.kind].ry, SOLID[p.kind].top); break
      }
    }
    for (const j of MODULES.flatMap((m) => [...m.inputs, ...m.outputs])) this.disc(base, j.x, j.y, SOLID.jack.r, SOLID.jack.top)
    this.now.set(base)
  }
  private disc(m: Float32Array, x: number, y: number, r: number, top: number) {
    this.stamp(m, x, y, r, r, true, top)
  }
  private box(m: Float32Array, x: number, y: number, rx: number, ry: number, top: number) {
    this.stamp(m, x, y, rx, ry, false, top)
  }
  private stamp(m: Float32Array, x: number, y: number, rx: number, ry: number, round: boolean, top: number) {
    // Half a cell more than the lead's own radius, because a point is looked up by the cell it falls in.
    const out = LEAD_R + AIR + CELL / 2, z = top + LEAD_R + AIR
    for (let j = Math.max(0, Math.floor((y - ry - out) / CELL)); j < H && j * CELL <= y + ry + out; j++) {
      for (let i = Math.max(0, Math.floor((x - rx - out) / CELL)); i < W && i * CELL <= x + rx + out; i++) {
        const dx = Math.abs((i + 0.5) * CELL - x), dy = Math.abs((j + 0.5) * CELL - y)
        if (round ? Math.hypot(dx, dy) <= rx + out : dx <= rx + out && dy <= ry + out) if (m[j * W + i] < z) m[j * W + i] = z
      }
    }
  }
  height(x: number, y: number): number {
    const i = Math.floor(x / CELL), j = Math.floor(y / CELL)
    return i < 0 || j < 0 || i >= W || j >= H ? 0 : this.now[j * W + i]
  }
  /** Clears the panel and puts plugs into these sockets. */
  reset(plugs: Iterable<Spot>) {
    this.now.set(this.base)
    for (const p of plugs) this.disc(this.now, p.x, p.y, 3.6, 27)
  }
  /**
   * The path of a lead in panel millimetres (x right, y up the panel, z out of it), written to `to`.
   * It leaves each plug along the plug's axis, arches, sags down the slope a little and passes over everything below it.
   * `sag` runs from 0, pulled tight, to 1, at rest.
   */
  route(a: Spot, b: Spot, sag: number, lane: number, to: Float32Array, lie: Lie = LIES[0], az = PLUG_TOP, bz = PLUG_TOP) {
    const { line, need, tmp, far } = this
    const d = Math.hypot(b.x - a.x, b.y - a.y)
    const long = smooth((d - 30) / 70)
    const out = (10 + Math.min(44, d * 0.2) + lane * Math.min(1.5, d * 0.015)) * (0.6 + 0.4 * Math.min(1, sag))
    const edge = Math.min(EDGE, a.y, b.y)
    let hang = d * 0.16 * sag * lie.hang, side = d * lie.side
    for (let i = 0; i < FINE; i++) {
      const t = i / (FINE - 1), u = 1 - t, w = (4 * t * u) ** 3, k = run(t, long)
      if (w < 1e-6) continue
      const x = a.x + (b.x - a.x) * k
      hang = Math.max(Math.min(hang, (a.y + (b.y - a.y) * k - edge) / w), (a.y + (b.y - a.y) * k - BODY.panel.h) / w)
      side = Math.max(Math.min(side, (BODY.panel.w - MARGIN - x) / w), (MARGIN - x) / w)
    }
    for (let i = 0; i < FINE; i++) {
      const t = i / (FINE - 1), u = 1 - t, w = (4 * t * u) ** 3, k = run(t, long)
      const x = a.x + (b.x - a.x) * k + side * w, y = a.y + (b.y - a.y) * k - hang * w
      line[i * 2] = x
      line[i * 2 + 1] = y
      far[i] = Math.min(Math.hypot(x - a.x, y - a.y), Math.hypot(x - b.x, y - b.y))
      need[i] = far[i] < OWN ? 0 : this.height(x, y)
    }
    // Clear what lies below by raising the arch from its two ends, so the lead stays one smooth curve.
    const base = (t: number) => az + (bz - az) * run(t, long) - Math.max(0, hang) * 0.25 * (4 * t * (1 - t)) ** 3
    let oa = out, ob = out
    for (let n = 0; n < 40; n++) {
      let worst = 0.05, wa = 0, wb = 0
      for (let i = 1; i < FINE - 1; i++) {
        if (!need[i]) continue
        const t = i / (FINE - 1), u = 1 - t, p = 3 * t * u * u, q = 3 * t * t * u, v = need[i] - base(t) - p * oa - q * ob
        if (v > worst) { worst = v; wa = p; wb = q }
      }
      if (!wa) break
      const f = worst / (wa * wa + wb * wb)
      oa = Math.min(TALL, oa + f * wa)
      ob = Math.min(TALL, ob + f * wb)
    }
    // Whatever two ends cannot clear is lifted over locally, over as long a stretch as there is room for.
    let left = 0
    for (let i = 0; i < FINE; i++) {
      const t = i / (FINE - 1), u = 1 - t, v = need[i] ? need[i] - base(t) - 3 * t * u * (u * oa + t * ob) : 0
      need[i] = v > 0.06 ? v : 0
      left = Math.max(left, need[i])
    }
    if (left) {
      const step = Math.max(0.2, d / (FINE - 1)), half = Math.max(1, Math.min(FINE >> 2, Math.ceil(30 / step)) >> 1)
      widen(need, tmp, half * 2)
      average(tmp, need, half)
      average(need, tmp, half)
    }
    for (let p = 0; p < POINTS; p++) {
      const i = p * 4, t = i / (FINE - 1), u = 1 - t
      to[p * 3] = line[i * 2]
      to[p * 3 + 1] = line[i * 2 + 1]
      to[p * 3 + 2] = base(t) + 3 * t * u * (u * oa + t * ob) + (left ? tmp[i] * smooth(far[i] / OWN) : 0)
    }
  }
  /** Picks the way a lead lies at rest: hanging as it likes, or a little to one side where that spares it a climb. */
  private settle(a: Spot, b: Spot, lane: number, to: Float32Array): Lie {
    let best = LIES[0], least = Number.POSITIVE_INFINITY
    for (const lie of LIES) {
      this.route(a, b, 1, lane, to, lie)
      let top = 0
      for (let p = 2; p < POINTS * 3; p += 3) if (to[p] > top) top = to[p]
      const cost = lie.cost + Math.max(0, 12 - tightest(to)) * 5 + top * 1.2
      if (cost < least) { least = cost; best = lie }
    }
    return best
  }
  /** The order to lay leads in, short ones underneath, and the way each one lies among the others. */
  arrange(leads: readonly Run[]): { index: number; lie: Lie }[] {
    const span = (l: Run) => Math.hypot(l.from.x - l.to.x, l.from.y - l.to.y), path = new Float32Array(POINTS * 3)
    const order = leads.map((_, i) => i).sort((i, k) => span(leads[i]) - span(leads[k]) || i - k)
    this.reset(leads.flatMap((l) => [l.from, l.to]))
    return order.map((index) => {
      const l = leads[index], lie = this.settle(l.from, l.to, l.lane, path)
      this.route(l.from, l.to, 1, l.lane, path, lie)
      this.add(path)
      return { index, lie }
    })
  }
  /** Lays a finished path down, for the next leads to pass over. */
  add(path: Float32Array) {
    for (let p = 0; p < POINTS - 1; p++) {
      const o = p * 3, dx = path[o + 3] - path[o], dy = path[o + 4] - path[o + 1], n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / CELL))
      for (let k = 0; k < n; k++) {
        const f = k / n, z = Math.min(HIGHEST, path[o + 2] + (path[o + 5] - path[o + 2]) * f)
        this.disc(this.now, path[o] + dx * f, path[o + 1] + dy * f, LEAD_R, z + LEAD_R - AIR * 0.6)
      }
    }
  }
}
/** The smallest radius along a path, mm. */
export function tightest(a: Float32Array): number {
  let most = 0
  for (let p = 3; p < (POINTS - 1) * 3; p += 3) {
    const ux = a[p] - a[p - 3], uy = a[p + 1] - a[p - 2], uz = a[p + 2] - a[p - 1], vx = a[p + 3] - a[p], vy = a[p + 4] - a[p + 1], vz = a[p + 5] - a[p + 2]
    const cross = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
    most = Math.max(most, (2 * cross) / (Math.hypot(ux, uy, uz) * Math.hypot(vx, vy, vz) * Math.hypot(ux + vx, uy + vy, uz + vz) || 1))
  }
  return most ? 1 / most : Number.POSITIVE_INFINITY
}
function widen(x: Float64Array, y: Float64Array, r: number) {
  for (let i = 0; i < FINE; i++) {
    let m = 0
    for (let k = Math.max(0, i - r); k <= Math.min(FINE - 1, i + r); k++) if (x[k] > m) m = x[k]
    y[i] = m
  }
}
function average(x: Float64Array, y: Float64Array, r: number) {
  let s = 0
  const at = (i: number) => x[i < 0 ? 0 : i >= FINE ? FINE - 1 : i]
  for (let k = -r; k <= r; k++) s += at(k)
  for (let i = 0; i < FINE; i++) {
    y[i] = s / (2 * r + 1)
    s += at(i + r + 1) - at(i - r)
  }
}
