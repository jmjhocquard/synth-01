import { readFileSync } from 'node:fs'
import { MeshStandardMaterial, ShaderLib, ShadowMaterial, Texture } from 'three'
import { expect, it } from 'vitest'
import { FINISH } from '../../src/three/skins.ts'
import { MAKES, softGround, tile, wearSurface } from '../../src/three/surface.ts'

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
it('every surface named is a material of the model or of a skin', () => {
  const file = readFileSync('public/models/synth01.glb'), names = (JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()).materials as { name: string }[]).map((m) => m.name)
  for (const name of Object.keys(MAKES)) expect([...names, ...Object.keys(FINISH.signal)], name).toContain(name)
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
