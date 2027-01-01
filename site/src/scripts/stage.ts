import { AmbientLight, type Box3, Color, type Group, MathUtils, Mesh, NeutralToneMapping, type Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, ShadowMaterial, Texture, Vector3, WebGLRenderer } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'meshoptimizer/decoder'
import { SIGNALS } from '../../../src/spec/finish.ts'
import { BODY, inputById, moduleById, outputById, PARAMS } from '../../../src/spec/instrument.ts'
import { toNorm } from '../../../src/spec/values.ts'
import { BAY, DECK } from '../../../src/spec/plan.ts'
import { CableGeometry, cableMaterial, castLow } from '../../../src/three/cable.ts'
import { InstrumentModel } from '../../../src/three/model.ts'
import { LIGHT, contact, type Drawing, keyLight, shadeTo, studio } from '../../../src/three/room.ts'
import { Bed, POINTS, type Spot } from '../../../src/three/route.ts'
import { FINISH, SIGNAL } from '../../../src/three/skins.ts'
import { softGround, surface } from '../../../src/three/surface.ts'
import { draw, letters } from './glass.ts'
import { SCENES } from '../story.ts'
import { SLOW, hand } from './hand.ts'

const clamp = MathUtils.clamp, smooth = (v: number, a = 0, b = 1) => MathUtils.smoothstep(v, a, b)
type Box = readonly [x0: number, y0: number, x1: number, y1: number]
/** A place to look at: a rectangle on the panel or the deck in millimetres, or the whole instrument, and from where. */
interface Key {
  on: 'panel' | 'deck' | 'whole' | 'open'; box?: Box
  /** From the right, from above, from the front. */
  from: readonly [number, number, number]
  /** How much of the picture the place takes; over 1 it runs out of it. */
  fill: number
  /** Degrees the picture is turned. */
  roll?: number
  /** Moves the place in the picture, in parts of its width and height. */
  shift?: readonly [number, number]
}
const plates = (...ids: string[]): Box => {
  const m = ids.map((id) => moduleById.get(id)!)
  return [Math.min(...m.map((p) => p.x)), Math.min(...m.map((p) => p.y)), Math.max(...m.map((p) => p.x + p.w)), Math.max(...m.map((p) => p.y + p.h))]
}
/** How the camera stands for each of the `SCENES`. The stills are made from the same places. */
export const KEYS: Readonly<Record<string, Key>> = {
  hero: { on: 'whole', from: [-0.26, 0.86, 1], fill: 0.93 },
  'hero-tall': { on: 'whole', from: [-0.02, 1, 0.34], fill: 0.94, roll: 38 },
  hands: { on: 'whole', from: [-0.3, 0.42, 1], fill: 0.92 },
  source: { on: 'panel', box: plates('oscA', 'oscB'), from: [0.2, 1, 0.72], fill: 1 },
  tone: { on: 'panel', box: plates('filter', 'env1', 'env2'), from: [-0.3, 0.72, 0.9], fill: 1.1 },
  motion: { on: 'panel', box: plates('lfo1', 'lfo2', 'util', 'arp'), from: [0.4, 1.1, 0.6], fill: 1.02 },
  effects: { on: 'panel', box: [200, BODY.display.y - 6, BODY.panel.w, BODY.display.y + 56], from: [0.22, 1, 0.66], fill: 1.02 },
  wired: { on: 'panel', box: [0, BAY.y - 6, 300, BAY.y + BAY.h], from: [-0.42, 0.66, 0.9], fill: 1 },
  back: { on: 'whole', from: [0.42, 0.34, -1], fill: 0.92 },
  inside: { on: 'open', from: [-0.62, 0.5, 1], fill: 0.92 },
}
interface View { target: Vector3; dir: Vector3; dist: number; up: Vector3 }
interface Lead { from: Spot; to: Spot; lane: number; geo: CableGeometry; mesh: Mesh; plugs: Object3D[]; in: number; shown: number }
/** The leads that are plugged in at the first stop. */
const LEADS = [['control.mod', 'oscB.scan'], ['noise.out', 'oscB.fm'], ['noise.hold', 'grains.position']] as const
const up = new Vector3(0, 1, 0)

/** The instrument of the page. It draws when it is told to, and never by itself. */
export class Stage {
  readonly renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(26, 1, 0.05, 12)
  private key = keyLight(false)
  private ground = new ShadowMaterial({ opacity: 0.3 })
  private fall: ReturnType<typeof softGround> | null = null
  private model!: InstrumentModel
  private pivots = new Map<string, Object3D>()
  private at: View | null = null
  private id = ''
  private leads: Lead[] = []
  private path = new Float32Array(POINTS * 3)
  private bed = new Bed()
  private glassAt = ''
  private orbit: OrbitControls | null = null
  private room: HTMLElement | null = null
  private open = -1
  private soft: boolean
  private dense: number | undefined
  private readonly white = new Color(1, 1, 1)
  private readonly yellow = new Color(SIGNALS.onDark.yellow)

  /** `dense` is how many pixels of the picture stand for one of the page; without it the screen decides. */
  constructor({ context, soft }: Drawing, dense?: number) {
    this.dense = dense
    this.soft = soft
    const r = this.renderer = new WebGLRenderer({ canvas: context.canvas as HTMLCanvasElement, context })
    r.toneMapping = NeutralToneMapping
    r.shadowMap.enabled = true
    r.shadowMap.type = PCFShadowMap
    r.shadowMap.autoUpdate = false
    this.scene.environment = studio(r).texture
    this.scene.environmentIntensity = LIGHT.room
    this.scene.add(new AmbientLight(0xffffff, LIGHT.all), this.key, this.key.target)
    if (!soft) this.fall = softGround(this.ground)
    const floor = new Mesh(new PlaneGeometry(6, 6), this.ground)
    floor.rotation.x = -Math.PI / 2
    floor.receiveShadow = true
    this.scene.add(floor)
  }
  async load(url: string) {
    const [g] = await Promise.all([new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url), letters().catch(() => [])])
    this.begin(g.scene)
    // Shaders are made before the picture is shown, so that the first scroll does not wait for them.
    await this.renderer.compileAsync(this.scene, this.camera)
  }
  private begin(root: Group) {
    const m = this.model = new InstrumentModel(root)
    root.traverse((o) => { const n = (o.userData.name as string | undefined) ?? o.name; if (n.startsWith('pivot:')) this.pivots.set(n.slice(6), o) })
    m.wear(FINISH.signal)
    const sharp = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
    m.screen.anisotropy = sharp
    if (!this.soft) m.roughen(surface(sharp))
    root.traverse((o) => { if (o instanceof Mesh) for (const x of Object.values(o.material as object)) if (x instanceof Texture) x.anisotropy = sharp })
    this.scene.add(root, contact(m.bounds))
    for (const p of PARAMS) this.rest(`ctl:${p.id}`, toNorm(p, p.def))
    for (const [id, v] of [['deck:tempo', 0.42], ['deck:swing', 0], ['wheel:bend', 0], ['wheel:mod', -0.6]] as const) this.rest(id, v)
    for (const [from, to] of LEADS) {
      const a = outputById.get(from)!, b = inputById.get(to)!
      const geo = new CableGeometry(), mesh = new Mesh(geo, cableMaterial(SIGNAL[a.type]).material), plugs: Object3D[] = []
      castLow(mesh)
      for (let k = 0; k < 2; k++) for (const p of m.plug) { const o = new Mesh(p.geometry, p.material); o.castShadow = true; o.userData.end = k; plugs.push(o) }
      this.panel.add(mesh, ...plugs)
      this.leads.push({ from: a, to: b, lane: this.leads.length, geo, mesh, plugs, in: 0, shown: -1 })
    }
    this.shade(false)
  }
  private rest(id: string, v: number) { this.model.set(id, v) }
  private get panel() { return this.pivots.get('panel')! }
  private shade(open: boolean) {
    const b = shadeTo(this.key, open ? this.model.openBounds : this.model.bounds), { min, max } = this.model.bounds
    this.fall?.caseLow.value.set(min.x, min.z)
    this.fall?.caseHigh.value.set(max.x, max.z)
    this.fall?.shadowScale.value.set(1 / (b.max.x - b.min.x), 1 / (b.max.y - b.min.y))
    this.renderer.shadowMap.needsUpdate = true
  }

  /** Fits the picture to its room. */
  resize() {
    const w = this.room?.clientWidth ?? 0, h = this.room?.clientHeight ?? 0
    if (!w || !h || !this.model) return
    this.renderer.setPixelRatio(this.dense ?? (this.soft ? 0.6 : clamp(devicePixelRatio || 1, 1, w > 1400 ? 1.6 : 2)))
    this.renderer.setSize(w, h, false)
    // A room of another shape than the still shows the middle of the same view, as `object-fit: cover` does with the still.
    const still = this.orbit ? undefined : SCENES.find((s) => s.id === this.id), ratio = still ? still.ratio[0] / still.ratio[1] : w / h, tall = Math.max(h, w / ratio), wide = tall * ratio
    this.camera.aspect = ratio
    this.camera.setViewOffset(wide, tall, (wide - w) / 2, (tall - h) / 2, w, h)
    this.camera.updateProjectionMatrix()
    this.at = this.view(KEYS[this.id] ?? KEYS.hero)
  }
  /** Moves the instrument into another room of the page and looks at what belongs there. */
  enter(room: HTMLElement, id: string) {
    this.room = room
    this.id = id
    room.append(this.renderer.domElement)
    this.resize()
  }
  /** Where a place on the panel, in millimetres, stands in the picture: parts of its width and height. */
  place(x: number, y: number): [number, number] {
    this.panel.updateWorldMatrix(true, false)
    const p = this.panel.localToWorld(new Vector3(x / 1000, y / 1000, 0)).project(this.camera)
    return [(p.x + 1) / 2, (1 - p.y) / 2]
  }
  private corners(k: Key): Vector3[] {
    if (k.on === 'whole' || k.on === 'open') {
      const b: Box3 = k.on === 'open' ? this.model.openBounds : this.model.bounds
      return [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z))
    }
    const on = this.pivots.get(k.on)!, [x0, y0, x1, y1] = k.box!
    on.updateWorldMatrix(true, false)
    return [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => on.localToWorld(new Vector3(x / 1000, y / 1000, 0.006)))
  }
  /** As near as the corners allow. Perspective enlarges the near side, so the middle is found again from what is seen. */
  private view(k: Key): View {
    const points = this.corners(k), dir = new Vector3(...k.from).normalize(), lean = up.clone().applyAxisAngle(dir, MathUtils.degToRad(k.roll ?? 0)), half = Math.tan(MathUtils.degToRad(this.camera.fov / 2))
    const tx = half * k.fill * this.camera.aspect, ty = half * k.fill, side = new Vector3().crossVectors(lean, dir).normalize(), top = new Vector3().crossVectors(dir, side)
    const target = points.reduce((s, p) => s.add(p), new Vector3()).divideScalar(points.length), o = new Vector3()
    let dist = 1
    for (let i = 0; i < 6; i++) {
      dist = Math.max(...points.map((p) => { o.copy(p).sub(target); return o.dot(dir) + Math.max(Math.abs(o.dot(side)) / tx, Math.abs(o.dot(top)) / ty) }))
      const seen = points.map((p) => { o.copy(p).sub(target); const z = dist - o.dot(dir); return [o.dot(side) / z, o.dot(top) / z] }), xs = seen.map((s) => s[0]), ys = seen.map((s) => s[1])
      target.addScaledVector(side, ((Math.min(...xs) + Math.max(...xs)) / 2) * dist).addScaledVector(top, ((Math.min(...ys) + Math.max(...ys)) / 2) * dist)
    }
    if (k.shift) target.addScaledVector(side, -k.shift[0] * 2 * half * this.camera.aspect * dist).addScaledVector(top, k.shift[1] * 2 * half * dist)
    return { target, dir, dist, up: top }
  }

  /**
   * One picture. `f` is how far its room has come through the window: 0 as it appears below, 0.5 in the middle, where it looks like its
   * still, 1 as it leaves above. `t` is the time in seconds, for what moves by itself. Returns whether something would still change.
   */
  show(f: number, t: number, dt: number): boolean {
    const { model: m, camera: c, at } = this
    if (!m || !at) return false
    if (!this.orbit) {
      // The camera goes a few degrees round the place, so that depth is seen while the page moves.
      const dir = at.dir.clone().applyAxisAngle(up, (f - 0.5) * (this.id === 'hero-tall' ? 0 : 0.3))
      c.up.copy(at.up)
      c.position.copy(at.target).addScaledVector(dir, at.dist)
      c.lookAt(at.target)
    }
    const moving = this.play(f, t), busy = m.step(dt, false)
    if (m.moved) { this.renderer.shadowMap.needsUpdate = true; m.moved = false }
    this.renderer.render(this.scene, c)
    return moving || busy
  }
  private play(f: number, t: number): boolean {
    const m = this.model, set = (id: string, v: number) => m.set(id, clamp(v, 0, 1)), on = (id: string) => this.id === id
    // The leads go in one after the other as the patch bay comes up, and are in place everywhere else.
    const inserted = on('wired') ? f : 1
    this.bed.reset([])
    this.leads.forEach((l, k) => {
      l.in = smooth(inserted, 0.12 + k * 0.1, 0.27 + k * 0.1)
      if (l.in === l.shown) { if (l.in) this.bed.add(this.pathOf(l)); return }
      l.shown = l.in
      const lift = (1 - l.in) * 60
      l.mesh.visible = l.in > 0.001
      for (const p of l.plugs) { const end = p.userData.end ? l.to : l.from; p.visible = l.mesh.visible; p.position.set(end.x / 1000, end.y / 1000, lift / 1000) }
      const path = this.pathOf(l)
      for (let i = 2; i < path.length; i += 3) path[i] += lift
      l.geo.shape(path)
      this.bed.add(path)
      m.moved = true
    })
    set('ctl:oscA.wave', hand.wave / 3)
    set('ctl:filter.cutoff', hand.cutoff)
    set('ctl:lfo1.depth', hand.depth)
    for (const id of ['drive', 'phaser', 'chorus', 'delay', 'reverb']) {
      const lit = hand.effects.has(id) ? 1 : 0
      m.set(`ctl:${id}.on`, lit)
      m.led(`led:${id}.on`, this.yellow, lit)
    }
    for (let k = 0; k < DECK.keys.count; k++) m.set(`key:${DECK.keys.first + k}`, hand.keys.has(DECK.keys.first + k) ? 1 : 0)
    // The lamps of the slow oscillators breathe with them.
    const slow = on('motion')
    if (slow) for (const [id, r] of [['lfo1', SLOW], ['lfo2', SLOW * 0.6]] as const) m.led(`led:out:${id}.out`, this.white, 0.5 + 0.5 * Math.sin(t * r * 2 * Math.PI))
    const apart = on('inside') ? smooth(f, 0.08, 0.42) : 0
    if (apart !== this.open) { if (apart > 0 !== this.open > 0) this.shade(apart > 0); this.open = apart; m.explode(apart) }
    const hz = Math.round(20 * 900 ** hand.cutoff / 10) * 10, look = `${hz}|${hand.wave}`
    if (look !== this.glassAt) {
      this.glassAt = look
      draw(m.canvas.getContext('2d')!, { name: 'Paper lantern', label: 'Cutoff', value: hz >= 10000 ? (hz / 1000).toFixed(1) : hz >= 1000 ? (hz / 1000).toFixed(2) : String(hz), unit: hz >= 1000 ? 'kHz' : 'Hz', open: hand.cutoff, phase: 0, level: 0.62, shape: hand.wave })
      m.screen.needsUpdate = true
    }
    return slow
  }
  private pathOf(l: Lead): Float32Array { this.bed.route(l.from, l.to, 1, l.lane, this.path); return this.path }

  /** Gives the instrument into the hand, in a room of its own, until `free` is called. */
  hold(room: HTMLElement, changed: () => void) {
    this.room = room
    room.append(this.renderer.domElement)
    const o = this.orbit = new OrbitControls(this.camera, this.renderer.domElement)
    Object.assign(o, { enablePan: false, minDistance: 0.25, maxDistance: 5, minPolarAngle: 0.1, maxPolarAngle: 1.5, rotateSpeed: 0.6, zoomSpeed: 0.7 })
    this.camera.up.copy(up)
    o.addEventListener('change', changed)
    this.resize()
    this.reset()
  }
  free() {
    this.orbit?.dispose()
    this.orbit = null
  }
  /** All of it in the picture, also when it is taken apart. Turned about, it needs a little more room than from the front. */
  reset() {
    const v = this.view({ ...KEYS.hero, from: [-0.34, 0.52, 1], on: this.open > 0 ? 'open' : 'whole', fill: 0.84 })
    this.orbit?.target.copy(v.target)
    this.camera.position.copy(v.target).addScaledVector(v.dir, v.dist)
    this.orbit?.update()
  }
  /** Turns by hand from the keyboard: radians to the side and up, and how much nearer. */
  nudge(side: number, rise: number, nearer = 1) {
    const o = this.orbit
    if (!o) return
    const d = this.camera.position.clone().sub(o.target), r = clamp(d.length() * nearer, o.minDistance, o.maxDistance), y = Math.atan2(d.x, d.z) + side, e = clamp(Math.asin(d.y / d.length()) + rise, 0.08, 1.45)
    this.camera.position.set(Math.sin(y) * Math.cos(e), Math.sin(e), Math.cos(y) * Math.cos(e)).multiplyScalar(r).add(o.target)
    o.update()
  }
  dispose() {
    this.orbit?.dispose()
    this.model?.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
