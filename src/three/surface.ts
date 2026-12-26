/**
 * What light does on a surface that somebody has made and used: plastic comes out of its mould with a fine grain, polish is never even, hands
 * leave broad traces. The model knows one roughness for each material, which reads as computer plastic. This adds the rest in the browser,
 * from one small tile made here, laid on by the place of a point on its own piece, so that no piece needs a chart.
 */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, type MeshStandardMaterial, RGBAFormat, RepeatWrapping, type ShadowMaterial, type Texture, UnsignedByteType, Vector2 } from 'three'
import { Rng } from '../dsp/math.ts'

interface Make {
  /** Size of the fine grain's tile, metres, how much it changes the roughness, and how deep it is, metres. */
  tile: number
  fine: number
  deep: number
  /** Broad, soft patches. */
  broad: number
  /** Rings left by a lathe around the middle of the piece: how steep their sides are. */
  turned?: number
}
/** By material of the model. Paint has its relief in the model already. */
export const MAKES: Readonly<Record<string, Make>> = {
  Case: { tile: 0.03, fine: 0.1, deep: 0, broad: 0.16 },
  Cream: { tile: 0.03, fine: 0.1, deep: 0, broad: 0.14 },
  CreamDark: { tile: 0.03, fine: 0.1, deep: 0, broad: 0.14 },
  Graphite: { tile: 0.03, fine: 0.12, deep: 0, broad: 0.18 },
  Charcoal: { tile: 0.014, fine: 0.2, deep: 0.000022, broad: 0.14 },
  Orange: { tile: 0.014, fine: 0.14, deep: 0.000014, broad: 0.12 },
  Sage: { tile: 0.014, fine: 0.14, deep: 0.000014, broad: 0.12 },
  KeyWhite: { tile: 0.05, fine: 0.05, deep: 0.000012, broad: 0.2 },
  KeyBlack: { tile: 0.02, fine: 0.09, deep: 0.000008, broad: 0.16 },
  Laminate: { tile: 0.02, fine: 0.2, deep: 0.00002, broad: 0.16 },
  Steel: { tile: 0.02, fine: 0.06, deep: 0, broad: 0.12, turned: 0.3 },
}
const N = 256
/** Noise on a ring of `cells` by `cells` knots, so its edges meet. */
function noise(cells: number, seed: number): Float32Array {
  const r = new Rng(seed), knots = Float32Array.from({ length: cells * cells }, () => r.next()), out = new Float32Array(N * N), soft = (x: number) => x * x * (3 - 2 * x)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x * cells) / N, v = (y * cells) / N, i = Math.floor(u), j = Math.floor(v), a = soft(u - i), b = soft(v - j), at = (p: number, q: number) => knots[(q % cells) * cells + (p % cells)]
    out[y * N + x] = (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
  }
  return out
}
const sum = (list: readonly [Float32Array, number][]) => { const out = new Float32Array(N * N); for (const [d, g] of list) for (let i = 0; i < out.length; i++) out[i] += (d[i] - 0.5) * g; return out }
/** Red: roughness of the fine grain. Green: broad patches. Blue and alpha: the slope of the grain along both sides, so that small copies of the tile become flat and do not flicker. */
export function tile(): Uint8Array {
  const grain = sum([[noise(128, 5), 0.5], [noise(64, 6), 0.7], [noise(32, 7), 0.4]]), patches = sum([[noise(4, 8), 0.8], [noise(9, 9), 0.6], [noise(23, 10), 0.35]])
  const out = new Uint8Array(N * N * 4), byte = (x: number) => Math.max(0, Math.min(255, Math.round((x + 0.5) * 255)))
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, o = i * 4
    out[o] = byte(grain[i]); out[o + 1] = byte(patches[i])
    out[o + 2] = byte(grain[y * N + ((x + 1) % N)] - grain[y * N + ((x + N - 1) % N)]); out[o + 3] = byte(grain[((y + 1) % N) * N + x] - grain[((y + N - 1) % N) * N + x])
  }
  return out
}
export function surface(sharp: number): Texture {
  const t = new DataTexture(tile(), N, N, RGBAFormat, UnsignedByteType)
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = sharp
  t.needsUpdate = true
  return t
}
/** Metres that one tile of the broad patches covers. */
const BROAD = 0.19
const DECLARE = 'varying vec3 vSpot; varying vec3 vFace; varying vec3 vShift;'
/** Lays the tile on a material. Before it is drawn for the first time. */
export function wearSurface(m: MeshStandardMaterial, make: Make, map: Texture) {
  m.onBeforeCompile = (s) => {
    // The slope is stored over two of 256 steps, and a tile is `tile` metres wide.
    Object.assign(s.uniforms, { surfaceMap: { value: map }, surfaceMake: { value: [1 / make.tile, make.fine, make.deep * (N / 2), make.broad, make.turned ?? 0] } })
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${DECLARE}`).replace('#include <begin_vertex>', `#include <begin_vertex>
      vSpot = position; vFace = normal; vShift = vec3(0.0);
      #ifdef USE_INSTANCING
        // Pieces of one kind do not all wear the same spots.
        vShift = instanceMatrix[3].xyz * 1.7;
      #endif`)
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      ${DECLARE}
      uniform sampler2D surfaceMap; uniform float surfaceMake[5];
      vec2 surfaceSlope;
      // The side a face looks to decides which two of its measures count. Their steps are taken before the choice, or its edges would be drawn as lines.
      vec2 flat2(vec3 p, vec3 side) { return side.y > side.x && side.y > side.z ? p.xz : side.x > side.z ? p.zy : p.xy; }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      vec3 side = abs(vFace);
      vec2 middle = flat2(vSpot, side), spot = middle + flat2(vShift, side), across = flat2(dFdx(vSpot), side), down = flat2(dFdy(vSpot), side);
      vec4 grain = textureGrad(surfaceMap, spot * surfaceMake[0], across * surfaceMake[0], down * surfaceMake[0]);
      float patches = textureGrad(surfaceMap, spot * ${(1 / BROAD).toFixed(3)}, across * ${(1 / BROAD).toFixed(3)}, down * ${(1 / BROAD).toFixed(3)}).g;
      roughnessFactor = clamp(roughnessFactor + (grain.r - 0.5) * surfaceMake[1] + (patches - 0.5) * surfaceMake[3], 0.05, 1.0);
      surfaceSlope = vec2(dot(grain.ba - 0.5, across), dot(grain.ba - 0.5, down)) * surfaceMake[0] * surfaceMake[2];
      if (surfaceMake[4] > 0.0) {
        float r = length(middle) + 1e-6;
        vec2 out2 = middle / r, step2 = vec2(dot(out2, across), dot(out2, down));
        // Two rings to the millimetre. They fade before a pixel holds a third of one, or they would draw patterns of their own.
        float seen = 1.0 - smoothstep(0.00006, 0.00016, length(step2));
        surfaceSlope += sin(r * 12566.0) * seen * surfaceMake[4] * step2;
        roughnessFactor = min(1.0, roughnessFactor + (1.0 - seen) * 0.06);
      }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (surfaceMake[2] > 0.0 || surfaceMake[4] > 0.0) {
        vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), rx = cross(py, normal), ry = cross(normal, px);
        float det = dot(px, rx) * faceDirection;
        normal = normalize(abs(det) * normal - sign(det) * (surfaceSlope.x * rx + surfaceSlope.y * ry));
      }`)
  }
  m.customProgramCacheKey = () => 'surface'
}

/** Where the case stands, and one over the width and height of what the shadow's camera sees, metres. */
export interface Footing { caseLow: { value: Vector2 }; caseHigh: { value: Vector2 }; shadowScale: { value: Vector2 } }
/** A lamp with a size throws a shadow that is sharp where the case stands and softer the further it falls. The renderer has one softness for all of it, so the table does its own. */
export function softGround(m: ShadowMaterial): Footing {
  const place: Footing = { caseLow: { value: new Vector2() }, caseHigh: { value: new Vector2() }, shadowScale: { value: new Vector2(1, 1) } }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, place)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGround;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;')
    s.fragmentShader = s.fragmentShader.replace('void main() {', `varying vec2 vGround; uniform vec2 caseLow; uniform vec2 caseHigh; uniform vec2 shadowScale;
      float softShadow() {
        #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0 && defined(SHADOWMAP_TYPE_PCF)
          vec3 at = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w;
          float away = length(max(vec2(0.0), max(caseLow - vGround, vGround - caseHigh))), phi = interleavedGradientNoise(gl_FragCoord.xy) * PI2, sum = 0.0;
          vec2 reach = (0.0012 + away * 0.17) * shadowScale;
          #pragma unroll_loop_start
          for ( int i = 0; i < 16; i ++ ) {
            sum += texture(directionalShadowMap[0], vec3(at.xy + vogelDiskSample(UNROLLED_LOOP_INDEX, 16, phi) * reach, at.z + directionalLightShadows[0].shadowBias));
          }
          #pragma unroll_loop_end
          // Written out by three.js: some drivers warn of a look-up inside a loop. Nothing throws a shadow from outside the lamp's view.
          return at.x < 0.0 || at.x > 1.0 || at.y < 0.0 || at.y > 1.0 || at.z > 1.0 ? 1.0 : sum / 16.0;
        #else
          return getShadowMask();
        #endif
      }
      void main() {`).replace('( 1.0 - getShadowMask() )', '( 1.0 - softShadow() )')
  }
  return place
}
