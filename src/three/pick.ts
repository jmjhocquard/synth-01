import { type Camera, Matrix4, type Object3D, Ray, Vector3 } from 'three'
import { BODY, DECK, MODULES, PARAMS } from '../spec/instrument.ts'

export type Hit =
  | { kind: 'param'; id: string }
  | { kind: 'jack'; dir: 'in' | 'out'; id: string }
  | { kind: 'key'; note: number; force: number }
  | { kind: 'step'; index: number }
  | { kind: 'deck'; id: string }
  | { kind: 'wheel'; id: 'bend' | 'mod' }
  | { kind: 'screen' }
  | { kind: 'module'; id: string }

interface Target { x: number; y: number; rx: number; ry: number; round: boolean; hit: Hit }
const SIZE = { knob: 8.5, selector: 8.5, knobL: 14.5, button: 5 } as const

/** Targets by height above their surface, tallest first, so a knob wins over what it hides. */
const PANEL: [number, Target[]][] = [
  [13, PARAMS.filter((p) => p.kind === 'knob' || p.kind === 'selector' || p.kind === 'knobL').map((p) => {
    const r = SIZE[p.kind as 'knob']
    return { x: p.x, y: p.y, rx: r, ry: r, round: true, hit: { kind: 'param', id: p.id } }
  })],
  [8, PARAMS.filter((p) => p.kind === 'fader' || p.kind === 'switch').map((p) => ({
    x: p.x, y: p.y, rx: 6.5, ry: p.kind === 'fader' ? 22 : 9, round: false, hit: { kind: 'param', id: p.id },
  }))],
  [2, [
    ...PARAMS.filter((p) => p.kind === 'button').map((p): Target => ({ x: p.x, y: p.y, rx: 6, ry: 5, round: false, hit: { kind: 'param', id: p.id } })),
    ...MODULES.flatMap((m) => [...m.inputs, ...m.outputs]).map((p): Target => ({ x: p.x, y: p.y, rx: 6.8, ry: 6.8, round: true, hit: { kind: 'jack', dir: p.dir, id: p.id } })),
  ]],
  [0, [
    { x: BODY.display.x + BODY.display.w / 2, y: BODY.display.y + BODY.display.h / 2, rx: BODY.display.w / 2, ry: BODY.display.h / 2, round: false, hit: { kind: 'screen' } },
    ...MODULES.map((m): Target => ({ x: m.x + m.w / 2, y: m.y + m.h / 2, rx: m.w / 2, ry: m.h / 2, round: false, hit: { kind: 'module', id: m.id } })),
  ]],
]
const DECK_T: [number, Target[]][] = [
  [12, [
    ...DECK.knobs.map((k): Target => ({ x: k.x, y: k.y, rx: 9, ry: 9, round: true, hit: { kind: 'deck', id: k.id } })),
    ...DECK.wheels.map((w): Target => ({ x: w.x, y: w.y, rx: 11, ry: 34, round: false, hit: { kind: 'wheel', id: w.id } })),
  ]],
  [3, [
    ...DECK.buttons.map((b): Target => ({ x: b.x, y: b.y, rx: 9, ry: 8, round: false, hit: { kind: 'deck', id: b.id } })),
    ...Array.from({ length: DECK.steps.count }, (_, i): Target => ({ x: DECK.steps.x + i * DECK.steps.pitch, y: DECK.steps.y, rx: 11, ry: 13, round: false, hit: { kind: 'step', index: i } })),
  ]],
]
const BLACK = new Set([1, 3, 6, 8, 10])
const K = DECK.keys
/** Black keys sit off the line between their neighbours, as on a real keyboard (mm). */
const SHIFT: Record<number, number> = { 1: -2, 3: 2, 6: -2, 8: 0, 10: 2 }
const keys = (() => {
  const white: { note: number; x: number }[] = [], black: { note: number; x: number }[] = []
  let w = 0
  for (let i = 0; i < K.count; i++) {
    const note = K.first + i
    if (BLACK.has(note % 12)) black.push({ note, x: K.x + w * K.whitePitch + SHIFT[note % 12]! })
    else white.push({ note, x: K.x + (w++ + 0.5) * K.whitePitch })
  }
  return { white, black }
})()

const inv = new Matrix4(), ray = new Ray(), p = new Vector3(), origin = new Vector3()

/** Where a screen ray meets a surface, in millimetres on it. Null from behind or edge-on. */
export function onSurface(surface: Object3D, camera: Camera, nx: number, ny: number, height: number): { x: number; y: number } | null {
  origin.setFromMatrixPosition(camera.matrixWorld)
  p.set(nx, ny, 0.5).unproject(camera).sub(origin).normalize()
  inv.copy(surface.matrixWorld).invert()
  ray.set(origin, p).applyMatrix4(inv)
  if (ray.direction.z >= -0.02) return null
  const t = (height / 1000 - ray.origin.z) / ray.direction.z
  if (t < 0) return null
  return { x: (ray.origin.x + ray.direction.x * t) * 1000, y: (ray.origin.y + ray.direction.y * t) * 1000 }
}
function find(list: [number, Target[]][], s: Object3D, cam: Camera, nx: number, ny: number, grow: number): Hit | null {
  for (const [h, targets] of list) {
    const at = onSurface(s, cam, nx, ny, h)
    if (!at) return null
    let best: Hit | null = null, bestD = Infinity
    for (const k of targets) {
      const g = k.hit.kind === 'module' || k.hit.kind === 'screen' ? 0 : grow
      const dx = Math.abs(at.x - k.x), dy = Math.abs(at.y - k.y), d = Math.hypot(dx, dy)
      if (k.round ? d <= k.rx + g : dx <= k.rx + g * 0.4 && dy <= k.ry + g) if (d < bestD) { best = k.hit; bestD = d }
    }
    if (best) return best
  }
  return null
}
const FRONT = K.y + K.whiteL - K.blackL, BACK = K.y + K.whiteL
/** Where the current ray enters an upright box on the deck, as a distance along it, or infinity. */
function enter(x: number, half: number, y0: number, z1: number): number {
  const lo = [x - half, y0, 0], hi = [x + half, BACK, z1]
  let near = 0, far = Number.POSITIVE_INFINITY
  for (let k = 0; k < 3; k++) {
    const o = ray.origin.getComponent(k) * 1000, d = ray.direction.getComponent(k) * 1000
    const a = (lo[k] - o) / d, b = (hi[k] - o) / d
    near = Math.max(near, Math.min(a, b))
    far = Math.min(far, Math.max(a, b))
  }
  return near <= far ? near : Number.POSITIVE_INFINITY
}
/** The key under a screen point, wherever on its top or front the pointer is. */
export function pickKey(deck: Object3D, cam: Camera, nx: number, ny: number): Hit | null {
  // Sets the ray in deck space.
  if (!onSurface(deck, cam, nx, ny, 0)) return null
  let t = Number.POSITIVE_INFINITY, hit: { note: number; black: boolean } | null = null
  const test = (note: number, black: boolean, at: number) => { if (at < t) { t = at; hit = { note, black } } }
  for (const b of keys.black) test(b.note, true, enter(b.x, K.blackW / 2 + 0.6, FRONT, 16.2))
  for (const w of keys.white) test(w.note, false, enter(w.x, K.whitePitch / 2, K.y - 2, 6.2))
  if (!hit) return null
  const { note, black } = hit as { note: number; black: boolean }, y = (ray.origin.y + ray.direction.y * t) * 1000
  return { kind: 'key', note, force: black ? force(y, FRONT, K.blackL) : force(y, K.y, K.whiteL) }
}
/** Playing nearer the front edge is louder, as on a real key. */
const force = (y: number, y0: number, len: number) => Math.max(0.35, Math.min(1, 1.02 - ((y - y0) / len) * 0.6))

/** The case hides the front from a camera behind the panel. */
const behind = (panel: Object3D, cam: Camera) => origin.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(inv.copy(panel.matrixWorld).invert()).z < 0

export function pick(panel: Object3D, deck: Object3D, cam: Camera, nx: number, ny: number, grow = 0): Hit | null {
  if (behind(panel, cam)) return null
  // From the front, whatever stands on the deck is nearer than the panel.
  return pickKey(deck, cam, nx, ny) ?? find(DECK_T, deck, cam, nx, ny, grow) ?? find(PANEL, panel, cam, nx, ny, grow)
}
