/** The room the instrument stands in: where it is drawn, what it reflects, its light and its shadow. Nothing here knows the app, so any page can use it. */
import {
  Box3, CanvasTexture, Color, DirectionalLight, DoubleSide, type Material, Mesh, MeshBasicMaterial, PMREMGenerator, PlaneGeometry, Scene, Vector3, type WebGLRenderer,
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
    const context = document.createElement('canvas').getContext('webgl2', { alpha: true, depth: true, stencil: false, antialias: !soft, premultipliedAlpha: true, powerPreference: 'high-performance' })
    if (context) return { context, soft }
  }
  throw new Error(none > 1 ? 'This browser has no WebGL 2, or it is switched off.' : 'The browser could not start WebGL just now.')
}

/** The corners of a box. */
export const corners8 = (b: Box3) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z))

/** Soft boxes and dark flags around the instrument, turned into one small environment map. */
export function studio(renderer: WebGLRenderer) {
  const s = new Scene()
  const panel = (w: number, h: number, x: number, y: number, z: number, i: number, tint = 0xffffff) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(tint).multiplyScalar(i), side: DoubleSide }))
    m.position.set(x, y, z)
    m.lookAt(0, 0, 0)
    s.add(m)
  }
  s.background = new Color(0.46, 0.47, 0.46)
  panel(9, 4, -2, 7, -3, 4, 0xfffdfb)
  panel(3, 7, -8, 3, 2, 3.4, 0xffffff)
  panel(2, 6, 8, 3, 0, 2.2, 0xeaf2ff)
  panel(12, 3.2, 0, 2.2, -9, 3.6, 0xffffff)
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
export function contact(b: Box3): Mesh {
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

/** How strong the light is: the key light, what the room reflects, and what comes from everywhere. Set so that a light plate looks as in the Blender renders. */
export const LIGHT = { key: 1.2, room: 0.7, all: 0.2 } as const

/** The one light that casts a shadow. Drawn by the processor, the shadow is coarser. */
export function keyLight(soft: boolean): DirectionalLight {
  const key = new DirectionalLight(new Color(1, 0.965, 0.91), LIGHT.key)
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
