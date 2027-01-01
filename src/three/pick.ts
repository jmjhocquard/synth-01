import { type Camera, Matrix4, type Object3D, Ray, Vector3 } from 'three'
import { BODY, DECK, LEAD, MODULES, PARAMS } from '../spec/instrument.ts'
import { SOLID } from './solids.ts'

export type Hit =
  | { kind: 'param'; id: string }
  | { kind: 'jack'; dir: 'in' | 'out'; id: string }
  | { kind: 'key'; note: number; force: number }
  | { kind: 'step'; index: number }
  | { kind: 'deck'; id: string }
  | { kind: 'wheel'; id: 'bend' | 'mod' }
  | { kind: 'screen' }
  | { kind: 'module'; id: string }

/** What can be touched, as the upright solid it fills: middle, half sizes, height above its surface. Round ones have one radius, `rx`. */
interface Solid { x: number; y: number; rx: number; ry: number; top: number; round: boolean; hit: Hit }
const round = (x: number, y: number, r: number, top: number, hit: Hit): Solid => ({ x, y, rx: r, ry: r, top, round: true, hit })
const box = (x: number, y: number, rx: number, ry: number, top: number, hit: Hit): Solid => ({ x, y, rx, ry, top, round: false, hit })

const PANEL: Solid[] = [
  ...PARAMS.map((p): Solid => {
    const hit: Hit = { kind: 'param', id: p.id }
    if (p.kind === 'knob' || p.kind === 'selector' || p.kind === 'knobL') { const s = SOLID[LEAD.has(p.id) ? 'knobL' : p.kind]; return round(p.x, p.y, s.r, s.top, hit) }
    const s = SOLID[p.kind as 'fader' | 'switch' | 'button']
    return box(p.x, p.y, s.rx, s.ry, s.top, hit)
  }),
  ...MODULES.flatMap((m) => [...m.inputs, ...m.outputs]).map((p) => round(p.x, p.y, SOLID.jack.r, SOLID.jack.top, { kind: 'jack', dir: p.dir, id: p.id })),
]
const DECK_T: Solid[] = [
  ...DECK.knobs.map((k) => round(k.x, k.y, SOLID.knob.r, SOLID.knob.top, { kind: 'deck', id: k.id })),
  ...DECK.wheels.map((w) => box(w.x, w.y, SOLID.wheel.rx, SOLID.wheel.ry, SOLID.wheel.top, { kind: 'wheel', id: w.id })),
  ...DECK.buttons.map((b) => box(b.x, b.y, b.w / 2, b.h / 2, SOLID[/^(part|page)/.test(b.id) ? 'small' : 'machine'].top, { kind: 'deck', id: b.id })),
  ...Array.from({ length: DECK.steps.count }, (_, i) => box(DECK.steps.x + i * DECK.steps.pitch, DECK.steps.y, DECK.steps.w / 2, DECK.steps.h / 2, SOLID.step.top, { kind: 'step', index: i })),
]
/** The faces behind them: the glass and the plates. They answer where nothing else does. */
const FACES: Solid[] = [
  box(BODY.display.x + BODY.display.w / 2, BODY.display.y + BODY.display.h / 2, BODY.display.w / 2, BODY.display.h / 2, 0, { kind: 'screen' }),
  ...MODULES.map((m) => box(m.x + m.w / 2, m.y + m.h / 2, m.w / 2, m.h / 2, 0, { kind: 'module', id: m.id })),
]
const BLACK = new Set([1, 3, 6, 8, 10])
const K = DECK.keys
/** Every key with the middle of its width, mm on the deck. */
export const KEYS = (() => {
  const out: { note: number; x: number; black: boolean }[] = []
  let w = 0
  for (let i = 0; i < K.count; i++) {
    const note = K.first + i, black = BLACK.has(note % 12)
    out.push({ note, black, x: black ? K.x + w * K.whitePitch : K.x + (w++ + 0.5) * K.whitePitch })
  }
  return out
})()

const inv = new Matrix4(), ray = new Ray(), p = new Vector3(), origin = new Vector3()

/** Puts the ray through a screen point into the space of a surface. False from behind or edge-on. */
function aim(surface: Object3D, camera: Camera, nx: number, ny: number): boolean {
  origin.setFromMatrixPosition(camera.matrixWorld)
  p.set(nx, ny, 0.5).unproject(camera).sub(origin).normalize()
  inv.copy(surface.matrixWorld).invert()
  ray.set(origin, p).applyMatrix4(inv)
  return ray.direction.z < -0.02
}
/** Where a screen ray meets a surface, in millimetres on it. Null from behind or edge-on. */
export function onSurface(surface: Object3D, camera: Camera, nx: number, ny: number, height: number): { x: number; y: number } | null {
  if (!aim(surface, camera, nx, ny)) return null
  const t = (height / 1000 - ray.origin.z) / ray.direction.z
  if (t < 0) return null
  return { x: (ray.origin.x + ray.direction.x * t) * 1000, y: (ray.origin.y + ray.direction.y * t) * 1000 }
}
const FAR = Number.POSITIVE_INFINITY
/** Where the current ray enters an upright box, as a distance along it in metres, or infinity. */
function enterBox(x0: number, x1: number, y0: number, y1: number, z1: number): number {
  let near = 0, far = FAR
  for (let k = 0; k < 3; k++) {
    const lo = k === 0 ? x0 : k === 1 ? y0 : 0, hi = k === 0 ? x1 : k === 1 ? y1 : z1
    const o = ray.origin.getComponent(k) * 1000, d = ray.direction.getComponent(k) * 1000
    const a = (lo - o) / d, b = (hi - o) / d
    near = Math.max(near, Math.min(a, b))
    far = Math.min(far, Math.max(a, b))
  }
  return near <= far ? near : FAR
}
function enterRound(x: number, y: number, r: number, top: number): number {
  const ox = ray.origin.x * 1000 - x, oy = ray.origin.y * 1000 - y, oz = ray.origin.z * 1000, dx = ray.direction.x * 1000, dy = ray.direction.y * 1000, dz = ray.direction.z * 1000
  // Between its top and its foot the ray has to be inside the circle.
  const t0 = (top - oz) / dz, t1 = -oz / dz, a = dx * dx + dy * dy, b = ox * dx + oy * dy, c = ox * ox + oy * oy - r * r
  if (a < 1e-9) return c <= 0 ? t0 : FAR
  const q = b * b - a * c
  if (q < 0) return FAR
  const near = Math.max(t0, (-b - Math.sqrt(q)) / a), far = Math.min(t1, (-b + Math.sqrt(q)) / a)
  return near <= far && near >= 0 ? near : FAR
}
const enter = (s: Solid, grow: number) => (s.round ? enterRound(s.x, s.y, s.rx + grow, s.top) : enterBox(s.x - s.rx - grow, s.x + s.rx + grow, s.y - s.ry - grow, s.y + s.ry + grow, s.top))

/** What the current ray meets first, or, with `grow`, whose middle it passes nearest. */
function find(list: readonly Solid[], grow: number): { hit: Hit; t: number } | null {
  let best: { hit: Hit; t: number } | null = null, least = FAR
  for (const s of list) {
    const t = enter(s, grow)
    if (t === FAR) continue
    let rank = t
    if (grow) {
      const k = (s.top / 1000 - ray.origin.z) / ray.direction.z
      rank = Math.hypot(Math.max(0, Math.abs((ray.origin.x + ray.direction.x * k) * 1000 - s.x) - s.rx), Math.max(0, Math.abs((ray.origin.y + ray.direction.y * k) * 1000 - s.y) - s.ry))
    }
    if (rank < least) { least = rank; best = { hit: s.hit, t } }
  }
  return best
}
/** The sharps reach from here to the back of the bed; the naturals end a little before. */
const BACK = K.y + K.depth, FRONT = BACK - K.blackL
/** Playing nearer the front of a cap is louder, as on a real key. */
const force = (y: number, y0: number, len: number) => Math.max(0.35, Math.min(1, 1.02 - ((y - y0) / len) * 0.6))
function key(): { hit: Hit; t: number } | null {
  let t = FAR, on: (typeof KEYS)[number] | null = null
  const meet = (k: (typeof KEYS)[number], half: number, y0: number, y1: number, top: number) => { const at = enterBox(k.x - half, k.x + half, y0, y1, top); if (at < t) { t = at; on = k } }
  for (const k of KEYS) {
    if (k.black) { meet(k, K.blackW / 2, FRONT, BACK, SOLID.key.black); continue }
    meet(k, K.whitePitch / 2, K.y, K.y + K.whiteL, SOLID.key.white)
    // The joint and the open bed belong to the natural before them, so that no finger falls between two keys.
    meet(k, K.whitePitch / 2, K.y + K.whiteL, BACK, SOLID.key.bed)
  }
  const hit = on as (typeof KEYS)[number] | null
  if (!hit) return null
  const y = (ray.origin.y + ray.direction.y * t) * 1000
  return { t, hit: { kind: 'key', note: hit.note, force: hit.black ? force(y, FRONT, K.blackL) : force(y, K.y, K.whiteL) } }
}
/** The pads that take the place of the keys, as solids on the deck. */
export const PADS: readonly Solid[] = Array.from({ length: DECK.pads.count }, (_, i) => box(DECK.pads.x + (i % DECK.pads.across) * DECK.pads.pitchX, DECK.pads.y + Math.floor(i / DECK.pads.across) * DECK.pads.pitchY, DECK.pads.w / 2, DECK.pads.h / 2, SOLID.pad.top, { kind: 'step', index: i }))
/** A pad answers as the key of its note does. */
function pad(notes: readonly number[]): { hit: Hit; t: number } | null {
  const h = find(PADS, 0), i = h?.hit.kind === 'step' ? h.hit.index : -1
  if (!h || !(notes[i] >= 0 && notes[i] < 128)) return null
  return { t: h.t, hit: { kind: 'key', note: notes[i], force: force((ray.origin.y + ray.direction.y * h.t) * 1000, PADS[i].y - PADS[i].ry, 2 * PADS[i].ry) } }
}
/** The key under a screen point, wherever on its top or front the pointer is; or the pad, where `pads` gives the notes of those. */
export function pickKey(deck: Object3D, cam: Camera, nx: number, ny: number, pads?: readonly number[]): Hit | null {
  return aim(deck, cam, nx, ny) ? ((pads ? pad(pads) : key())?.hit ?? null) : null
}

/** The case hides the front from a camera behind the panel. */
const behind = (panel: Object3D, cam: Camera) => origin.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(inv.copy(panel.matrixWorld).invert()).z < 0
/** Where the current ray reaches the sheet of its surface, as a distance, or infinity beside it. */
function sheet(w: number, h: number): number {
  const t = -ray.origin.z / ray.direction.z, x = (ray.origin.x + ray.direction.x * t) * 1000, y = (ray.origin.y + ray.direction.y * t) * 1000
  return x >= 0 && x <= w && y >= 0 && y <= h ? t : FAR
}
/** A pointer may miss a part by this much, mm, and still means it. */
const NEAR = 2.4

/** What a screen point touches: the part whose own solid the ray enters first; failing that the nearest one within reach; failing that the plate. */
export function pick(panel: Object3D, deck: Object3D, cam: Camera, nx: number, ny: number, grow = 0, pads?: readonly number[]): Hit | null {
  if (behind(panel, cam)) return null
  const near: { hit: Hit; t: number }[] = [], wide: { hit: Hit; t: number }[] = []
  // From behind and above, the panel stands before the keys.
  const wall = aim(panel, cam, nx, ny) ? sheet(BODY.panel.w, BODY.panel.h) : FAR
  const add = (to: typeof near, h: { hit: Hit; t: number } | null, most = FAR) => { if (h && h.t <= most) to.push(h) }
  if (aim(deck, cam, nx, ny)) { add(near, pads ? pad(pads) : key(), wall); add(near, find(DECK_T, 0), wall); add(wide, find(DECK_T, NEAR + grow), wall) }
  if (aim(panel, cam, nx, ny)) { add(near, find(PANEL, 0)); add(wide, find(PANEL, NEAR + grow)); if (!near.length && !wide.length) add(wide, find(FACES, 0)) }
  return (near.length ? near : wide).reduce<{ hit: Hit | null; t: number }>((a, b) => (b.t < a.t ? b : a), { hit: null, t: FAR }).hit
}
