import { ShaderChunk } from 'three'
import { expect, it } from 'vitest'
import { installTone, tone } from '../../src/three/tone.ts'

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const enc = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)
/** Colour, light on it, and what Blender 5.3 shows with AgX, Medium High Contrast. Read from Blender with OpenColorIO. */
it.each([
  ['E5DDCC', 0.5, [166, 161, 151]], ['E5DDCC', 1, [198, 194, 188]], ['E5DDCC', 2, [222, 219, 214]],
  ['DE5A16', 0.5, [159, 56, 0]], ['DE5A16', 1, [211, 87, 1]], ['DE5A16', 2, [241, 132, 83]],
  ['8DA085', 0.5, [99, 113, 90]], ['8DA085', 1, [145, 158, 136]], ['333231', 1, [36, 35, 34]], ['333231', 2, [61, 59, 58]],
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
it('three.js still has the slot the transform goes into', () => {
  installTone()
  expect(ShaderChunk.tonemapping_pars_fragment).toContain('exp( -0.7379')
})
