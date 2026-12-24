import { ShaderChunk } from 'three'

/**
 * The view transform of the Blender renders (AgX, Medium High Contrast), so that the same materials give the same picture in both places.
 * three.js has an AgX of its own, but it is an older one and turns this instrument's orange pink. This is a compact formula of the same shape,
 * fitted to Blender 5.3's output: mix the channels, one S-curve on a logarithmic scale, and mix back. Rows add up to one, so greys stay grey.
 */
const IN = [[0.5754, 0.3065, 0.1181], [0.0599, 0.756, 0.1841], [0.1048, 0.1973, 0.6979]]
const OUT = [[1.7382, -0.5633, -0.1749], [-0.0473, 1.2321, -0.1848], [-0.2535, -0.3019, 1.5554]]
const SLOPE = 0.7379, MIDDLE = -1.487, SHOULDER = 0.7038

const mix = (m: number[][], c: readonly number[]) => m.map((r) => r[0] * c[0] + r[1] * c[1] + r[2] * c[2])
/** Scene light to display light, both linear. The shader below does the same. */
export const tone = (c: readonly number[]) =>
  mix(OUT, mix(IN, c).map((v) => (1 + Math.exp(-SLOPE * (Math.log2(Math.max(v, 1e-6)) - MIDDLE))) ** (-2.2 * SHOULDER))).map((v) => Math.min(1, Math.max(0, v)))

const f = (n: number) => n.toFixed(4)
const mat = (m: number[][]) => `mat3(${[0, 1, 2].flatMap((c) => m.map((r) => f(r[c]))).join(', ')})`
/** Makes the transform three.js's `CustomToneMapping`. */
export function installTone() {
  const slot = 'vec3 CustomToneMapping( vec3 color ) { return color; }'
  if (!ShaderChunk.tonemapping_pars_fragment.includes(slot)) return
  ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace(slot, `vec3 CustomToneMapping( vec3 color ) {
  vec3 t = log2( max( ${mat(IN)} * color * toneMappingExposure, 1e-6 ) );
  return saturate( ${mat(OUT)} * pow( 1.0 + exp( ${f(-SLOPE)} * ( t - ${f(MIDDLE)} ) ), vec3( ${f(-2.2 * SHOULDER)} ) ) );
}`)
}
