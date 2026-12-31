import {
  Box3, type BufferGeometry, CanvasTexture, Color, DynamicDrawUsage, type Group, InstancedMesh, LinearMipmapLinearFilter, type Material, Matrix4, Mesh,
  MeshBasicMaterial, type MeshStandardMaterial, type Object3D, Quaternion, SRGBColorSpace, type Texture, Vector3,
} from 'three'
import { MODULES, PARAMS, mustParam } from '../spec/instrument.ts'
import { toNorm } from '../spec/values.ts'
import { DISPLAY_H, DISPLAY_W } from '../ui/display.ts'
import { MAKES, wearSurface } from './surface.ts'

/** Half the travel of a knob, radians. */
export const SWEEP = (135 * Math.PI) / 180
const PRESS = 0.0012
const FADER = 0.017
const LAYERS = ['keys', 'deck', 'panel', 'board', 'deckboard', 'power', 'chassis'] as const
export type LayerId = (typeof LAYERS)[number]

/** How far each layer goes when the instrument is taken apart, metres: x, back, up. */
const LIFT: Record<LayerId, readonly [number, number, number]> = {
  keys: [0, -0.03, 0.18], deck: [0, -0.03, 0.26], panel: [0, 0.03, 0.33], board: [0, 0.01, 0.19], deckboard: [0, -0.02, 0.105], power: [0, 0, 0.09], chassis: [0, 0, 0],
}
/** Where each lamp of the output meter lights, as printed beside it: 0 at the top lamp, then -6, -18 and -36 dB. */
export const METER_DB = [-48, -42, -36, -30, -24, -18, -14, -10, -6, -4, -2, 0]
/** Where a layer is at `f`, 0 closed to 1 open. It rises first and moves aside later, so that nothing goes through the walls of the case. */
export const lifted = (id: LayerId, f: number) => [LIFT[id][0] * f * f, LIFT[id][1] * f * f, LIFT[id][2] * f] as const

interface Slot { mesh: InstancedMesh; index: number }
interface Item {
  id: string
  slots: Slot[]
  /** Rest transform in the space of the layer that owns the instances. */
  rest: Matrix4
  value: number
  shown: number
  kind: 'turn' | 'fader' | 'tilt' | 'press' | 'key' | 'wheel' | 'none'
}
const nameOf = (o: Object3D): string => (o.userData.name as string | undefined) ?? o.name

const Z = new Vector3(0, 0, 1), X = new Vector3(1, 0, 0)
const q = new Quaternion(), t = new Vector3(), one = new Vector3(1, 1, 1), pose = new Matrix4(), full = new Matrix4()

/**
 * The instrument as the renderer sees it. Repeated parts become instanced meshes hung on their
 * layer, so exploding a layer moves everything on it and turning a knob writes one matrix.
 */
export class InstrumentModel {
  readonly root: Group
  readonly layers = new Map<LayerId, Object3D>()
  readonly items = new Map<string, Item>()
  readonly jacks = new Map<string, Object3D>()
  readonly screen: CanvasTexture
  readonly canvas: HTMLCanvasElement
  readonly bounds = new Box3()
  /** Bounds with every layer apart. */
  readonly openBounds = new Box3()
  /** Set when anything moved and shadows need redrawing. */
  moved = true
  private finish = new Map<string, { material: MeshStandardMaterial; modelled: Color }>()
  private ledColor = new Map<string, Color>()
  private home = new Map<LayerId, Vector3>()
  private dirty = new Set<InstancedMesh>()
  private owned: { dispose(): void }[] = []
  plug: { geometry: BufferGeometry; material: Material }[] = []

  constructor(scene: Group) {
    this.root = scene
    scene.updateMatrixWorld(true)
    const named = new Map<string, Object3D>()
    scene.traverse((o) => { const n = nameOf(o); if (n && !named.has(n)) named.set(n, o) })
    for (const l of LAYERS) {
      const o = named.get(`layer:${l}`)
      if (o) { this.layers.set(l, o); this.home.set(l, o.position.clone()) }
    }
    const proto = named.get('proto:plug')
    if (proto) {
      proto.traverse((o) => { if (o instanceof Mesh) this.plug.push({ geometry: o.geometry, material: o.material as Material }) })
      proto.removeFromParent()
    }
    this.canvas = document.createElement('canvas')
    this.canvas.width = DISPLAY_W
    this.canvas.height = DISPLAY_H
    this.screen = new CanvasTexture(this.canvas)
    this.screen.colorSpace = SRGBColorSpace
    this.screen.flipY = false
    // The display is usually drawn several times smaller than its picture, so it needs the smaller copies.
    this.screen.generateMipmaps = true
    this.screen.minFilter = LinearMipmapLinearFilter
    this.instance(scene)
    for (const [n, o] of named) if (n.startsWith('jack:')) this.jacks.set(n, o)
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return
      const m = o.material as MeshStandardMaterial
      if (m.name === 'Screen') {
        o.material = new MeshBasicMaterial({ map: this.screen, toneMapped: false })
        this.owned.push(o.material as Material)
      } else if (m.name === 'Glass') {
        m.transparent = true
        m.opacity = 0.08
        m.roughness = 0.08
        m.depthWrite = false
      }
      const print = m.name.startsWith('Print')
      o.castShadow = !print && m.name !== 'Glass' && m.name !== 'Led' && m.name !== 'Screen'
      o.receiveShadow = m.name !== 'Glass'
    })
    // The body and the plates share materials in the file, and so do their lettering and the bores of the jacks. A skin tells them apart.
    const own = new Map<string, MeshStandardMaterial>()
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return
      const m = o.material as MeshStandardMaterial, body = (() => { for (let p: Object3D | null = o; p; p = p.parent) if (nameOf(p) === 'static.chassis') return true; return false })()
      const name = o instanceof InstancedMesh ? '' : m.name === 'PrintDark' ? (body ? 'CaseInk' : 'Ink') : m.name === 'Cream' && body ? 'Case' : ''
      if (name) {
        const c = own.get(name) ?? m.clone()
        c.name = name
        own.set(name, c)
        o.material = c
      }
      const x = o.material as MeshStandardMaterial
      if (x.color && !this.finish.has(x.name)) this.finish.set(x.name, { material: x, modelled: x.color.clone() })
    })
    this.owned.push(...own.values())
    this.bounds.setFromObject(scene)
    this.explode(1)
    scene.updateMatrixWorld(true)
    this.openBounds.setFromObject(scene)
    this.explode(0)
    scene.updateMatrixWorld(true)
  }

  /** Puts the instrument in the colours of a skin. What the skin does not name goes back to how it was modelled. */
  wear(skin: Readonly<Record<string, string>>) {
    for (const [name, f] of this.finish) if (skin[name]) f.material.color.set(skin[name]); else f.material.color.copy(f.modelled)
  }
  /** Gives the materials the grain and traces of real ones. */
  roughen(map: Texture) {
    this.owned.push(map)
    for (const [name, f] of this.finish) if (MAKES[name]) wearSurface(f.material, MAKES[name], map)
  }
  private layerOf(o: Object3D): Object3D {
    for (let p: Object3D | null = o; p; p = p.parent) if (nameOf(p).startsWith('layer:')) return p
    return this.root
  }

  private instance(scene: Group) {
    interface Use { layer: Object3D; geometry: BufferGeometry; material: Material; nodes: { owner: Object3D; mesh: Mesh }[] }
    const uses = new Map<string, Use>()
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return
      let owner: Object3D = o
      while (!nameOf(owner).includes(':') && owner.parent) owner = owner.parent
      if (/^(layer|pivot|proto|screen)|^SYNTH01/.test(nameOf(owner))) return
      const layer = this.layerOf(o)
      const k = `${layer.uuid}|${o.geometry.uuid}|${(o.material as Material).uuid}`
      const u: Use = uses.get(k) ?? { layer, geometry: o.geometry, material: o.material as Material, nodes: [] }
      u.nodes.push({ owner, mesh: o })
      uses.set(k, u)
    })
    for (const u of uses.values()) {
      const led = u.material.name === 'Led'
      const mat = led ? new MeshBasicMaterial({ toneMapped: false }) : u.material
      if (led) { mat.name = 'Led'; this.owned.push(mat) }
      const im = new InstancedMesh(u.geometry, mat, u.nodes.length)
      im.instanceMatrix.setUsage(DynamicDrawUsage)
      im.frustumCulled = false
      const inv = new Matrix4().copy(u.layer.matrixWorld).invert()
      u.nodes.forEach(({ owner, mesh }, i) => {
        const id = nameOf(owner)
        let it = this.items.get(id)
        if (!it) {
          it = { id, slots: [], rest: new Matrix4().multiplyMatrices(inv, owner.matrixWorld), value: 0, shown: Number.NaN, kind: kindOf(id) }
          this.items.set(id, it)
        }
        it.slots.push({ mesh: im, index: i })
        im.setMatrixAt(i, it.rest)
        if (led) im.setColorAt(i, new Color(0x2a2b28))
        mesh.removeFromParent()
      })
      u.layer.add(im)
      this.owned.push(im)
    }
  }

  /** Queues a control pose. Values are travel 0..1; wheels take -1..1, keys and buttons 0 or 1. */
  set(id: string, value: number) {
    const it = this.items.get(id)
    if (it) it.value = value
  }
  /** Moves parts toward their targets. Returns true while something is still travelling. */
  step(dt: number, instant: boolean): boolean {
    let busy = false
    for (const it of this.items.values()) {
      if (it.kind === 'none' || it.shown === it.value) continue
      const rate = it.kind === 'key' || it.kind === 'press' ? 45 : 24
      const first = Number.isNaN(it.shown)
      let v = first || instant ? it.value : it.shown + (it.value - it.shown) * (1 - Math.exp(-rate * dt))
      if (Math.abs(v - it.value) < 0.0015) v = it.value
      else busy = true
      it.shown = v
      this.place(it, v)
      this.moved = true
    }
    for (const m of this.dirty) m.instanceMatrix.needsUpdate = true
    this.dirty.clear()
    return busy
  }
  private place(it: Item, v: number) {
    posed(it.kind, v)
    full.multiplyMatrices(it.rest, pose)
    for (const s of it.slots) { s.mesh.setMatrixAt(s.index, full); this.dirty.add(s.mesh) }
  }
  led(id: string, color: Color, level: number): boolean {
    const it = this.items.get(id)
    if (!it) return false
    const c = this.ledColor.get(id) ?? new Color(-1, 0, 0)
    // Unlit lamps still read as small dark lenses.
    const l = Math.round(level * 32) / 32
    const r = 0.035 + color.r * l * 1.5, g = 0.036 + color.g * l * 1.5, b = 0.032 + color.b * l * 1.5
    if (c.r === r && c.g === g && c.b === b) return false
    c.setRGB(r, g, b)
    this.ledColor.set(id, c)
    for (const s of it.slots) { s.mesh.setColorAt(s.index, c); s.mesh.instanceColor!.needsUpdate = true }
    return true
  }
  /** Separates the layers, 0 closed to 1 open. */
  explode(f: number) {
    for (const [id, o] of this.layers) {
      const h = this.home.get(id)!, d = lifted(id, f)
      o.position.set(h.x + d[0], h.y + d[1], h.z + d[2])
    }
    this.moved = true
  }
  dispose() {
    for (const o of this.owned) o.dispose()
    this.screen.dispose()
  }
}

/** How a part of this kind stands at `v`, seen from where it rests. The same matrix every time: use it before the next call. */
export function posed(kind: Item['kind'], v: number): Matrix4 {
  q.identity()
  t.set(0, 0, 0)
  switch (kind) {
    case 'turn': q.setFromAxisAngle(Z, SWEEP - v * 2 * SWEEP); break
    case 'fader': t.y = (v - 0.5) * 2 * FADER; break
    case 'tilt': q.setFromAxisAngle(X, (0.5 - v) * 2 * ((14 * Math.PI) / 180)); break
    case 'press': t.z = -PRESS * v; break
    case 'key': q.setFromAxisAngle(X, (3 * Math.PI * v) / 180); break
    case 'wheel': q.setFromAxisAngle(X, -v * 0.5); break
  }
  return pose.compose(t, q, one)
}

const KIND = new Map(PARAMS.map((p) => [`ctl:${p.id}`, p.kind]))
export function kindOf(id: string): Item['kind'] {
  if (id.startsWith('key:')) return 'key'
  if (id.startsWith('wheel:')) return 'wheel'
  if (id.startsWith('step:')) return 'press'
  if (id === 'deck:tempo' || id === 'deck:swing') return 'turn'
  if (id.startsWith('deck:')) return 'press'
  switch (KIND.get(id)) {
    case 'knob': case 'knobL': case 'selector': return 'turn'
    case 'fader': return 'fader'
    case 'switch': return 'tilt'
    case 'button': return 'press'
    default: return 'none'
  }
}
/** Travel for a parameter; selector ticks are printed over the same sweep as knobs. */
export function poseOf(id: string, value: number): number {
  return toNorm(mustParam(id), value)
}
export const MODULE_IDS = MODULES.map((m) => m.id)
