import { describe, expect, it } from 'vitest'
import { PRESETS } from '../../src/content/presets.ts'
import { checkConnection } from '../../src/patch/rules.ts'
import { BODY, DECK, INPUTS, OUTPUTS, PARAMS, inputById, outputById } from '../../src/spec/instrument.ts'
import { Bed, LEAD_R, PLUG_TOP, POINTS, type Spot } from '../../src/three/route.ts'

type P = readonly [number, number, number]
const read = (a: Float32Array) => Array.from({ length: POINTS }, (_, i): P => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]])
/** Points along the drawn tube, every millimetre or so. */
const dense = (pts: P[]) => pts.slice(1).flatMap((b, i) => {
  const a = pts[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])))
  return Array.from({ length: n }, (_, k): P => [0, 1, 2].map((c) => a[c] + ((b[c] - a[c]) * k) / n) as unknown as P)
})
/** Distance from a point to a solid standing on the panel, 0 inside. */
const cylinder = (p: P, x: number, y: number, r: number, top: number) => Math.hypot(Math.max(0, Math.hypot(p[0] - x, p[1] - y) - r), Math.max(0, p[2] - top))
const block = (p: P, x: number, y: number, rx: number, ry: number, top: number) => Math.hypot(Math.max(0, Math.abs(p[0] - x) - rx), Math.max(0, Math.abs(p[1] - y) - ry), Math.max(0, p[2] - top))

const rake = (BODY.panel.rakeDeg * Math.PI) / 180
/** The first thing a lead touches, with sizes taken from the Blender parts, or null. */
function touches(path: P[], ends: Spot[], plugs: Spot[]): string | null {
  for (const p of dense(path)) {
    if (p[0] < LEAD_R || p[0] > BODY.panel.w - LEAD_R) return 'cheek'
    if (p[2] < LEAD_R) return 'panel'
    // Deck coordinates: d in front of the hinge, h above the deck.
    const d = -p[1] * Math.cos(rake) + p[2] * Math.sin(rake), h = p[1] * Math.sin(rake) + p[2] * Math.cos(rake)
    const y = BODY.deck.d - d
    if (d > 0 && h < LEAD_R) return 'deck'
    const keysEnd = DECK.keys.y + DECK.keys.whiteL
    if (d > 0 && y < keysEnd + LEAD_R && h < 16.2 + LEAD_R) return 'keyboard'
    if (d > 0 && y >= keysEnd + LEAD_R && h < 10 + LEAD_R) return 'deck controls'
    for (const k of PARAMS) {
      const gap = k.kind === 'knobL' ? cylinder(p, k.x, k.y, 11, 13) : k.kind === 'fader' ? block(p, k.x, k.y, 4.7, 21.3, 8) : k.kind === 'switch' ? cylinder(p, k.x, k.y, 3.4, 10)
        : k.kind === 'button' ? block(p, k.x, k.y, 3.5, 2.5, 2.4) : cylinder(p, k.x, k.y, 6, 10)
      if (gap < LEAD_R) return k.id
    }
    for (const q of plugs) if (!ends.includes(q) && cylinder(p, q.x, q.y, 3.55, 27) < LEAD_R) return 'another plug'
    const s = BODY.display
    if (block(p, s.x + s.w / 2, s.y + s.h / 2, s.w / 2 + s.bezel, s.h / 2 + s.bezel, 6) < LEAD_R) return 'display'
  }
  return null
}
/** Smallest radius of the bend, mm. */
function tightest(pts: P[]) {
  let r = Infinity
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b, c] = [pts[i - 1], pts[i], pts[i + 1]], len = (u: P, v: P) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2])
    const p = len(a, b), q = len(b, c), s = len(a, c), h = (p + q + s) / 2
    r = Math.min(r, (p * q * s) / (4 * Math.sqrt(Math.max(1e-9, h * (h - p) * (h - q) * (h - s)))))
  }
  return r
}
const pairs = OUTPUTS.flatMap((o) => INPUTS.filter((i) => checkConnection(o.id, i.id, []).ok).map((i) => [o, i] as const))
/** Lays a patch as the stage does; the paths come back in the order of the list. */
const lay = (bed: Bed, list: (readonly [Spot, Spot])[], sag = 1) => {
  const runs = list.map(([from, to], n) => ({ from, to, lane: n % 5 })), out: P[][] = []
  const order = bed.arrange(runs)
  bed.reset(list.flat())
  for (const { index, lie } of order) {
    const { from, to, lane } = runs[index], path = new Float32Array(POINTS * 3)
    bed.route(from, to, sag, lane, path, lie)
    bed.add(path)
    out[index] = read(path)
  }
  return out
}
/** The largest change of curvature along a lead, per mm: a kink shows up here even where the bend itself is wide. */
function kink(pts: P[]) {
  let most = 0, last = -1
  for (let i = 1; i < pts.length - 1; i++) {
    const k = 1 / tightest(pts.slice(i - 1, i + 2)), step = Math.max(0.5, Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]))
    if (last >= 0) most = Math.max(most, Math.abs(k - last) / step)
    last = k
  }
  return most
}
/** Closest approach of two leads away from their plugs, mm. */
function gap(a: P[], b: P[], ends: Spot[]) {
  let least = Number.POSITIVE_INFINITY
  for (const u of dense(a)) {
    // Two leads from one socket share it, and leads meet at neighbouring plugs.
    if (ends.some((e) => Math.hypot(u[0] - e.x, u[1] - e.y) < 12)) continue
    for (const v of b) least = Math.min(least, Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]))
  }
  return least
}
const crowds = (rounds: number, size: number) => {
  let seed = 11
  const rnd = (n: number) => (seed = (seed * 16807) % 2147483647) % n
  return Array.from({ length: rounds }, () => {
    const used = new Set<string>()
    return Array.from({ length: size * 3 }, () => pairs[rnd(pairs.length)]).filter(([, b]) => !used.has(b.id) && used.add(b.id)).slice(0, size)
  })
}

describe('patch leads', () => {
  it('every possible connection clears the keys, the case and every control, at any slack', () => {
    const bed = new Bed(), bad: string[] = []
    expect(pairs.length).toBeGreaterThan(500)
    for (const [a, b] of pairs) for (const sag of [0.15, 1, 1.25]) {
      const [path] = lay(bed, [[a, b]], sag), hit = touches(path, [a, b], [a, b])
      if (hit) bad.push(`${a.id} > ${b.id} at ${sag}: ${hit}`)
    }
    expect(bad).toEqual([])
  })
  it('leads start in their sockets, leave along the plug and never bend sharply', () => {
    const bed = new Bed()
    for (const [a, b] of pairs) {
      const [p] = lay(bed, [[a, b]]), end = p[POINTS - 1]
      expect(Math.hypot(p[0][0] - a.x, p[0][1] - a.y, p[0][2] - PLUG_TOP)).toBeLessThan(1e-3)
      expect(Math.hypot(end[0] - b.x, end[1] - b.y, end[2] - PLUG_TOP)).toBeLessThan(1e-3)
      for (const [u, v] of [[p[0], p[1]], [end, p[POINTS - 2]]]) expect((v[2] - u[2]) / Math.hypot(v[0] - u[0], v[1] - u[1], v[2] - u[2]), `${a.id} > ${b.id}`).toBeGreaterThan(0.85)
      // A lead is 3.3 mm thick. Neighbouring sockets leave room only for a small loop; any longer run must bend wide.
      expect(tightest(p), `${a.id} > ${b.id}`).toBeGreaterThan(Math.hypot(a.x - b.x, a.y - b.y) < 60 ? 5 : 8)
    }
  })
  it('crowded panels stay clear as well, plugs and other leads included', () => {
    const bed = new Bed(), bad: string[] = []
    for (const [round, list] of crowds(25, 24).entries()) {
      const all = list.flat(), paths = lay(bed, list)
      paths.forEach((p, i) => {
        const hit = touches(p, list[i] as unknown as Spot[], all)
        if (hit) bad.push(`round ${round}: ${list[i][0].id} > ${list[i][1].id}: ${hit}`)
      })
    }
    expect(bad).toEqual([])
  })
  it.each([8, 16, 24])('%i leads at once bend wide and without kinks', (size) => {
    const bed = new Bed(), bad: string[] = []
    for (const list of crowds(25, size)) lay(bed, list).forEach((p, i) => {
      const [a, b] = list[i], r = tightest(p), k = kink(p), top = Math.max(...p.map((q) => q[2]))
      if (r < (Math.hypot(a.x - b.x, a.y - b.y) < 60 ? 5 : 8) || k > 0.05 || top > 110) bad.push(`${a.id} > ${b.id}: bend ${r.toFixed(1)}, kink ${k.toFixed(3)}, top ${top.toFixed(0)}`)
    })
    expect(bad).toEqual([])
  })
  it('the leads of a patch pass over each other instead of through', () => {
    const bed = new Bed(), patches = PRESETS.map((s) => s.cables.map((c) => [outputById.get(c.from)!, inputById.get(c.to)!] as const))
    for (const list of [...patches, ...crowds(6, 12)]) {
      const paths = lay(bed, list)
      paths.forEach((p, i) => { for (let k = 0; k < i; k++) expect(gap(p, paths[k], [...list[i], ...list[k]])).toBeGreaterThan(LEAD_R * 1.8) })
    }
  })
  it('a patch is always laid the same way', () => {
    const [list] = crowds(1, 16)
    expect(lay(new Bed(), list)).toEqual(lay(new Bed(), list))
  })
})
