/** The room the instrument stands in: where it is drawn, what it reflects, its light and its shadow. Nothing here knows the app, so any page can use it. */
import {
  BackSide, Box3, CanvasTexture, Color, CubeCamera, DirectionalLight, DoubleSide, HalfFloatType, type Material, Mesh, MeshBasicMaterial, PMREMGenerator, PlaneGeometry, Scene, ShaderMaterial,
  SphereGeometry, type Texture, Vector3, WebGLCubeRenderTarget, type WebGLRenderer,
} from 'three'

/** What draws WebGL here. The processor needs a much lighter picture than a graphics card. */
export function graphics(): 'none' | 'software' | 'hardware' {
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
    const context = document.createElement('canvas').getContext('webgl2', { alpha: true, depth: true, stencil: false, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' })
    if (context) return { context, soft }
  }
  throw new Error(none > 1 ? 'This browser has no WebGL 2, or it is switched off.' : 'The browser could not start WebGL just now.')
}

/** The corners of a box. */
export const corners8 = (b: Box3) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z))

/**
 * The studio, as large soft boxes in a room that is not lit. What lies flat reflects what hangs above it, so the boxes overhead and the dark
 * between them are the brightness that runs across the plate: bright from the left, as the lamp of the page, and going down to the right.
 * The long box at the back is what the rear edges catch, the wall at the left the left ones.
 */
const BOXES: readonly (readonly [w: number, h: number, x: number, y: number, z: number, light: number, tint?: number])[] = [
  [4.2, 9, -2.3, 6.4, -0.6, 1.26, 0xfbfcff],
  [3, 9, 2.3, 6.6, -0.6, 1.9, 0xf8fbff],
  [3, 8, -8, 3.4, 1, 2.6],
  [1.6, 6, 8, 3, 0, 1.5, 0xeef4ff],
  [13, 2.6, 0, 2.6, -9, 3.2],
  [14, 5, 0, 2.4, 11, 1.5],
  [16, 16, 0, -5, 0, 0.8, 0xe2e3e0],
]
const WALLS = 0.15

/** How far the brushing throws a reflection to both sides of its lines, in radians. */
const SPREAD = 0.5
/** For each room, the same room as brushed metal sees it. */
const BRUSHED = new WeakMap<Texture, Texture>()
export const brushedRoom = (room: Texture | null) => (room ? BRUSHED.get(room) : undefined)

/**
 * The room as an environment map, and a second one for the brushed metal. All its lines run along the width, so a reflection is drawn out
 * round that one axis, whatever face it comes from. That is worked out here, once: the metal then costs no more to draw than paint.
 */
export function studio(renderer: WebGLRenderer) {
  const s = new Scene(), gen = new PMREMGenerator(renderer)
  // The walls are a real room. As the plain background of the scene they never reached the map on a Radeon card under Windows: the driver
  // drops the clearing of most sides of a cube, and the instrument stood in a black hall there and in a bright one elsewhere.
  s.add(new Mesh(new SphereGeometry(40, 16, 12), new MeshBasicMaterial({ color: new Color(WALLS, WALLS, WALLS), side: DoubleSide })))
  for (const [w, h, x, y, z, light, tint = 0xffffff] of BOXES) {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(tint).multiplyScalar(light), side: DoubleSide }))
    m.position.set(x, y, z)
    m.lookAt(0, 0, 0)
    s.add(m)
  }
  const room = gen.fromScene(s, 0.035)
  const cube = new WebGLCubeRenderTarget(128, { type: HalfFloatType }), eye = new CubeCamera(0.1, 60, cube)
  eye.update(renderer, s)
  const drawn = new Scene(), ball = new Mesh(new SphereGeometry(5, 48, 32), new ShaderMaterial({
    side: BackSide, depthWrite: false, toneMapped: false, uniforms: { room: { value: cube.texture }, spread: { value: SPREAD } },
    vertexShader: 'varying vec3 to; void main() { to = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform samplerCube room; uniform float spread; varying vec3 to;
      void main() {
        vec3 d = normalize(to), sum = vec3(0.0); float all = 0.0;
        for (int i = -24; i <= 24; i++) {
          float k = float(i) / 10.0, a = k * spread, w = exp(-0.5 * k * k), c = cos(a), n = sin(a);
          sum += w * textureCube(room, vec3(d.x, c * d.y - n * d.z, n * d.y + c * d.z)).rgb; all += w;
        }
        gl_FragColor = vec4(sum / all, 1.0);
      }`,
  }))
  drawn.add(ball)
  const brushed = gen.fromScene(drawn, 0)
  BRUSHED.set(room.texture, brushed.texture)
  gen.dispose()
  cube.dispose()
  for (const o of [...s.children, ball]) if (o instanceof Mesh) { o.geometry.dispose(); (o.material as Material).dispose() }
  return { texture: room.texture, dispose() { room.dispose(); brushed.dispose() } }
}

/** The dark line where the case meets the table, which a shadow map is too coarse to show. */
export function contact(b: Box3): Mesh {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, n = 256, edge = 16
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

/** How strong the light is: the key light, what the room reflects, and what comes from everywhere. Set so that a light plate looks as in the Blender renders. */
export const LIGHT = { key: 1.12, room: 0.81, all: 0.2, metal: 1.06 } as const

/** The one light that casts a shadow. Drawn by the processor, the shadow is coarser. */
export function keyLight(soft: boolean): DirectionalLight {
  const key = new DirectionalLight(new Color(1, 0.985, 0.965), LIGHT.key)
  key.position.set(-0.75, 1.5, 0.35)
  key.castShadow = true
  key.shadow.mapSize.setScalar(soft ? 1024 : 2048)
  key.shadow.radius = 2.5
  key.shadow.bias = -0.0002
  key.shadow.normalBias = 0.0004
  return key
}
/** Fits the shadow map of the light to what it has to shade, and says how much room that takes as the light sees it. */
export function shadeTo(light: DirectionalLight, box: Box3): Box3 {
  const c = light.shadow.camera
  c.position.copy(light.position)
  c.lookAt(0, 0, 0)
  c.updateMatrixWorld()
  const b = new Box3(), inv = c.matrixWorld.clone().invert()
  for (const p of corners8(box)) b.expandByPoint(p.applyMatrix4(inv))
  // Room for the soft edge of the shadow on the table.
  b.expandByScalar(0.04)
  Object.assign(c, { left: b.min.x, right: b.max.x, bottom: b.min.y, top: b.max.y, near: Math.max(0.05, -b.max.z), far: -b.min.z + 0.6 })
  c.updateProjectionMatrix()
  return b
}
