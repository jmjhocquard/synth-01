import { type Node, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import { Matrix4, Vector3 } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { kindOf, posed } from '../../src/three/model.ts'

/** Millimetres of air that must stay between two parts wherever both are moved. */
const AIR = 3
interface Moving { id: string; at: Vector3[]; faces: number[]; rest: Matrix4; plane: string }
const parts: Moving[] = []
beforeAll(async () => {
  await MeshoptDecoder.ready
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).read('public/models/synth01.glb')
  const up = (n: Node): Node | null => { const p = n.getParentNode(); return p && !p.getName().startsWith('pivot:') ? up(p) : p }
  for (const n of doc.getRoot().listNodes()) {
    const mesh = n.getMesh(), id = n.getName()
    if (!mesh || kindOf(id) === 'none') continue
    const pivot = up(n), rest = new Matrix4().fromArray(n.getWorldMatrix())
    if (pivot) rest.premultiply(new Matrix4().fromArray(pivot.getWorldMatrix()).invert())
    let from = 0
    const faces = mesh.listPrimitives().flatMap((p) => { const o = from; from += p.getAttribute('POSITION')!.getCount(); return Array.from(p.getIndices()!.getArray()!, (k) => k + o) })
    const at = mesh.listPrimitives().flatMap((p) => { const a = p.getAttribute('POSITION')!; return Array.from({ length: a.getCount() }, (_, i) => new Vector3().fromArray(a.getElement(i, [] as number[]))) })
    parts.push({ id, at, faces, rest, plane: pivot?.getName() ?? '' })
  }
})
type P = [number, number]
/** What a part covers of its plate, as an outline without dents, in millimetres. */
function outline(m: Moving, v: number): P[] {
  const to = new Matrix4().multiplyMatrices(m.rest, posed(kindOf(m.id), v)), x = new Vector3()
  const pts = m.at.map((p): P => { x.copy(p).applyMatrix4(to); return [x.x * 1000, x.y * 1000] }).sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (q: P[]) => { const h: P[] = []; for (const p of q) { while (h.length > 1 && (h[h.length - 1][0] - h[h.length - 2][0]) * (p[1] - h[h.length - 2][1]) - (h[h.length - 1][1] - h[h.length - 2][1]) * (p[0] - h[h.length - 2][0]) <= 0) h.pop(); h.push(p) } h.pop(); return h }
  return [...half(pts), ...half(pts.reverse())]
}
/** The widest gap between two outlines along any side of either: below zero they overlap. */
function gap(a: P[], b: P[]): number {
  let best = Number.NEGATIVE_INFINITY
  for (const [p, q] of [[a, b], [b, a]]) p.forEach((s, i) => {
    const e = p[(i + 1) % p.length], l = Math.hypot(e[0] - s[0], e[1] - s[1])
    if (l < 1e-6) return
    const nx = (e[1] - s[1]) / l, ny = (s[0] - e[0]) / l
    best = Math.max(best, Math.min(...q.map((c) => (c[0] - s[0]) * nx + (c[1] - s[1]) * ny)))
  })
  return best
}
describe('moving parts of the 3D instrument', () => {
  it('never touch a neighbour, wherever both are turned, pushed or tilted', () => {
    const own = parts.filter((p) => !p.id.startsWith('key:'))
    expect(own.length).toBeGreaterThan(120)
    const all = own.map((m) => ({ m, poses: (kindOf(m.id) === 'wheel' ? [-1, 0, 1] : kindOf(m.id) === 'turn' ? Array.from({ length: 9 }, (_, i) => i / 8) : [0, 0.5, 1]).map((v) => outline(m, v)) }))
    const near: string[] = []
    all.forEach((a, i) => { for (const b of all.slice(i + 1)) {
      if (a.m.plane !== b.m.plane || a.m.rest.elements.slice(12, 14).some((x, k) => Math.abs(x - b.m.rest.elements[12 + k]) > 0.06)) continue
      const g = Math.min(...a.poses.flatMap((p) => b.poses.map((q) => gap(p, q))))
      if (g < AIR) near.push(`${a.m.id} and ${b.m.id}: ${g.toFixed(2)} mm`)
    } })
    expect(near).toEqual([])
  })
  it('keys keep apart along their whole length', () => {
    const keys = parts.filter((p) => p.id.startsWith('key:')).sort((a, b) => Number(a.id.slice(4)) - Number(b.id.slice(4)))
    expect(keys).toHaveLength(37)
    const whole = keys.map((m) => m.at.map((p) => p.clone().applyMatrix4(m.rest).multiplyScalar(1000))), ys = whole.flat().map((p) => p.y), lo = Math.min(...ys), hi = Math.max(...ys)
    /** From where to where a key reaches sideways where it is cut across at `y`. */
    const cut = (k: number, y: number): P | null => {
      let a = Number.POSITIVE_INFINITY, b = Number.NEGATIVE_INFINITY
      for (let f = 0; f < keys[k].faces.length; f++) {
        const p = whole[k][keys[k].faces[f]], q = whole[k][keys[k].faces[f % 3 === 2 ? f - 2 : f + 1]]
        if (p.y > y === q.y > y) continue
        const x = p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y)
        a = Math.min(a, x); b = Math.max(b, x)
      }
      return b > a ? [a, b] : null
    }
    let least = Number.POSITIVE_INFINITY
    for (let i = 1; i < 40; i++) {
      const at = keys.map((_, k) => cut(k, lo + ((hi - lo) * i) / 40)).filter((x) => x !== null).sort((a, b) => a[0] - b[0])
      for (let k = 1; k < at.length; k++) least = Math.min(least, at[k][0] - at[k - 1][1])
    }
    expect(least).toBeGreaterThan(0.2)
    expect(least).toBeLessThan(2)
  })
})
