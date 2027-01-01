import { NeutralToneMapping, ShaderChunk } from 'three'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const enc = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
/** three.js's own `NeutralToneMapping`, with the numbers read from its shader, so that a new version with other ones is noticed here. */
const glsl = /vec3 NeutralToneMapping\( vec3 color \) \{([\s\S]*?)\n\}/.exec(ShaderChunk.tonemapping_pars_fragment)![1]
/** A number of the shader, or the difference of two. */
const number = (name: string) => new RegExp(`const float ${name} = ([\\d.\\s-]+);`).exec(glsl)![1].split(' - ').map(Number).reduce((a, b) => a - b)
const START = number('StartCompression'), FADE = number('Desaturation')
function tone(c: number[]): number[] {
  const low = Math.min(...c), offset = low < 0.08 ? low - 6.25 * low * low : 0.04, x = c.map((v) => v - offset), peak = Math.max(...x)
  if (peak < START) return x
  const d = 1 - START, top = 1 - (d * d) / (peak + d - START), g = 1 - 1 / (FADE * (peak - top) + 1)
  return x.map((v) => (v * top) / peak * (1 - g) + top * g)
}
/** Colour, light on it, and what Blender 5.3 shows with Khronos PBR Neutral. Read from Blender with OpenColorIO. */
it.each([
  ['CFD1CE', 0.5, [143, 144, 142]], ['CFD1CE', 1, [202, 204, 201]], ['CFD1CE', 2, [243, 245, 242]], ['E2E3E0', 1, [220, 221, 218]],
  ['F6B800', 0.5, [181, 134, 0]], ['F6B800', 1, [238, 179, 24]], ['F6B800', 2, [250, 196, 94]],
  ['2E62D9', 0.5, [4, 62, 156]], ['2E62D9', 1, [15, 89, 214]], ['2E62D9', 2, [74, 121, 247]],
  ['DD2E1B', 1, [219, 36, 5]], ['DD2E1B', 2, [248, 83, 73]], ['2A2C2D', 1, [11, 16, 19]], ['2A2C2D', 2, [31, 36, 38]],
] as const)('%s under %d of light looks as in Blender', (hex, light, want) => {
  const got = tone([0, 2, 4].map((i) => lin(Number.parseInt(hex.slice(i, i + 2), 16) / 255) * light)).map(enc)
  got.forEach((v, i) => { expect(Math.abs(v - want[i]), `${got.map(Math.round)} for ${want}`).toBeLessThan(5) })
})
it('greys stay grey, and more light is never darker', () => {
  let last = -1
  for (let e = -10; e < 6; e += 0.25) {
    const [r, g, b] = tone([2 ** e, 2 ** e, 2 ** e])
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(0.002)
    expect(g).toBeGreaterThanOrEqual(last)
    last = g
  }
})
it('the browser and the renders use the same view transform', () => {
  expect(NeutralToneMapping).toBeDefined()
  expect(glsl).toContain('6.25 * x * x')
  expect(readFileSync('src/three/stage.ts', 'utf8')).toContain('toneMapping = NeutralToneMapping')
  expect(readFileSync('blender/scripts/synth01/studio.py', 'utf8')).toContain("view_transform = 'Khronos PBR Neutral'")
})
