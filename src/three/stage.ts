import {
  AmbientLight, Box3, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, LineBasicMaterial, LineSegments, type Material,
  MathUtils, Matrix4, Mesh, MeshBasicMaterial, CustomToneMapping, type Object3D, PCFShadowMap, PMREMGenerator, PerspectiveCamera, PlaneGeometry, RingGeometry, Scene, ShadowMaterial, Spherical, Texture, Vector3, WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'meshoptimizer/decoder'
import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { type Cable, checkConnection } from '../patch/rules.ts'
import { BODY, DECK, INPUTS, OUTPUTS, PARAMS, inputById, moduleById, mustParam, outputById } from '../spec/instrument.ts'
import { clamp, formatValue, fromNorm, isStepped, toNorm } from '../spec/values.ts'
import { cellOf } from '../music/phrase.ts'
import * as engine from '../state/engine.ts'
import { LETTERS } from '../dsp/score.ts'
import { edit, endGesture, notify, setFocus, setParam, setState, state, toggleStep, touchJack, plug, useStore } from '../state/store.ts'
import { drawDisplay, touched } from '../ui/display.ts'
import { showReading } from '../ui/Adjust.tsx'
import { Turn, kind } from '../ui/gesture.ts'
import { setUi, useUi } from '../ui/ui.ts'
import { CABLE_COLORS } from '../patch/colors.ts'
import { CableGeometry, cableMaterial } from './cable.ts'
import { moved } from './orbit.ts'
import { Bed, type Lie, POINTS, type Spot } from './route.ts'
import { FINISH } from './skins.ts'
import { installTone } from './tone.ts'
import { type Footing, softGround, surface } from './surface.ts'
import { InstrumentModel, type LayerId, METER_DB, poseOf } from './model.ts'
import { type Hit, onSurface, pick, pickKey } from './pick.ts'

const LED = { audio: new Color('#ff9a4a'), cv: new Color('#a8e08f'), pitch: new Color('#ffe2a8'), gate: new Color('#ffe2a8'), on: new Color('#ff8a3c'), rec: new Color('#ff3b22'), white: new Color('#fff3dc'), sage: new Color('#a8e08f') }
const MODULE_URL = new URL('models/synth01.glb', document.baseURI).href

/** Times that follow the tempo when their module is told to. */
const isTimed = (id: string) => /^(delay\.time|lfo[12]\.rate)$/.test(id)
/** Roughly what a finger covers. */
/** Places to look at, as the way back names them. */
const NEAR: Record<string, string> = { panel: 'Panel', keys: 'Keys', above: 'From above', front: 'Front', side: 'Side', back: 'Back' }
const spot = (e: PointerEvent) => new DOMRect(e.clientX - 24, e.clientY - 24, 48, 48)
interface View { target: Vector3; dir: Vector3; dist: number }
interface Lead { id: string; geo: CableGeometry; mesh: Mesh; mat: ReturnType<typeof cableMaterial>; plugs: Group; from: string; to: string; sag: number; vel: number; color: number; lane: number; amount: number; shown?: Float32Array }
interface Drag { hit: Hit; x: number; y: number; norm: number; moved: boolean; part: number; turn?: Turn; note?: number; source: string; down?: { id: string; at: number } }

/** What draws WebGL here. The processor needs a much lighter picture than a graphics card. */
function graphics(): 'none' | 'software' | 'hardware' {
  const g = document.createElement('canvas').getContext('webgl2')
  if (!g) return 'none'
  let name = String(g.getParameter(g.RENDERER))
  // Chrome and Safari hide the real name behind an extension; Firefox deprecates it and answers directly.
  if (/^webkit webgl$/i.test(name)) name = String(g.getParameter(g.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? g.RENDERER))
  g.getExtension('WEBGL_lose_context')?.loseContext()
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name) ? 'software' : 'hardware'
}

export interface Drawing { context: WebGL2RenderingContext; soft: boolean }
/** A place to draw. Browsers, Firefox above all, now and then refuse one for a moment, so 3D is not given up at the first refusal. */
export async function openDrawing(): Promise<Drawing> {
  let none = 0
  for (let i = 0; i < 5 && none < 2; i++) {
    if (i) await new Promise((r) => setTimeout(r, 250))
    const kind = graphics(), soft = kind === 'software'
    if (kind === 'none') { none++; continue }
    const context = document.createElement('canvas').getContext('webgl2', { alpha: true, depth: true, stencil: false, antialias: !soft, premultipliedAlpha: true, powerPreference: 'high-performance' })
    if (context) return { context, soft }
  }
  throw new Error(none > 1 ? 'This browser has no WebGL 2, or it is switched off.' : 'The browser could not start WebGL just now.')
}

const corners8 = (b: Box3) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z))

/** Soft boxes and dark flags around the instrument, turned into one small environment map. */
function studio(renderer: WebGLRenderer) {
  const s = new Scene()
  const panel = (w: number, h: number, x: number, y: number, z: number, i: number, tint = 0xffffff) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(tint).multiplyScalar(i), side: DoubleSide }))
    m.position.set(x, y, z)
    m.lookAt(0, 0, 0)
    s.add(m)
  }
  s.background = new Color(0.46, 0.47, 0.46)
  panel(9, 4, -2, 7, -3, 5.2, 0xfffdfb)
  panel(3, 7, -8, 3, 2, 3.4, 0xffffff)
  panel(2, 6, 8, 3, 0, 2.2, 0xeaf2ff)
  panel(10, 1.2, 0, 2.4, -9, 3, 0xffffff)
  // Narrow and bright, with a dark flag beside each: metal shows what it reflects, and an even room makes it grey.
  panel(0.7, 7, -4.6, 5.4, 4.6, 11, 0xffffff)
  panel(1.6, 7, -3.2, 5.6, 5.2, 0.05)
  panel(0.5, 6, 5.6, 5.4, -3.4, 9, 0xf4f8ff)
  panel(1.5, 6, 4.6, 6, -4.4, 0.05)
  panel(14, 6, 0, 1.5, 11, 1.2)
  panel(16, 16, 0, -5, 0, 0.5, 0xc4c9c0)
  const gen = new PMREMGenerator(renderer)
  const t = gen.fromScene(s, 0.035)
  gen.dispose()
  s.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (o.material as Material).dispose() } })
  return t
}

/** The dark line where the case meets the table, which a shadow map is too coarse to show. */
function contact(b: Box3): Mesh {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, n = 256, edge = 40
  c.width = c.height = n
  // Only the shadow of the rectangle lands on the picture: a blur every browser can do.
  g.shadowColor = '#000'
  g.shadowBlur = edge * 0.8
  g.shadowOffsetX = n * 2
  g.fillRect(edge - n * 2, edge, n - 2 * edge, n - 2 * edge)
  const k = n / (n - 2 * edge), size = b.getSize(new Vector3()), at = b.getCenter(new Vector3())
  const m = new Mesh(new PlaneGeometry(size.x * k, size.z * k), new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, opacity: 0.42, depthWrite: false }))
  m.rotation.x = -Math.PI / 2
  m.position.set(at.x, 0.0004, at.z)
  return m
}

/** What the camera shows. `studio` means out of sight: nothing is drawn. */
export type Pose = 'instrument' | 'patch' | 'inside' | 'studio'

/** How hard a key is struck, by the two settings under Playing. */
const strength = (force: number) => { const base = state().touchVelocity; return useUi.getState().dynamic ? clamp((force * base) / 0.8, 0.05, 1) : base }

export class Stage {
  readonly renderer: WebGLRenderer
  readonly scene = new Scene()
  readonly camera = new PerspectiveCamera(26, 1, 0.05, 12)
  readonly controls: OrbitControls
  model: InstrumentModel | null = null
  /** The shadow right under the case. */
  private footing: Mesh | null = null
  private fall: Footing | null = null
  private alone: LayerId | null = null
  /** Rolling averages for the performance read-out. */
  stats = { fps: 0, ms: 0, calls: 0, triangles: 0, ratio: 1, frames: 0 }
  private el: HTMLElement
  private raf = 0
  private last = 0
  private want = true
  private offs: (() => void)[] = []
  private leads = new Map<string, Lead>()
  private ghost: { geo: CableGeometry; mesh: Mesh; mat: ReturnType<typeof cableMaterial> } | null = null
  private rings: InstancedMesh | null = null
  private frame: LineSegments | null = null
  private drags = new Map<number, Drag>()
  private hoverHit: Hit | null = null
  private goal: View | null = null
  private open = 0
  private openGoal = 0
  private mode: Pose = 'instrument'
  private env: ReturnType<typeof studio>
  private key: DirectionalLight
  private reduced = matchMedia('(prefers-reduced-motion: reduce)')
  private flow = 0
  private slow = 0
  private fast = 0
  private maxRatio = 1
  /** Pixels per CSS pixel for the next frame. Changing it clears the canvas, so it takes effect right before a frame is drawn. */
  private ratio = 1
  /** How late frames were before the first cut in sharpness, 0 while there was none. */
  private late = 0
  private pace = 16
  private rest = 0
  private lastTap = { id: '', at: 0 }
  private screenAt = 0
  private dead = false
  private ready: () => void
  private userMoved = false
  /** Where the camera stood when a hand took it. */
  private handed: Vector3 | null = null
  /** A place chosen while the case was still opening or closing. Its parts were moving then, so it is aimed at again once they rest. */
  private spot = ''
  private soft: boolean
  /** Average time one frame really takes, from back-to-back frames. */
  private cost = 16
  private drawing = false
  private chained = false
  private timer = 0

  constructor(el: HTMLElement, { context, soft }: Drawing, on: { ready: () => void; failed: (why: string) => void; progress: (f: number) => void }) {
    this.el = el
    this.ready = on.ready
    this.soft = soft
    const r = new WebGLRenderer({ canvas: context.canvas as HTMLCanvasElement, context })
    this.renderer = r
    installTone()
    r.toneMapping = CustomToneMapping
    r.toneMappingExposure = 0.9
    r.shadowMap.enabled = true
    r.shadowMap.type = PCFShadowMap
    r.shadowMap.autoUpdate = false
    r.domElement.setAttribute('aria-hidden', 'true')
    el.append(r.domElement)
    this.env = studio(r)
    this.scene.environment = this.env.texture
    this.scene.environmentIntensity = 0.85
    this.scene.add(new AmbientLight(0xffffff, 0.28))
    const key = new DirectionalLight(new Color(1, 0.965, 0.91), 1.45)
    key.position.set(-0.75, 1.5, 0.35)
    key.castShadow = true
    key.shadow.mapSize.setScalar(this.soft ? 1024 : 2048)
    key.shadow.radius = 2.5
    key.shadow.bias = -0.0002
    key.shadow.normalBias = 0.0004
    this.key = key
    this.scene.add(key, key.target)
    const table = new ShadowMaterial({ opacity: 0.3 }), ground = new Mesh(new PlaneGeometry(6, 6), table)
    if (!this.soft) this.fall = softGround(table)
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    this.scene.add(ground)

    const c = new OrbitControls(this.camera, r.domElement)
    this.controls = c
    c.enableDamping = !this.reduced.matches
    c.dampingFactor = 0.09
    c.minDistance = 0.22
    c.maxDistance = 3.6
    c.minPolarAngle = 0.12
    c.zoomSpeed = 0.7
    c.rotateSpeed = 0.55
    // The frame being drawn finds out by itself whether another is needed.
    c.addEventListener('change', () => {
      if (!this.drawing) this.invalidate()
      // A press alone starts nothing: only a camera that a hand has really moved offers the way back.
      if (this.handed && this.handed.distanceTo(this.camera.position) > 0.004) { this.handed = null; if (!useUi.getState().near) setUi({ near: 'Your own view' }) }
    })
    c.addEventListener('start', () => { this.goal = null; this.spot = ''; this.userMoved = true; this.handed = this.camera.position.clone() })

    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    loader.load(MODULE_URL, (g) => { if (!this.dead) this.begin(g.scene) }, (e) => on.progress(e.total ? e.loaded / e.total : 0), (e) => on.failed(e instanceof Error ? e.message : 'The 3D model could not be loaded.'))

    const ro = new ResizeObserver(() => this.resize())
    ro.observe(el)
    const d = r.domElement
    const lost = (e: Event) => { e.preventDefault(); on.failed('The graphics context was lost.') }
    d.addEventListener('webglcontextlost', lost)
    this.listen(d)
    const vis = () => { if (document.visibilityState === 'visible') this.invalidate() }
    document.addEventListener('visibilitychange', vis)
    this.offs.push(() => ro.disconnect(), () => d.removeEventListener('webglcontextlost', lost), () => document.removeEventListener('visibilitychange', vis))
    this.resize()
  }

  private begin(root: Group) {
    const m = new InstrumentModel(root)
    this.model = m
    m.wear(FINISH[useUi.getState().skin])
    this.scene.add(root)
    this.shade()
    this.scene.add(this.footing = contact(m.bounds))
    const sharp = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
    m.screen.anisotropy = sharp
    // Drawn by the processor, the extra look-ups would cost more than they show.
    if (!this.soft) m.roughen(surface(sharp))
    root.traverse((o) => { if (o instanceof Mesh) for (const x of Object.values(o.material as object)) if (x instanceof Texture) x.anisotropy = sharp })
    const panel = this.panel
    // Module outline, sage while browsing.
    const lineMat = new LineBasicMaterial({ color: '#d9632b', transparent: true, opacity: 0.95, toneMapped: false })
    this.frame = new LineSegments(new BufferGeometry(), lineMat)
    panel.add(this.frame)
    this.rings = new InstancedMesh(new RingGeometry(0.0058, 0.0069, 40), new MeshBasicMaterial({ color: '#6fae62', toneMapped: false, transparent: true, opacity: 0.95, depthWrite: false }), INPUTS.length)
    this.rings.frustumCulled = false
    this.rings.count = 0
    panel.add(this.rings)
    const s = state()
    this.params()
    this.cables(s.project.parts[s.focus].cables, true)
    this.outline(s.module)
    const turn = () => { m.set('wheel:bend', engine.wheels.bend); m.set('wheel:mod', engine.wheels.mod * 2 - 1); this.invalidate() }
    const sub = useStore.subscribe
    this.offs.push(
      sub((x) => x.project.parts[x.focus].params, () => this.params()),
      sub((x) => x.project.parts[x.focus].cables, (c) => this.cables(c, false)),
      sub((x) => [x.project.tempo, x.project.swing] as const, () => this.params(), { equalityFn: (a, b) => a[0] === b[0] && a[1] === b[1] }),
      sub((x) => x.module, (id) => { this.outline(id); this.paint(true); if (this.narrow && this.mode !== 'inside') this.focusModule(id) }),
      sub((x) => x.pending, () => this.targets()),
      sub((x) => x.cable, () => this.lights()),
      sub((x) => [x.project, x.focus, x.page, x.playing, x.recording] as const, () => { this.lights(); this.invalidate() }, { equalityFn: (a, b) => a.every((v, i) => v === b[i]) }),
      sub((x) => x.probe, () => this.paint(true)),
      useUi.subscribe((u) => u.skin, (skin) => { m.wear(FINISH[skin]); this.invalidate() }),
      engine.onWheels(turn),
      sub((x) => x.focus, turn),
      engine.onKeys((n) => { for (let k = 48; k <= 84; k++) m.set(`key:${k}`, n.has(k) ? 1 : 0); this.invalidate() }),
      host.onTele(() => this.tele()),
    )
    turn()
    m.step(1, true)
    this.setMode(this.mode, true)
    document.fonts.load('500 34px Ronzino').then(() => this.paint(true), () => {})
    this.lights()
    this.paint(true)
    this.renderer.shadowMap.needsUpdate = true
    this.invalidate()
    this.ready()
  }
  private get panel(): Object3D {
    return this.pivot('panel')
  }
  private pivots = new Map<string, Object3D>()
  private pivot(n: string): Object3D {
    let p = this.pivots.get(n)
    if (!p) {
      this.model!.root.traverse((o) => { if (((o.userData.name as string) ?? o.name) === `pivot:${n}`) p = o })
      this.pivots.set(n, p!)
    }
    return p!
  }

  // ---- views ------------------------------------------------------------------

  private get narrow() {
    return this.el.clientWidth < 620
  }
  private view(mode: Pose): View {
    const tall = this.camera.aspect < 1
    const v = (x: number, y: number, z: number) => new Vector3(x, y, z).normalize()
    if (mode === 'patch') return this.panelView()
    if (mode === 'inside') return this.frameOn(corners8(this.model!.openBounds), v(-0.62, 0.5, 1), 0.98)
    return this.frameOn(corners8(this.model!.bounds), v(tall ? 0 : -0.2, tall ? 1.35 : 0.95, 1), 0.93)
  }
  /** The whole module panel, seen square on. */
  private panelView(): View {
    const { w, h, rakeDeg } = BODY.panel, a = (rakeDeg * Math.PI) / 180, m = this.panel.matrixWorld
    const corners = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => new Vector3(x / 1000, y / 1000, 0.012).applyMatrix4(m))
    return this.frameOn(corners, new Vector3(0, Math.cos(a), Math.sin(a) + 0.02).normalize(), 0.95)
  }
  /** Goes to a place worth seeing: `whole`, `panel`, `keys`, `above`, `front`, `side`, `back`, a module, or `layer:` and its name. */
  lookAt(spot: string) {
    if (!this.model) return
    this.aim(spot)
    this.spot = this.open === this.openGoal ? '' : spot
  }
  private aim(spot: string) {
    if (!this.model) return
    // With one layer shown, places on the hidden ones lead to that layer.
    const on = spot === 'panel' || moduleById.has(spot) ? 'panel' : spot === 'keys' ? 'keys' : null
    if (this.alone && (on ? on !== this.alone : spot === 'whole')) spot = `layer:${this.alone}`
    if (spot === 'whole') { this.userMoved = false; setUi({ near: '' }); return this.travel(this.view(this.open > 0.5 ? 'inside' : 'instrument'), false) }
    if (moduleById.has(spot)) return this.focusModule(spot)
    this.userMoved = true
    if (!this.alone) setUi({ near: NEAR[spot] ?? '' })
    const layer = this.model.layers.get(spot.slice(6) as LayerId), box = this.alone ? new Box3().setFromObject(this.model.layers.get(this.alone)!) : this.open > 0.5 ? this.model.openBounds : this.model.bounds
    if (spot.startsWith('layer:') && layer) return this.travel(this.frameOn(corners8(new Box3().setFromObject(layer)), new Vector3(-0.62, 0.7, 1).normalize(), 0.8), false)
    if (spot === 'panel') return this.travel(this.panelView(), false)
    // Not quite from straight above or from straight ahead: the camera would have no way up, or would look through the table.
    const from = { back: [0.42, 0.5, -1], above: [0, 1, 0.13], front: [0, 0.34, 1], side: [-1, 0.16, 0.04] }[spot]
    if (from) return this.travel(this.frameOn(corners8(box), new Vector3(...from).normalize(), 0.9), false)
    if (spot !== 'keys') return
    const { x, y, count, whitePitch, whiteL } = DECK.keys, right = x + Math.ceil((count * 7) / 12) * whitePitch
    const at = [[0, 0], [right, 0], [0, y + whiteL], [right, y + whiteL]].map(([px, py]) => new Vector3(px / 1000, py / 1000, 0.01).applyMatrix4(this.pivot('deck').matrixWorld))
    this.travel(this.frameOn(at, new Vector3(0, 1.3, 1).normalize(), 0.94), false)
  }
  /** Aims and backs away until every point sits inside `fill` of the picture, or of what is free of it between `top` and `bottom`. */
  private frameOn(points: Vector3[], dir: Vector3, fill: number, [top, bottom] = [0, 0]): View {
    const half = Math.tan(MathUtils.degToRad(this.camera.fov / 2)), tx = half * fill * this.camera.aspect, ty = half * fill * (1 - top - bottom)
    const right = new Vector3().crossVectors(new Vector3(0, 1, 0), dir).normalize(), up = new Vector3().crossVectors(dir, right)
    const target = points.reduce((s, p) => s.add(p), new Vector3()).divideScalar(points.length), o = new Vector3()
    let dist = 1
    for (let k = 0; k < 6; k++) {
      dist = 0
      for (const p of points) {
        o.copy(p).sub(target)
        dist = Math.max(dist, o.dot(dir) + Math.abs(o.dot(right)) / tx, o.dot(dir) + Math.abs(o.dot(up)) / ty)
      }
      // Perspective makes the near side larger, so re-centre on what is actually seen.
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity
      for (const p of points) {
        o.copy(p).sub(target)
        const z = dist - o.dot(dir), x = o.dot(right) / z, y = o.dot(up) / z
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
      }
      target.addScaledVector(right, ((x0 + x1) / 2) * dist).addScaledVector(up, ((y0 + y1) / 2) * dist)
    }
    return { target: target.addScaledVector(up, (top - bottom) * half * dist), dir, dist }
  }
  setMode(mode: Pose, instant = false) {
    this.mode = mode
    setUi({ near: '' })
    this.handed = null
    if (!this.model) return
    this.userMoved = false
    this.openGoal = mode === 'inside' ? 1 : 0
    if (mode !== 'inside') this.only(null)
    if (mode === 'studio') return
    this.shade()
    this.scrolls()
    this.travel(this.view(mode), instant)
  }
  /** How far the instrument is taken apart, 0 closed to 1 open. */
  setOpen(f: number) {
    this.openGoal = f
    // A layer shown alone moves with the case, so the camera goes after it.
    if (this.alone) this.spot = `layer:${this.alone}`
    this.shade()
    this.invalidate()
  }
  /** Shows one layer alone and goes to it, or shows everything again. */
  only(id: LayerId | null) {
    for (const [k, o] of this.model?.layers ?? []) o.visible = !id || k === id
    if (this.footing) this.footing.visible = !id || id === 'chassis'
    const other = id !== this.alone
    this.alone = id
    if (other && this.mode === 'inside') { if (id) this.lookAt(`layer:${id}`); else this.resetView() }
    this.renderer.shadowMap.needsUpdate = true
    this.invalidate()
  }
  resetView() {
    if (!this.model) return
    this.handed = null
    setUi({ near: '' })
    if (this.alone) return this.aim('whole')
    this.userMoved = false
    this.travel(this.view(this.mode), false)
  }
  focusModule(id: string) {
    const m = moduleById.get(id)
    if (!m || !this.model) return
    const at = (x: number, y: number) => new Vector3(x / 1000, y / 1000, 0.01).applyMatrix4(this.panel.matrixWorld)
    const a = (BODY.panel.rakeDeg * Math.PI) / 180
    this.userMoved = true
    setUi({ near: m.name })
    this.travel(this.frameOn([at(m.x, m.y), at(m.x + m.w, m.y), at(m.x, m.y + m.h), at(m.x + m.w, m.y + m.h)], new Vector3(0, Math.cos(a), Math.sin(a) + 0.12).normalize(), 0.92, this.covered()), false)
  }
  /** How much of the picture the buttons over it take away, at the top and at the bottom, as shares of its height. */
  private covered(): [number, number] {
    const h = this.el.clientHeight, row = this.el.parentElement?.querySelector('.cam')?.getBoundingClientRect()
    if (!row || !h) return [0, 0]
    // The way back stands at the top as soon as the camera goes near. It is one button high, however many rows the others need.
    const button = 52 / h, below = Math.max(0, this.el.getBoundingClientRect().bottom - row.top + 6) / h, most = Math.min(1, 0.45 / (button + below))
    return [button * most, below * most]
  }
  /** Keyboard and button orbiting, for people who do not drag. */
  nudge(yaw: number, pitch: number, zoom: number) {
    const o = this.camera.position.clone().sub(this.controls.target)
    const d = clamp(o.length() * zoom, this.controls.minDistance, this.controls.maxDistance)
    const theta = Math.atan2(o.x, o.z) + yaw
    const phi = clamp(Math.acos(clamp(o.y / o.length(), -1, 1)) + pitch, this.controls.minPolarAngle, this.controls.maxPolarAngle)
    this.userMoved = true
    if (!useUi.getState().near) setUi({ near: 'Your own view' })
    this.travel({ target: this.controls.target.clone(), dir: new Vector3(Math.sin(phi) * Math.sin(theta), Math.cos(phi), Math.sin(phi) * Math.cos(theta)), dist: d }, false)
  }
  /** Goes round to the connectors, or back to the front. */
  turnAround() {
    if (!this.model) return
    if (this.camera.position.z < this.controls.target.z) this.resetView()
    else this.lookAt('back')
  }
  /** Keeps the camera above the table. */
  private floor() {
    const { target } = this.controls, d = this.camera.position.distanceTo(target)
    this.controls.maxPolarAngle = Math.min(1.62, Math.acos(clamp((0.03 - target.y) / Math.max(d, 0.001), -1, 1)))
  }
  /** Fits the shadow map to the instrument, closed or taken apart, so none of it goes unshaded. */
  private shade() {
    const m = this.model, c = this.key.shadow.camera
    if (!m) return
    c.position.copy(this.key.position)
    c.lookAt(0, 0, 0)
    c.updateMatrixWorld()
    const b = new Box3(), inv = c.matrixWorld.clone().invert()
    for (const p of corners8(this.openGoal || this.open ? m.openBounds : m.bounds)) b.expandByPoint(p.applyMatrix4(inv))
    // Room for the soft edge of the shadow on the table.
    b.expandByScalar(0.04)
    Object.assign(c, { left: b.min.x, right: b.max.x, bottom: b.min.y, top: b.max.y, near: Math.max(0.05, -b.max.z), far: -b.min.z + 0.6 })
    c.updateProjectionMatrix()
    this.fall?.caseLow.value.set(m.bounds.min.x, m.bounds.min.z)
    this.fall?.caseHigh.value.set(m.bounds.max.x, m.bounds.max.z)
    this.fall?.shadowScale.value.set(1 / (b.max.x - b.min.x), 1 / (b.max.y - b.min.y))
    this.renderer.shadowMap.needsUpdate = true
  }
  /** Where the page itself scrolls, a finger moving up or down over the picture scrolls it, unless it holds a control. */
  private scrolls() {
    const m = this.el.closest('dialog') ? null : this.el.closest('main'), taller = (e: Element) => e.scrollHeight > e.clientHeight + 4
    const page = m && getComputedStyle(m).overflowY === 'auto' ? taller(m) : !!m && taller(document.documentElement)
    this.renderer.domElement.style.touchAction = page ? 'pan-y' : 'none'
  }
  private travel(v: View, instant: boolean) {
    this.spot = ''
    if (instant || this.reduced.matches) {
      this.controls.target.copy(v.target)
      this.camera.position.copy(v.target).addScaledVector(v.dir, v.dist)
      this.controls.update()
      this.goal = null
    } else this.goal = v
    this.invalidate()
  }
  private resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight
    if (!w || !h) return
    // Also after the window has moved to a sharper or coarser display.
    const top = this.soft ? 0.7 : clamp(devicePixelRatio || 1, 1.5, 2)
    if (top !== this.maxRatio) { this.maxRatio = this.ratio = top; this.late = 0 }
    this.renderer.setPixelRatio(this.ratio)
    this.renderer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.scrolls()
    if (this.model && !this.userMoved && this.mode !== 'studio') this.travel(this.view(this.mode), true)
    // A new size empties the canvas. Waiting for the next frame would show it empty.
    if (this.model) this.renderer.render(this.scene, this.camera)
    this.invalidate()
  }

  // ---- frame loop ----------------------------------------------------------------

  /** Asks for one frame. Nothing is drawn while nothing changes. */
  invalidate() {
    this.want = true
    clearTimeout(this.timer)
    this.timer = 0
    if (!this.raf && !this.dead) this.raf = requestAnimationFrame(this.tick)
  }
  /** For lamps, the display and signal flow. On slow machines these wait so playing stays responsive. */
  private refresh() {
    if (this.cost < 34) return this.invalidate()
    if (this.raf || this.timer) return
    this.timer = window.setTimeout(() => { this.timer = 0; this.invalidate() }, Math.min(600, this.cost * 2.5))
  }
  private tick = (now: number) => {
    this.raf = 0
    if (this.dead || !this.want) return
    this.want = false
    const gap = now - this.last
    // Only a frame that follows another at once says anything about speed. Otherwise the gap is time spent idle.
    if (this.chained && gap < 3000) { this.cost += (gap - this.cost) * 0.2; this.adapt(gap) }
    // Camera trips, the opening case, controls and cables keep to the clock however slow the frames are. After a pause the gap says nothing, so they start gently.
    const dt = Math.min(0.05, gap / 1000), trip = this.chained ? Math.min(0.5, gap / 1000) : dt
    this.chained = false
    this.last = now
    if (this.mode === 'studio' || !this.el.clientWidth) return
    const t0 = performance.now()
    let busy = false, flowing = false
    const from = this.goal && this.camera.position.clone()
    if (this.goal) {
      const k = 1 - Math.exp(-7 * trip), g = this.goal
      const off = this.camera.position.clone().sub(this.controls.target), now = new Spherical().setFromVector3(off), end = new Spherical().setFromVector3(g.dir)
      const d = MathUtils.lerp(now.radius, g.dist, k)
      // Round the instrument the short way, never through it.
      const turn = MathUtils.euclideanModulo(end.theta - now.theta + Math.PI, 2 * Math.PI) - Math.PI
      off.setFromSphericalCoords(1, MathUtils.lerp(now.phi, end.phi, k), now.theta + turn * k)
      this.controls.target.lerp(g.target, k)
      this.camera.position.copy(this.controls.target).addScaledVector(off, d)
      if (this.controls.target.distanceTo(g.target) < 0.0004 && Math.abs(d - g.dist) < 0.0006 && off.distanceTo(g.dir) < 0.0008) this.goal = null
      busy = true
    }
    this.floor()
    this.drawing = true
    if (moved(this.controls)) busy = true
    this.drawing = false
    // The limits on distance and angle can keep the camera short of its goal. Once it gets no closer it has arrived, or it would be drawn for ever.
    if (from && trip > 0.002 && from.distanceTo(this.camera.position) < 1e-5) this.goal = null
    const m = this.model
    if (m) {
      if (this.open !== this.openGoal) {
        const n = this.open + (this.openGoal - this.open) * (this.reduced.matches ? 1 : 1 - Math.exp(-5.5 * trip))
        this.open = Math.abs(n - this.openGoal) < 0.002 ? this.openGoal : n
        m.explode(this.open)
        if (!this.open) this.shade()
        if (this.open === this.openGoal && (this.spot || (this.mode === 'patch' && !this.userMoved))) {
          this.scene.updateMatrixWorld()
          if (this.spot) this.aim(this.spot); else this.travel(this.view(this.mode), false)
        }
        this.renderer.shadowMap.needsUpdate = true
        busy = true
      }
      if (m.step(trip, this.reduced.matches)) busy = true
      // Shadows are drawn only when something has moved.
      if (m.moved) {
        m.moved = false
        this.renderer.shadowMap.needsUpdate = true
      }
      if (this.swing(trip)) busy = true
      const lively = host.state === 'running' && !this.reduced.matches
      if (lively) {
        this.flow += dt * 0.9
        const f = this.tele_()
        for (const l of this.leads.values()) {
          const port = outputById.get(l.from)!
          const lv = Math.min(1, Math.sqrt(f[TELE.jacks + port.index] * Math.abs(l.amount)) * 1.1)
          l.mat.uniforms.uTime.value = this.flow
          l.mat.uniforms.uLevel.value += (lv - l.mat.uniforms.uLevel.value) * 0.3
          if (lv > 0.02) flowing = true
        }
      }
    }
    if (this.ratio !== this.renderer.getPixelRatio()) this.renderer.setPixelRatio(this.ratio)
    this.renderer.render(this.scene, this.camera)
    const ms = performance.now() - t0
    const i = this.renderer.info.render
    this.stats.frames++
    this.stats.calls = i.calls
    this.stats.triangles = i.triangles
    this.stats.ms += (ms - this.stats.ms) * 0.08
    if (gap < 200) this.stats.fps += (1000 / Math.max(1, gap) - this.stats.fps) * 0.05
    if (busy || (flowing && this.cost < 34)) { this.chained = true; this.invalidate() } else if (flowing) this.refresh()
  }
  private tele_() {
    return host.tele
  }
  /** Trades sharpness for smoothness when frames keep arriving late, sooner the later they are, and gives it back slowly. */
  private adapt(gap: number) {
    if (gap > 2000) return
    this.pace += (gap - this.pace) * 0.1
    if (gap > 26) { this.slow += Math.min(8, gap / 26); this.fast = 0 } else { this.fast++; this.slow = Math.max(0, this.slow - 1) }
    if (this.slow > 24) {
      this.slow = 0
      if (this.late < 0) return
      if (!this.late) this.late = this.pace
      if (this.ratio > 0.6) this.ratio = Math.max(0.6, this.ratio * 0.82)
      // Fewer pixels did not help, as on a screen that shows 30 frames a second. Then sharp is better.
      else if (!this.soft && this.pace > this.late * 0.85) { this.ratio = this.maxRatio; this.late = -1 }
    } else if (this.fast > 600 && this.ratio < this.maxRatio) {
      this.ratio = Math.min(this.maxRatio, this.ratio * 1.12)
      this.fast = 0
    }
    this.stats.ratio = this.ratio
  }

  // ---- state to picture -------------------------------------------------------------

  private params() {
    const s = state(), m = this.model
    if (!m) return
    const p = s.project.parts[s.focus].params
    for (const d of PARAMS) m.set(`ctl:${d.id}`, poseOf(d.id, p[d.id]))
    this.paint(true)
    m.set('deck:tempo', (s.project.tempo - 40) / 200)
    m.set('deck:swing', (s.project.swing - 0.5) / 0.25)
    this.lights()
    this.invalidate()
  }
  private lights() {
    const m = this.model
    if (!m) return
    const s = state(), p = s.project.parts[s.focus], pat = p.patterns[p.active], f = host.tele
    let changed = false
    const led = (id: string, c: Color, l: number) => { if (m.led(id, c, l)) changed = true }
    for (const id of ['arp', 'drive', 'phaser', 'chorus', 'delay', 'reverb']) led(`led:${id}.on`, LED.on, p.params[`${id}.on`] > 0.5 ? 1 : 0)
    const beat = host.state === 'running' ? 1 - (f[TELE.pos] % 4) / 4 : 0
    led('led:play', LED.sage, s.playing ? 0.35 + 0.65 * beat : 0)
    led('led:record', LED.rec, s.recording ? 1 : 0)
    const len = pat.length, playing = s.playing && f[TELE.countIn] <= 0
    let rel = f[TELE.pos]
    if (s.project.mode === 'song') { let a = 0; for (const sc of s.project.scenes) { if (rel < a + sc.steps) break; a += sc.steps } rel -= a }
    const now = playing ? Math.floor(rel % len) : -1
    for (let i = 0; i < 4; i++) {
      led(`led:part${i}`, LED.on, s.focus === i ? 1 : Math.min(0.5, f[TELE.parts + i] * 1.5))
      led(`led:page${i}`, LED.sage, s.page === i ? 1 : i * 16 < len ? (Math.floor(now / 16) === i ? 0.45 : 0.14) : 0)
    }
    const filled = new Uint8Array(16)
    for (const n of pat.notes) { const k = cellOf(n.start, pat.length) - s.page * 16; if (k >= 0 && k < 16) filled[k] = Math.max(filled[k], n.accent ? 2 : 1) }
    for (let i = 0; i < 16; i++) {
      const at = s.page * 16 + i
      if (at === now) led(`led:step:${i}`, LED.white, 1)
      else led(`led:step:${i}`, LED.on, at >= len ? 0 : filled[i] === 2 ? 1 : filled[i] ? 0.6 : 0)
    }
    for (const o of OUTPUTS) led(`led:out:${o.id}`, LED[o.type], host.state === 'running' ? Math.min(1, Math.sqrt(f[TELE.jacks + o.index])) : 0)
    for (const [ch, k] of [['L', TELE.peakL], ['R', TELE.peakR]] as const) {
      const db = 20 * Math.log10(f[k] + 1e-6)
      for (let i = 0; i < 12; i++) led(`led:meter:${ch}:${i}`, i > 9 ? LED.rec : i > 7 ? LED.on : LED.sage, db >= METER_DB[i] ? 1 : 0)
    }
    for (const l of this.leads.values()) {
      const on = s.cable === l.id ? 0.5 : 0
      if (l.mat.uniforms.uLit.value !== on) { l.mat.uniforms.uLit.value = on; changed = true }
    }
    if (changed) this.refresh()
  }
  private tele() {
    if (this.mode === 'studio' || document.visibilityState === 'hidden') return
    this.lights()
    this.paint(false)
  }
  private settle = 0
  private paint(force: boolean) {
    const m = this.model
    if (!m) return
    const now = performance.now()
    if (!force && now - this.screenAt < Math.max(32, this.cost * 2)) return
    const quiet = host.state !== 'running' || (host.tele[TELE.voices] === 0 && host.tele[TELE.peakL] < 1e-4)
    // In silence the picture settles within two seconds, and is then left alone unless a jack is being watched.
    this.rest = quiet && !force ? this.rest : 0
    if (!force && quiet && (now - this.screenAt < 400 || (this.rest > 5 && !state().probe))) return
    this.rest++
    this.screenAt = now
    const again = drawDisplay(m.canvas.getContext('2d')!)
    clearTimeout(this.settle)
    if (again) this.settle = window.setTimeout(() => this.paint(true), again)
    m.screen.needsUpdate = true
    this.refresh()
  }
  private outline(id: string) {
    const d = moduleById.get(id)
    if (!this.frame || !d) return
    const a = (d.x + 0.4) / 1000, b = (d.x + d.w - 0.4) / 1000, c = (d.y + 0.4) / 1000, e = (d.y + d.h - 0.4) / 1000, z = 0.0009
    this.frame.geometry.setAttribute('position', new Float32BufferAttribute([a, c, z, b, c, z, b, c, z, b, e, z, b, e, z, a, e, z, a, e, z, a, c, z], 3))
    this.frame.geometry.computeBoundingSphere()
    this.invalidate()
  }
  /** Rings every input the held cable could go to. */
  private targets() {
    const r = this.rings
    if (!r) return
    const { pending, project, focus } = state()
    let n = 0
    const mx = new Matrix4()
    if (pending) for (const i of INPUTS) if (checkConnection(pending, i.id, project.parts[focus].cables).ok) r.setMatrixAt(n++, mx.makeTranslation(i.x / 1000, i.y / 1000, 0.0032))
    r.count = n
    r.instanceMatrix.needsUpdate = true
    if (!pending && this.ghost) { this.ghost.mesh.removeFromParent(); this.ghost.geo.dispose(); this.ghost.mat.material.dispose(); this.ghost = null }
    this.invalidate()
  }

  // ---- cables ----------------------------------------------------------------------------

  private plugs(): Group {
    const g = new Group()
    for (let k = 0; k < 2; k++) for (const p of this.model!.plug) {
      const m = new Mesh(p.geometry, p.material)
      m.userData.end = k
      m.castShadow = true
      g.add(m)
    }
    return g
  }
  private cables(list: readonly Cable[], instant: boolean) {
    if (!this.model) return
    const keep = new Set(list.map((c) => c.id))
    for (const [id, l] of this.leads) if (!keep.has(id)) { this.drop(l); this.leads.delete(id) }
    list.forEach((c, lane) => {
      let l = this.leads.get(c.id)
      if (l && l.color !== c.color) { this.drop(l); l = undefined }
      if (!l) {
        const hex = CABLE_COLORS[c.color % CABLE_COLORS.length]
        const geo = new CableGeometry(), mat = cableMaterial(hex)
        const mesh = new Mesh(geo, mat.material)
        mesh.castShadow = mesh.receiveShadow = true
        l = { id: c.id, geo, mesh, mat, plugs: this.plugs(), from: c.from, to: c.to, sag: instant || this.reduced.matches ? 1 : 0.15, vel: 0, color: c.color, lane: lane % 5, amount: c.amount }
        this.panel.add(mesh, l.plugs)
        this.leads.set(c.id, l)
      }
      l.amount = c.amount
    })
    this.arrange()
    this.lay(instant || this.reduced.matches ? 1 : 0)
    this.renderer.shadowMap.needsUpdate = true
    this.targets()
    this.lights()
    this.invalidate()
  }
  private readonly bed = new Bed()
  private readonly path = new Float32Array(POINTS * 3)
  /** The leads in the order they are laid, with the way each one lies. */
  private laid: { lead: Lead; from: Spot; to: Spot; lie: Lie }[] = []
  private gliding = false
  private arrange() {
    const runs = [...this.leads.values()].map((lead) => ({ lead, from: outputById.get(lead.from)! as Spot, to: inputById.get(lead.to)! as Spot, lane: lead.lane }))
    this.laid = this.bed.arrange(runs).map(({ index, lie }) => ({ ...runs[index], lie }))
    for (const { lead, from, to } of this.laid) for (const m of lead.plugs.children) {
      const at = m.userData.end ? to : from
      m.position.set(at.x / 1000, at.y / 1000, 0)
    }
  }
  /** Works out where every lead belongs and draws it there, or on its way there: a lead pushed aside glides, it never jumps. */
  private lay(ease: number) {
    this.bed.reset(this.laid.flatMap(({ from, to }) => [from, to]))
    this.gliding = false
    for (const { lead: l, from, to, lie } of this.laid) {
      this.bed.route(from, to, l.sag, l.lane, this.path, lie)
      this.bed.add(this.path)
      if (!l.shown) l.shown = this.path.slice()
      let most = 0
      for (let i = 0; i < l.shown.length; i++) {
        const gap = this.path[i] - l.shown[i]
        l.shown[i] += gap * ease
        most = Math.max(most, Math.abs(gap) * (1 - ease))
      }
      if (most > 0.05) this.gliding = true
      l.geo.shape(l.shown)
    }
  }
  /** A new lead drops into place and settles like a damped spring. */
  private swing(dt: number): boolean {
    let busy = this.gliding
    for (const l of this.leads.values()) {
      if (l.sag === 1 && l.vel === 0) continue
      // A spring needs short steps, however long the frame was.
      const steps = Math.ceil(dt / 0.05), d = dt / steps
      for (let i = 0; i < steps; i++) { l.vel += ((1 - l.sag) * 210 - l.vel * 13) * d; l.sag += l.vel * d }
      if (Math.abs(1 - l.sag) < 0.002 && Math.abs(l.vel) < 0.02) { l.sag = 1; l.vel = 0 }
      busy = true
    }
    if (!busy) return false
    this.lay(1 - Math.exp(-20 * dt))
    this.renderer.shadowMap.needsUpdate = true
    return true
  }
  private drop(l: Lead) {
    l.mesh.removeFromParent()
    l.plugs.removeFromParent()
    l.geo.dispose()
    l.mat.material.dispose()
  }
  private follow(nx: number, ny: number) {
    const { pending } = state()
    if (!pending || !this.model) return
    const at = onSurface(this.panel, this.camera, nx, ny, 12)
    if (!at) return
    if (!this.ghost) {
      const mat = cableMaterial('#6fae62'), geo = new CableGeometry()
      this.ghost = { geo, mat, mesh: new Mesh(geo, mat.material) }
      this.panel.add(this.ghost.mesh)
    }
    const f = outputById.get(pending)!
    this.bed.route(f, { x: at.x, y: Math.max(0, at.y) }, 0.8, 0, this.path, undefined, 6, Math.max(14, this.bed.height(at.x, at.y)))
    this.ghost.geo.shape(this.path)
    this.invalidate()
  }

  // ---- hands --------------------------------------------------------------------------------

  private listen(d: HTMLCanvasElement) {
    const add = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      this.el.addEventListener(k, f, o)
      this.offs.push(() => this.el.removeEventListener(k, f, o))
    }
    add('pointerdown', (e) => this.down(e), { capture: true })
    add('pointermove', (e) => this.move(e), { capture: true })
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) add(k, (e) => this.up(e, k !== 'pointerup'), { capture: true })
    add('dblclick', (e) => {
      const h = this.at(e)
      if (h?.kind === 'param' && !mustParam(h.id).options) { setParam(h.id, mustParam(h.id).def); endGesture(); this.touch(h.id) }
      else if (h?.kind === 'module') this.focusModule(h.id)
    })
    add('pointerleave', () => { if (!this.drags.size) this.hover(null) })
    const grab = (e: TouchEvent) => {
      const t = e.changedTouches[0], h = this.at({ clientX: t.clientX, clientY: t.clientY, pointerType: 'touch' } as PointerEvent)
      if (h && h.kind !== 'module' && h.kind !== 'screen') e.preventDefault()
    }
    d.addEventListener('touchstart', grab, { passive: false })
    this.offs.push(() => d.removeEventListener('touchstart', grab))
  }
  /** Where a place on the panel, in millimetres, is seen in the window. */
  private onScreen(x: number, y: number) {
    const r = this.renderer.domElement.getBoundingClientRect(), at = new Vector3(x / 1000, y / 1000, 0.01).applyMatrix4(this.panel.matrixWorld).project(this.camera)
    return { x: r.left + ((at.x + 1) / 2) * r.width, y: r.top + ((1 - at.y) / 2) * r.height }
  }
  private ndc(e: { clientX: number; clientY: number }) {
    const r = this.renderer.domElement.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2] as const
  }
  private at(e: PointerEvent | MouseEvent): Hit | null {
    if (!this.model || this.open > 0.05) return null
    const [x, y] = this.ndc(e)
    const touch = 'pointerType' in e && e.pointerType === 'touch'
    return pick(this.panel, this.pivot('deck'), this.camera, x, y, touch ? 4 : 0)
  }
  private touch(id: string) {
    touched(id)
    this.paint(true)
  }
  private down(e: PointerEvent) {
    if (e.button !== 0) return
    const h = this.at(e)
    if (!h || h.kind === 'module' || h.kind === 'screen') {
      if (h?.kind === 'module') setState({ module: h.id })
      else if (h?.kind === 'screen') setState({ probe: null })
      else if (state().pending) setState({ pending: null })
      if (e.pointerType === 'mouse' || !this.drags.size) return
    }
    // The control takes this pointer; the camera must not.
    e.stopPropagation()
    e.preventDefault()
    if (!h) return
    this.renderer.domElement.setPointerCapture(e.pointerId)
    const source = `3d:${e.pointerId}`
    const d: Drag = { hit: h, x: e.clientX, y: e.clientY, norm: 0, moved: false, part: state().focus, source }
    const s = state()
    if (h.kind === 'param') {
      const p = mustParam(h.id)
      setState({ module: p.module })
      endGesture()
      d.norm = toNorm(p, s.project.parts[s.focus].params[h.id])
      this.touch(h.id)
      if (p.kind === 'button' || p.kind === 'switch') this.cycle(h.id)
      // A fader only goes up and down, so it is told of no movement to the side.
      else d.turn = new Turn(e.pointerId, p.kind === 'fader' ? 0 : e.clientX, e.clientY, d.norm, kind(e), isStepped(p) ? p.max - p.min + 1 : 0, p.kind === 'fader' || useUi.getState().turn !== 'round' ? undefined : this.onScreen(p.x, p.y))
    } else if (h.kind === 'key') {
      d.note = h.note
      engine.noteOn(source, h.note, strength(h.force))
    } else if (h.kind === 'jack') {
      setState({ module: (h.dir === 'in' ? inputById : outputById).get(h.id)!.module })
      if (h.dir === 'out') setState({ probe: h.id })
      touchJack(h.dir, h.id)
      this.follow(...this.ndc(e))
    } else if (h.kind === 'step') toggleStep(s.page * 16 + h.index, this.stepPitch())
    else if (h.kind === 'wheel') d.norm = engine.wheels.mod
    else if (h.kind === 'deck') this.button(h.id, d)
    if (h.kind === 'step') this.press(`step:${h.index}`, d)
    this.drags.set(e.pointerId, d)
    this.invalidate()
  }
  private stepPitch() {
    const s = state(), p = s.project.parts[s.focus], notes = p.patterns[p.active].notes
    return notes.at(-1)?.pitch ?? 60
  }
  /** Holds a button down until the pointer lets go. */
  private press(id: string, d: Drag) {
    this.model?.set(id, 1)
    d.down = { id, at: performance.now() }
  }
  /** Lets a button up again, after long enough to see a quick tap. */
  private release(d: Drag) {
    const { down } = d
    if (down) setTimeout(() => { this.model?.set(down.id, 0); this.invalidate() }, Math.max(0, down.at + 110 - performance.now()))
  }
  private button(id: string, d: Drag) {
    const s = state()
    if (id === 'tempo') d.norm = (s.project.tempo - 40) / 200
    else if (id === 'swing') d.norm = (s.project.swing - 0.5) / 0.25
    else this.press(`deck:${id}`, d)
    if (id === 'play') void engine.play()
    else if (id === 'stop') engine.stop()
    else if (id === 'record') void engine.record()
    else if (id.startsWith('part')) { const i = Number(id.slice(4)); if (s.project.parts[i]) setFocus(i); else notify('info', `There is no instrument ${LETTERS[i]} yet. The plus sign beside the letters at the top adds one.`) }
    else if (id.startsWith('page')) {
      const page = Number(id.slice(4)), p = s.project.parts[s.focus]
      if (page * 16 < p.patterns[p.active].length) setState({ page })
    }
  }
  private cycle(id: string) {
    const p = mustParam(id), s = state(), v = s.project.parts[s.focus].params[id]
    endGesture()
    setParam(id, v >= p.max ? p.min : v + 1)
    endGesture()
    this.touch(id)
  }
  private move(e: PointerEvent) {
    const d = this.drags.get(e.pointerId)
    if (!d) {
      if (e.buttons === 0) this.hover(this.at(e))
      if (state().pending) this.follow(...this.ndc(e))
      return
    }
    e.stopPropagation()
    const dx = e.clientX - d.x, dy = e.clientY - d.y
    if (Math.hypot(dx, dy) > 4) d.moved = true
    if (d.hit.kind === 'param') {
      // Another part was chosen meanwhile: the turn belongs to the one before.
      if (state().focus !== d.part) return
      const p = mustParam(d.hit.id)
      const to = d.turn?.to(p.kind === 'fader' ? 0 : e.clientX, e.clientY, e.shiftKey) ?? null
      d.moved = !!d.turn?.moved
      if (to === null) return
      setParam(p.id, fromNorm(p, to))
      this.touch(p.id)
      { const now = state().project.parts[state().focus].params; showReading({ id: p.id, name: p.name, text: formatValue(p, now[p.id], isTimed(p.id) && now[`${p.module}.sync`] > 0.5), by: spot(e) }) }
    } else if (d.hit.kind === 'deck' && (d.hit.id === 'tempo' || d.hit.id === 'swing')) {
      d.norm = clamp(d.norm + ((dx - dy) / 260) * (e.shiftKey ? 0.15 : 1), 0, 1)
      d.x = e.clientX
      d.y = e.clientY
      const tempo = d.hit.id === 'tempo'
      edit(d.hit.id, (q) => (tempo ? { ...q, tempo: Math.round(40 + d.norm * 200) } : { ...q, swing: Math.round((0.5 + d.norm * 0.25) * 100) / 100 }))
    } else if (d.hit.kind === 'key') {
      const h = pickKey(this.pivot('deck'), this.camera, ...this.ndc(e))
      if (h?.kind === 'key' && h.note !== d.note) { d.note = h.note; engine.noteOn(d.source, h.note, strength(h.force)) }
    } else if (d.hit.kind === 'wheel') {
      const v = clamp(-dy / 70, -1, 1)
      if (d.hit.id === 'bend') engine.bend(v)
      else engine.wheel(clamp(d.norm - dy / 110, 0, 1))
    } else if (d.hit.kind === 'jack') this.follow(...this.ndc(e))
  }
  private up(e: PointerEvent, cancelled: boolean) {
    const d = this.drags.get(e.pointerId)
    if (!d) return
    this.drags.delete(e.pointerId)
    this.release(d)
    e.stopPropagation()
    if (this.renderer.domElement.hasPointerCapture(e.pointerId)) this.renderer.domElement.releasePointerCapture(e.pointerId)
    if (d.hit.kind === 'key') engine.noteOff(d.source)
    else if (d.hit.kind === 'wheel') {
      if (d.hit.id === 'bend') engine.bend(0)
    } else if (d.hit.kind === 'param') {
      const p = mustParam(d.hit.id)
      if (!cancelled && !d.moved && isStepped(p) && p.kind === 'selector') {
        const now = performance.now()
        if (this.lastTap.id !== p.id || now - this.lastTap.at > 90) this.cycle(p.id)
        this.lastTap = { id: p.id, at: now }
      } else if (!cancelled && !d.moved && d.turn && e.pointerType === 'touch') setUi({ adjust: { id: p.id, name: p.name, by: spot(e) } })
      showReading(null)
      endGesture()
    } else if (d.hit.kind === 'jack' && d.moved && !cancelled) {
      const h = this.at(e), { pending } = state()
      if (pending && h?.kind === 'jack' && h.dir === 'in') plug(pending, h.id)
      else setState({ pending: null })
    }
  }
  private hover(h: Hit | null) {
    const same = JSON.stringify(h && { ...h, force: 0 }) === JSON.stringify(this.hoverHit && { ...this.hoverHit, force: 0 })
    if (same) return
    this.hoverHit = h
    const c = this.renderer.domElement
    c.style.cursor = !h || h.kind === 'module' ? 'grab' : h.kind === 'param' && !['button', 'switch'].includes(mustParam(h.id).kind) ? 'ns-resize' : 'pointer'
    setState({ hover: !h ? null : h.kind === 'param' ? { kind: 'param', id: h.id } : h.kind === 'jack' ? { kind: 'port', id: `${h.dir}:${h.id}` } : h.kind === 'module' ? { kind: 'other', id: moduleById.get(h.id)!.name } : null })
  }
  dispose() {
    this.dead = true
    setUi({ near: '' })
    // A hand may still be turning something as the view goes.
    if (this.drags.size) { this.drags.clear(); showReading(null); endGesture() }
    clearTimeout(this.settle)
    cancelAnimationFrame(this.raf)
    clearTimeout(this.timer)
    for (const f of this.offs) f()
    engine.releaseSources('3d:')
    for (const l of this.leads.values()) this.drop(l)
    this.model?.dispose()
    this.scene.traverse((o) => {
      if (!(o instanceof Mesh) && !(o instanceof LineSegments)) return
      o.geometry.dispose()
      for (const m of [o.material].flat()) { (m as MeshBasicMaterial).map?.dispose(); (m as Material).dispose() }
    })
    this.env.dispose()
    this.key.dispose()
    this.controls.dispose()
    this.renderer.dispose()
    if (!this.renderer.getContext().isContextLost()) this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
  }
}
