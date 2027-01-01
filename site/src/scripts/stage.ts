import { AmbientLight, type Box3, Color, type Group, MathUtils, Mesh, NeutralToneMapping, type Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, ShadowMaterial, Texture, Vector3, WebGLRenderer } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'meshoptimizer/decoder'
import { SIGNALS } from '../../../src/spec/finish.ts'
import { BODY, inputById, moduleById, outputById, PARAMS } from '../../../src/spec/instrument.ts'
import { toNorm } from '../../../src/spec/values.ts'
import { BAY, DECK } from '../../../src/spec/plan.ts'
import { CableGeometry, cableMaterial } from '../../../src/three/cable.ts'
import { InstrumentModel } from '../../../src/three/model.ts'
import { LIGHT, contact, type Drawing, keyLight, shadeTo, studio } from '../../../src/three/room.ts'
import { Bed, POINTS, type Spot } from '../../../src/three/route.ts'
import { FINISH, SIGNAL } from '../../../src/three/skins.ts'
import { softGround, surface } from '../../../src/three/surface.ts'
import { draw, letters } from './glass.ts'

const clamp = MathUtils.clamp, smooth = (v: number, a = 0, b = 1) => MathUtils.smoothstep(v, a, b)
type Box = readonly [x0: number, y0: number, x1: number, y1: number]
/** A place to look at: a rectangle on the panel or the deck in millimetres, or the whole instrument, and from where. */
interface Key { on: 'panel' | 'deck' | 'whole' | 'open'; box?: Box; /** From the right, from above, from the front. */ from: readonly [number, number, number]; fill: number }
/** What a stop shows, in the order of `SCENES`. `f` is how far the stop has come, 0 to 1. */
const plates = (...ids: string[]): Box => {
  const m = ids.map((id) => moduleById.get(id)!)
  return [Math.min(...m.map((p) => p.x)), Math.min(...m.map((p) => p.y)), Math.max(...m.map((p) => p.x + p.w)), Math.max(...m.map((p) => p.y + p.h))]
}
/** How the camera stands at every stop, and before the first one. */
export const KEYS: Readonly<Record<string, Key>> = {
  start: { on: 'whole', from: [-0.34, 0.52, 1], fill: 0.96 },
  wired: { on: 'panel', box: [0, BAY.y - 6, 250, BAY.y + BAY.h], from: [-0.42, 0.66, 0.9], fill: 0.98 },
  source: { on: 'panel', box: plates('oscA', 'oscB'), from: [0.2, 1, 0.72], fill: 0.94 },
  tone: { on: 'panel', box: plates('filter', 'env1'), from: [-0.3, 0.72, 0.9], fill: 0.98 },
  motion: { on: 'panel', box: plates('lfo1', 'lfo2', 'util', 'arp'), from: [0.4, 1.1, 0.6], fill: 1.02 },
  effects: { on: 'panel', box: [60, BODY.display.y - 6, 420, BODY.display.y + 56], from: [0.22, 1, 0.66], fill: 1.04 },
  hands: { on: 'deck', box: [0, 0, 420, BODY.deck.d], from: [-0.24, 0.5, 1], fill: 1 },
  back: { on: 'whole', from: [0.42, 0.34, -1], fill: 0.98 },
  inside: { on: 'open', from: [-0.62, 0.5, 1], fill: 0.98 },
}
interface View { target: Vector3; dir: Vector3; dist: number }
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
  private views: View[] = []
  private ids: readonly string[]
  private leads: Lead[] = []
  private path = new Float32Array(POINTS * 3)
  private bed = new Bed()
  private home = new Map<string, number>()
  private glassAt = ''
  private orbit: OrbitControls | null = null
  private room: HTMLElement
  private open = -1
  private soft: boolean
  private readonly white = new Color(1, 1, 1)
  private readonly yellow = new Color(SIGNALS.onDark.yellow)

  constructor(el: HTMLElement, { context, soft }: Drawing, ids: readonly string[]) {
    this.room = el
    this.ids = ['start', ...ids]
    this.soft = soft
    const r = this.renderer = new WebGLRenderer({ canvas: context.canvas as HTMLCanvasElement, context })
    r.toneMapping = NeutralToneMapping
    r.shadowMap.enabled = true
    r.shadowMap.type = PCFShadowMap
    r.shadowMap.autoUpdate = false
    el.append(r.domElement)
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
      mesh.castShadow = mesh.receiveShadow = true
      for (let k = 0; k < 2; k++) for (const p of m.plug) { const o = new Mesh(p.geometry, p.material); o.castShadow = true; o.userData.end = k; plugs.push(o) }
      this.panel.add(mesh, ...plugs)
      this.leads.push({ from: a, to: b, lane: this.leads.length, geo, mesh, plugs, in: 0, shown: -1 })
    }
    this.shade(false)
    this.resize()
  }
  private rest(id: string, v: number) { this.home.set(id, v); this.model.set(id, v) }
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
    const w = this.room.clientWidth, h = this.room.clientHeight
    if (!w || !h || !this.model) return
    this.renderer.setPixelRatio(this.soft ? 0.6 : clamp(devicePixelRatio || 1, 1, w > 1400 ? 1.6 : 2))
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.views = this.ids.map((id) => this.view(KEYS[id] ?? KEYS.start))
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
    const points = this.corners(k), dir = new Vector3(...k.from).normalize(), half = Math.tan(MathUtils.degToRad(this.camera.fov / 2))
    const tx = half * k.fill * this.camera.aspect, ty = half * k.fill, side = new Vector3().crossVectors(up, dir).normalize(), top = new Vector3().crossVectors(dir, side)
    const target = points.reduce((s, p) => s.add(p), new Vector3()).divideScalar(points.length), o = new Vector3()
    let dist = 1
    for (let i = 0; i < 6; i++) {
      dist = Math.max(...points.map((p) => { o.copy(p).sub(target); return o.dot(dir) + Math.max(Math.abs(o.dot(side)) / tx, Math.abs(o.dot(top)) / ty) }))
      const seen = points.map((p) => { o.copy(p).sub(target); const z = dist - o.dot(dir); return [o.dot(side) / z, o.dot(top) / z] }), xs = seen.map((s) => s[0]), ys = seen.map((s) => s[1])
      target.addScaledVector(side, ((Math.min(...xs) + Math.max(...xs)) / 2) * dist).addScaledVector(top, ((Math.min(...ys) + Math.max(...ys)) / 2) * dist)
    }
    return { target, dir, dist }
  }

  /**
   * The picture at `at`: 0 before the first stop, 1 at the first, 2 at the second and so on. `t` is the time in seconds, for what moves by
   * itself. Returns whether something would still change without scrolling.
   */
  show(at: number, t: number, dt: number): boolean {
    const { model: m, camera: c } = this
    if (!m) return false
    const i = clamp(Math.floor(at), 0, this.views.length - 2), f = smooth(at - i), a = this.views[i], b = this.views[i + 1]
    if (!this.orbit) {
      const dir = a.dir.clone().lerp(b.dir, f)
      // From the front to the back the camera goes round the instrument and not through it.
      if (a.dir.dot(b.dir) < 0) { const turn = a.dir.angleTo(b.dir), axis = new Vector3().crossVectors(a.dir, b.dir).normalize(); if (Math.abs(axis.y) < 0.9) axis.copy(up); const ya = Math.atan2(a.dir.x, a.dir.z), yb = Math.atan2(b.dir.x, b.dir.z), y = ya + (((yb - ya + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * f, e = MathUtils.lerp(Math.asin(a.dir.y), Math.asin(b.dir.y), f) + Math.sin(f * Math.PI) * 0.12 * turn; dir.set(Math.sin(y) * Math.cos(e), Math.sin(e), Math.cos(y) * Math.cos(e)) }
      dir.normalize()
      const far = Math.exp(MathUtils.lerp(Math.log(a.dist), Math.log(b.dist), f)) * (1 + Math.sin(f * Math.PI) * 0.12), goal = a.target.clone().lerp(b.target, f)
      c.position.copy(goal).addScaledVector(dir, far)
      c.lookAt(goal)
    }
    const moving = this.play(at, t), busy = m.step(dt, false)
    if (m.moved) { this.renderer.shadowMap.needsUpdate = true; m.moved = false }
    this.renderer.render(this.scene, c)
    return moving || busy
  }
  /** How much a stop counts at `at`, 0 to 1. */
  private near(id: string, at: number) { return clamp(1.3 - Math.abs(at - this.ids.indexOf(id)) * 1.6, 0, 1) }

  private play(at: number, t: number): boolean {
    const m = this.model, stop = (id: string) => this.ids.indexOf(id), set = (id: string, add: number) => m.set(id, clamp((this.home.get(id) ?? 0) + add, 0, 1))
    // The leads go in one after the other, and stay.
    this.bed.reset([])
    this.leads.forEach((l, k) => {
      l.in = smooth(at, 0.45 + k * 0.16, 0.75 + k * 0.16)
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
    // Sources come in one fader after the other.
    const s = at - stop('source')
    ;['a', 'b', 'sub', 'noise', 'sampler', 'grains'].forEach((k, i) => { set(`ctl:mixer.${k}`, -0.7 * (1 - smooth(s, -0.6 + i * 0.1, -0.2 + i * 0.1))) })
    set('ctl:oscA.width', 0.34 * smooth(s, -0.5, 0.4))
    set('ctl:oscB.position', 0.5 * smooth(s, -0.4, 0.5))
    // The yellow knob opens as the page moves, and the wave on the glass with it.
    const cut = 0.16 + 0.62 * smooth(at - stop('tone'), -0.75, 0.45)
    m.set('ctl:filter.cutoff', cut)
    // Slow oscillators move by themselves while their stop is near.
    const sway = this.near('motion', at), ring = this.near('effects', at), play = this.near('hands', at)
    set('ctl:filter.res', 0.2 * sway * Math.sin(t * 1.3))
    for (const [id, r] of [['lfo1', 1.9], ['lfo2', 1.1]] as const) m.led(`led:out:${id}.out`, this.white, sway * (0.5 + 0.5 * Math.sin(t * r)))
    ;['drive', 'phaser', 'chorus', 'delay', 'reverb'].forEach((id, k) => {
      const on = smooth(at - stop('effects'), -0.7 + k * 0.12, -0.6 + k * 0.12)
      m.set(`ctl:${id}.on`, on > 0.5 ? 1 : 0)
      m.led(`led:${id}.on`, this.yellow, on > 0.5 ? 1 : 0)
    })
    // An arpeggio on the keys, and the steps that would play it.
    const step = Math.floor(t * 6) % 16, chord = [0, 3, 7, 10, 12, 10, 7, 3]
    for (let k = 0; k < DECK.keys.count; k++) m.set(`key:${DECK.keys.first + k}`, play > 0.45 && k === 9 + chord[step % 8] ? 1 : 0)
    for (let k = 0; k < 16; k++) m.led(`led:step:${k}`, k === step && play > 0.45 ? this.white : this.yellow, play > 0.45 && (k === step || k % 2 === 0) ? 1 : 0)
    const apart = smooth(at - stop('inside'), -0.55, -0.05)
    if (apart !== this.open) { if (apart > 0 !== this.open > 0) this.shade(apart > 0); this.open = apart; m.explode(apart) }
    const hz = Math.round(20 * 900 ** cut / 10) * 10, wide = hz >= 10000, phase = ring ? t * 0.35 : 0
    const look = `${hz}|${phase.toFixed(2)}|${ring.toFixed(1)}`
    if (look !== this.glassAt) {
      this.glassAt = look
      draw(m.canvas.getContext('2d')!, { name: 'Harbour fog', label: 'Cutoff', value: wide ? (hz / 1000).toFixed(1) : hz >= 1000 ? (hz / 1000).toFixed(2) : String(hz), unit: hz >= 1000 ? 'kHz' : 'Hz', open: cut, phase, level: 0.62 + ring * 0.14 * Math.sin(t * 5) * Math.sin(t * 2.3) })
      m.screen.needsUpdate = true
    }
    return sway > 0 || ring > 0 || play > 0.45
  }
  private pathOf(l: Lead): Float32Array { this.bed.route(l.from, l.to, 1, l.lane, this.path); return this.path }

  /** Gives the instrument into the hand: the canvas moves into `room` until `give` is called again with its old one. */
  hand(room: HTMLElement, free: boolean, changed: () => void) {
    this.room = room
    room.append(this.renderer.domElement)
    this.orbit?.dispose()
    this.orbit = null
    if (free) {
      const o = this.orbit = new OrbitControls(this.camera, this.renderer.domElement)
      Object.assign(o, { enablePan: false, minDistance: 0.25, maxDistance: 5, minPolarAngle: 0.1, maxPolarAngle: 1.5, rotateSpeed: 0.6, zoomSpeed: 0.7 })
      o.addEventListener('change', changed)
      this.resize()
      this.reset()
    } else this.resize()
  }
  /** All of it in the picture, also when it is taken apart. Turned about, it needs a little more room than from the front. */
  reset() {
    const v = this.view({ ...KEYS.start, on: this.open > 0 ? 'open' : 'whole', fill: 0.84 })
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
