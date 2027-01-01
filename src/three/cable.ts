import { BufferAttribute, BufferGeometry, Color, type Mesh, MeshDepthMaterial, MeshStandardMaterial, Vector3 } from 'three'
import { LEAD_R, POINTS } from './route.ts'

const SEG = POINTS - 1, RAD = 9, R = LEAD_R / 1000

/**
 * A patch lead in panel space: x right, y up the panel, z out of it.
 */
export class CableGeometry extends BufferGeometry {
  private pos = new Float32Array((SEG + 1) * (RAD + 1) * 3)
  private nor = new Float32Array((SEG + 1) * (RAD + 1) * 3)
  constructor() {
    super()
    const uv = new Float32Array((SEG + 1) * (RAD + 1) * 2), idx: number[] = []
    for (let i = 0; i <= SEG; i++) for (let j = 0; j <= RAD; j++) {
      uv.set([i / SEG, j / RAD], (i * (RAD + 1) + j) * 2)
      if (i < SEG && j < RAD) {
        const a = i * (RAD + 1) + j, b = a + RAD + 1
        idx.push(a, a + 1, b, b, a + 1, b + 1)
      }
    }
    this.setAttribute('position', new BufferAttribute(this.pos, 3))
    this.setAttribute('normal', new BufferAttribute(this.nor, 3))
    this.setAttribute('uv', new BufferAttribute(uv, 2))
    this.setIndex(idx)
  }
  /** Wraps the tube around a path in panel millimetres. */
  shape(path: Float32Array) {
    const at = (i: number, v: Vector3) => v.fromArray(path, Math.max(0, Math.min(SEG, i)) * 3).multiplyScalar(0.001)
    const p = new Vector3(), n = new Vector3(), tan = new Vector3(), side = new Vector3(1, 0, 0), up = new Vector3()
    for (let i = 0; i <= SEG; i++) {
      at(i + 1, n).sub(at(i - 1, p))
      tan.copy(n).normalize()
      at(i, p)
      // Carry the frame along so the tube never twists.
      side.addScaledVector(tan, -side.dot(tan))
      if (side.lengthSq() < 1e-6) side.set(0, 1, 0).addScaledVector(tan, -tan.y)
      side.normalize()
      up.crossVectors(tan, side)
      for (let j = 0; j <= RAD; j++) {
        const f = (j / RAD) * Math.PI * 2, c = Math.cos(f), s = Math.sin(f), k = (i * (RAD + 1) + j) * 3
        const nx = side.x * c + up.x * s, ny = side.y * c + up.y * s, nz = side.z * c + up.z * s
        this.nor[k] = nx; this.nor[k + 1] = ny; this.nor[k + 2] = nz
        this.pos[k] = p.x + nx * R; this.pos[k + 1] = p.y + ny * R; this.pos[k + 2] = p.z + nz * R
      }
    }
    this.attributes.position.needsUpdate = true
    this.attributes.normal.needsUpdate = true
    this.computeBoundingSphere()
  }
}

/**
 * A lead hangs up to six centimetres over the panel, and the lamp would throw its shadow across the names beside it. So it casts as if it hung at
 * two fifths of that and were half as thick: a light line close by, which still says how high the lead is.
 */
export const castLow = (() => {
  const m = new MeshDepthMaterial()
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed -= normal * 0.0009; transformed.z *= 0.42;') }
  return (mesh: Mesh) => { mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = m }
})()

/** Rubber jacket. While signal flows, light moves from output to input in step with its level. */
export function cableMaterial(color: string) {
  const m = new MeshStandardMaterial({ color: new Color(color), roughness: 0.62, metalness: 0 })
  const u = { uTime: { value: 0 }, uLevel: { value: 0 }, uLit: { value: 0 } }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRun;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRun = uv.x;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vRun;\nuniform float uTime, uLevel, uLit;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float w = fract(vRun * 3.0 - uTime);
        float pulse = smoothstep(0.0, 0.12, w) * smoothstep(0.42, 0.12, w);
        totalEmissiveRadiance += (diffuseColor.rgb * 0.7 + 0.18) * pulse * uLevel * 0.9 + (diffuseColor.rgb * 0.5 + 0.12) * uLit;`)
  }
  m.defines = { ...m.defines, USE_UV: '' }
  return { material: m, uniforms: u }
}
