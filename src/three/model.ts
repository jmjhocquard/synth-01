import {
  AdditiveBlending, Box3, type BufferGeometry, CanvasTexture, Color, DynamicDrawUsage, type Group, InstancedMesh, LinearMipmapLinearFilter, type Material, Matrix4, Mesh,
  MeshBasicMaterial, type MeshStandardMaterial, type Object3D, Quaternion, type Scene, SRGBColorSpace, type Texture, Vector3,
} from 'three'
import { PARAMS, mustParam } from '../spec/instrument.ts'
import { toNorm } from '../spec/values.ts'
import { DISPLAY_H, DISPLAY_W } from '../spec/plan.ts'
import { LIGHT, brushedRoom } from './room.ts'
import { MAKES, SPLIT, brushed, printed, wearSurface } from './surface.ts'

/** Half the travel of a knob, radians. */
export const SWEEP = (135 * Math.PI) / 180
const PRESS = 0.0012
/** Way of a key of the keyboard, straight down, metres. */
const KEY_TRAVEL = 0.0026
/** Half the way of a fader and of a slide switch, metres. */
const FADER = 0.012, SLIDE = 0.00305
const LAYERS = ['keys', 'deck', 'panel', 'board', 'deckboard', 'power', 'chassis'] as const
export type LayerId = (typeof LAYERS)[number]

/** Nothing of these can be seen from outside while the case is closed. */
const INNER: ReadonlySet<LayerId> = new Set(['board', 'deckboard', 'power'])

/** How far each layer goes when the instrument is taken apart, metres: x, back, up. */
const LIFT: Record<LayerId, readonly [number, number, number]> = {
  keys: [0, -0.03, 0.18], deck: [0, -0.03, 0.26], panel: [0, 0.03, 0.33], board: [0, 0.01, 0.19], deckboard: [0, -0.02, 0.105], power: [0, 0, 0.09], chassis: [0, 0, 0],
}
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
  kind: 'turn' | 'fader' | 'slide' | 'press' | 'key' | 'wheel' | 'none'
  /** The lamp set into a key, which goes down with it. */
  lamp?: Item
}
const nameOf = (o: Object3D): string => (o.userData.name as string | undefined) ?? o.name
const within = (o: Object3D, name: RegExp): boolean => name.test(nameOf(o)) || (!!o.parent && within(o.parent, name))

/** Which of the two front edges a part belongs to. The lamps of the pads are the only ones on their layer, so no mesh is shared between both. */
const frontOf = (n: string) => (/^(pad:|led:pad:|static\.pads)/.test(n) ? 'pads' : /^(key:|static\.keybed)/.test(n) ? 'keys' : null)

/** An unlit lamp, linear. */
const DARK = 0.02, lit = new Color()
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
    for (const [n, o] of named) if (n.startsWith('static.')) { const front = frontOf(n); if (front) this.fronts[front].push(o) }
    this.form(false)
    for (const it of this.items.values()) if (it.kind === 'press') {
      const lamp = this.items.get(`led:${it.id.replace(/^(ctl|deck):/, '')}`)
      if (lamp) { lamp.kind = 'press'; it.lamp = lamp }
    }
    for (const [n, o] of named) if (n.startsWith('jack:')) this.jacks.set(n, o)
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return
      const m = o.material as MeshStandardMaterial
      if (m.name === 'Screen') {
        o.material = new MeshBasicMaterial({ map: this.screen, toneMapped: false })
        this.owned.push(o.material as Material)
      } else if (m.name === 'Glass') {
        // Glass has no colour of its own: what it reflects is added to what lies under it. Held back, so that no value drowns in it.
        m.color.set(0)
        m.transparent = true
        m.blending = AdditiveBlending
        m.roughness = 0.1
        m.opacity = 0.2
        m.depthWrite = false
      }
      const print = m.name.startsWith('Ink')
      o.castShadow = !print && m.name !== 'Glass' && m.name !== 'Led' && m.name !== 'Screen'
      o.receiveShadow = m.name !== 'Glass'
    })
    // One material in the file, more than one in the hand: print on the case and on the plates, and barrels, sharps, their bed and wheels of one dark plastic.
    const own = new Map<string, MeshStandardMaterial>()
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return
      const m = o.material as MeshStandardMaterial
      for (const [name, from, where, roughness] of SPLIT) if (m.name === from && within(o, where)) {
        let x = own.get(name)
        if (!x) { x = m.clone(); x.name = name; x.roughness = roughness; own.set(name, x); this.owned.push(x) }
        o.material = x
      }
      const x = o.material as MeshStandardMaterial
      if (x.color && !this.finish.has(x.name)) this.finish.set(x.name, { material: x, modelled: x.color.clone() })
    })
    for (const [name, x] of this.finish) if (name.startsWith('Ink')) printed(x.material)
    const metal = [...this.finish].filter(([name]) => name === 'Shell' || name === 'Plate' || name === 'Graphite').map(([, f]) => f.material)
    metal.forEach(brushed)
    // Brushed metal sees the room in its own way. It is dressed as soon as it stands in one.
    scene.addEventListener('added', () => { const room = brushedRoom((scene.parent as Scene | null)?.environment ?? null); if (room) for (const m of metal) { m.envMap = room; m.envMapIntensity = LIGHT.metal; m.needsUpdate = true } })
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
        if (led) im.setColorAt(i, new Color(DARK, DARK, DARK))
        mesh.removeFromParent()
      })
      // It is told apart by where it came from, as the single parts are.
      im.name = nameOf(u.nodes[0].owner)
      u.layer.add(im)
      const front = frontOf(im.name)
      if (front) this.fronts[front].push(im)
      this.owned.push(im)
    }
  }

  /** Queues a control pose. Values are travel 0..1; wheels take -1..1, keys and buttons 0 or 1. */
  set(id: string, value: number) {
    const it = this.items.get(id)
    if (!it) return
    it.value = value
    if (it.lamp) it.lamp.value = value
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
    // An unlit lamp is a dark slit: it shows that the key can light.
    const l = Math.round(level * 32) / 32
    const r = DARK + (color.r - DARK) * l, g = DARK + (color.g - DARK) * l, b = DARK + (color.b - DARK) * l
    if (c.r === r && c.g === g && c.b === b) return false
    c.setRGB(r, g, b)
    this.ledColor.set(id, c)
    for (const s of it.slots) { s.mesh.setColorAt(s.index, c); s.mesh.instanceColor!.needsUpdate = true }
    return true
  }
  /** Lights a whole part from within, as a pad or a key that is down: its cap takes `color`. */
  glow(id: string, color: Color | null) {
    const it = this.items.get(id)
    for (const s of it?.slots ?? []) {
      const m = s.mesh.material as MeshStandardMaterial, own = m.color
      if (m.name.startsWith('Ink')) continue
      // The colour of an instance multiplies the one of the finish.
      if (color) lit.setRGB(color.r / own.r, color.g / own.g, color.b / own.b); else lit.setRGB(1, 1, 1)
      s.mesh.setColorAt(s.index, lit)
      s.mesh.instanceColor!.needsUpdate = true
    }
  }
  /** Separates the layers, 0 closed to 1 open. */
  /** Shows one layer alone, or all of them. The closed case hides what is inside it, so that is not drawn either. */
  show(alone = this.alone) {
    this.alone = alone
    for (const [id, o] of this.layers) o.visible = alone ? id === alone : this.apart > 0 || !INNER.has(id)
  }
  private alone: LayerId | null = null
  /** Puts the keys or the pads in the front edge. Both are in the file, and only one is drawn. */
  form(pads: boolean) {
    for (const o of this.fronts.keys) o.visible = !pads
    for (const o of this.fronts.pads) o.visible = pads
    this.moved = true
  }
  private fronts: { keys: Object3D[]; pads: Object3D[] } = { keys: [], pads: [] }
  private apart = 0
  explode(f: number) {
    for (const [id, o] of this.layers) {
      const h = this.home.get(id)!, d = lifted(id, f)
      o.position.set(h.x + d[0], h.y + d[1], h.z + d[2])
    }
    this.apart = f
    this.show()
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
    case 'slide': t.x = (v - 0.5) * 2 * SLIDE; break
    case 'press': t.z = -PRESS * v; break
    case 'key': t.z = -KEY_TRAVEL * v; break
    case 'wheel': q.setFromAxisAngle(X, -v * 0.5); break
  }
  return pose.compose(t, q, one)
}

const KIND = new Map(PARAMS.map((p) => [`ctl:${p.id}`, p.kind]))
export function kindOf(id: string): Item['kind'] {
  if (id.startsWith('key:')) return 'key'
  if (id.startsWith('wheel:')) return 'wheel'
  if (id.startsWith('step:') || id.startsWith('pad:')) return 'press'
  if (id === 'deck:tempo' || id === 'deck:swing') return 'turn'
  if (id.startsWith('deck:')) return 'press'
  switch (KIND.get(id)) {
    case 'knob': case 'knobL': case 'selector': return 'turn'
    case 'fader': return 'fader'
    // What the page switches on with a key is a slide here as well: one function, one form.
    case 'switch': case 'button': return 'slide'
    default: return 'none'
  }
}
/** Travel for a parameter; selector ticks are printed over the same sweep as knobs. */
export function poseOf(id: string, value: number): number {
  return toNorm(mustParam(id), value)
}
