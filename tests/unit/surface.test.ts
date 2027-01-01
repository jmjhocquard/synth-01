import { readFileSync } from 'node:fs'
import { MeshStandardMaterial, ShaderLib, ShadowMaterial, Texture } from 'three'
import { expect, it } from 'vitest'
import { MAKES, SPLIT, brushed, softGround, tile, wearSurface } from '../../src/three/surface.ts'

const N = 256
it('the tile of the surfaces meets itself at its edges, leaves the average as modelled, and is the same every time', () => {
  const t = tile()
  expect(tile()).toEqual(t)
  for (let c = 0; c < 4; c++) {
    let mean = 0, inside = 0, seam = 0
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const at = (p: number, q: number) => t[((q % N) * N + (p % N)) * 4 + c], step = Math.abs(at(x + 1, y) - at(x, y)) + Math.abs(at(x, y + 1) - at(x, y))
      mean += at(x, y) / N / N
      if (x === N - 1 || y === N - 1) seam = Math.max(seam, step); else inside = Math.max(inside, step)
    }
    // Small copies of the tile are its average: a surface seen from far has the roughness it was given.
    expect(Math.abs(mean - 127.5), `channel ${c}`).toBeLessThan(10)
    expect(seam, `channel ${c}`).toBeLessThanOrEqual(inside)
  }
})
const file = readFileSync('public/models/synth01.glb'), model = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as { materials: { name: string }[]; nodes: { name: string; mesh?: number; children?: number[] }[]; meshes: { primitives: { material: number }[] }[] }
it('every surface named is a material of the model or told apart from one', () => {
  const names = [...model.materials.map((m) => m.name), ...SPLIT.map(([name]) => name)]
  for (const name of Object.keys(MAKES)) expect(names, name).toContain(name)
})
it('what is told apart is in the model, and is as rough there as in the Blender scene', () => {
  const py = readFileSync('blender/scripts/synth01/spec.py', 'utf8')
  for (const [name, from, where, rough] of SPLIT) {
    // A print hangs on the key it names.
    const made = model.nodes.filter((n, i) => n.mesh !== undefined && (where.test(n.name) || model.nodes.some((o) => o.children?.includes(i) && where.test(o.name)))).flatMap((n) => model.meshes[n.mesh!].primitives.map((p) => model.materials[p.material].name))
    expect(made, name).toContain(from)
    if (from === 'Dark') expect(Number(py.match(new RegExp(`'${name}': \\('[a-z.]+', (\\.\\d+)\\)`))?.[1]), name).toBe(rough)
  }
})
it('the metal finds every place of the shader it writes into', () => {
  for (const name of ['Plate', 'Shell', 'Graphite']) {
    const m = new MeshStandardMaterial({ name }), s = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader }
    brushed(m)
    m.onBeforeCompile(s as never, null as never)
    expect(s.vertexShader).toContain('vFace = normal')
    for (const word of ['varying vec3 vFace', 'float lines =', 'float cutEdge =', 'specularF90 *=', 'directSpecular *=', 'radiance *=']) expect(s.fragmentShader, `${name}: ${word}`).toContain(word)
  }
})
it('finds every place of the shader it writes into', () => {
  const m = new MeshStandardMaterial(), s = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader }
  wearSurface(m, MAKES.Steel, new Texture())
  m.onBeforeCompile(s as never, null as never)
  for (const word of ['vSpot = position', 'varying vec3 vShift']) expect(s.vertexShader).toContain(word)
  for (const word of ['uniform float surfaceMake[5]', 'float patches', 'surfaceSlope.x * rx']) expect(s.fragmentShader).toContain(word)
  expect(Object.keys(s.uniforms)).toEqual(['surfaceMap', 'surfaceMake'])
})
it('finds every place of the shadow shader it writes into', () => {
  const m = new ShadowMaterial(), s = { uniforms: {}, vertexShader: ShaderLib.shadow.vertexShader, fragmentShader: ShaderLib.shadow.fragmentShader }
  const place = softGround(m)
  m.onBeforeCompile(s as never, null as never)
  expect(s.vertexShader).toContain('varying vec2 vGround')
  expect(s.vertexShader).toContain('vGround = ')
  expect(s.fragmentShader).toContain('float softShadow()')
  expect(s.fragmentShader).toContain('1.0 - softShadow()')
  expect(s.uniforms).toEqual(place)
})
