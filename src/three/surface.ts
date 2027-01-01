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
/** A material of the file that is made of something else in some places: its new name, the old one, where, how rough. As `SPLIT` in blender/scripts/synth01/spec.py. */
export const SPLIT: readonly (readonly [string, string, RegExp, number])[] = [
  ['InkShell', 'Ink', /^static\.(chassis|deck)$/, 0.6], ['InkKey', 'Ink', /^key:/, 0.6], ['KeyBlack', 'Dark', /^key:/, 0.62], ['KeyBed', 'Dark', /^static\.keybed$/, 0.85], ['Rubber', 'Dark', /^wheel:/, 0.8],
]

/** By material of the model. Case and plates are brushed metal and have maps of their own, see `brushed`. */
export const MAKES: Readonly<Record<string, Make>> = {
  Dark: { tile: 0.014, fine: 0.1, deep: 0.000004, broad: 0.07 },
  Raised: { tile: 0.014, fine: 0.12, deep: 0.000004, broad: 0.12 },
  Yellow: { tile: 0.014, fine: 0.12, deep: 0.000004, broad: 0.12 },
  Cap: { tile: 0.014, fine: 0.12, deep: 0.000004, broad: 0.12 },
  Red: { tile: 0.014, fine: 0.12, deep: 0.000004, broad: 0.12 },
  KeyBlack: { tile: 0.014, fine: 0.1, deep: 0.000004, broad: 0.07 },
  Rubber: { tile: 0.014, fine: 0.14, deep: 0.000016, broad: 0.1 },
  KeyWhite: { tile: 0.05, fine: 0.05, deep: 0.000012, broad: 0.18 },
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

/**
 * Brushed, anodised metal. The model brings the colour, the lines of the brush and their relief; `room.ts` the room as such a metal sees it.
 * Here the lines are laid on a second time, four times as large and fainter, or from the distance of the whole panel nothing would be left
 * of them. And what stands on the plate keeps some of the room from it: a shadow falls on a reflection as well.
 */
export function brushed(m: MeshStandardMaterial) {
  // On the dark sheets an edge that bright would be a drawn line.
  const own = { edgeLight: { value: m.name === 'Graphite' ? 0.3 : 1 }, slots: { value: m.name === 'Plate' ? 1 : 0 } }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFace; varying float vDeep;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = normal; vDeep = -position.z;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFace; varying float vDeep; uniform float edgeLight, slots;')
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float lines = texture2D(map, vMapUv).g * ${(1 / TONE).toFixed(4)}, far = texture2D(map, vMapUv * vec2(0.19, 0.27) + 0.37).g * ${(1 / TONE).toFixed(4)};
      // On a dark finish the clear layer evens the lines out, so they are cut a little deeper there. Measured against the strokes of the page.
      float cut = mix(1.2, 0.9, smoothstep(0.0, 0.25, diffuse.g));
      diffuseColor.rgb = (diffuseColor.rgb * ${(1 / TONE).toFixed(4)} + metalness * ${COAT} * pow(lines, cut)) * pow(far, cut);`)
      // The edges are cut after the brushing: bright, smooth, without lines and with little of the dye. Every sheet lies square in its
      // own part, so what looks anywhere between is an edge.
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      vec3 square = abs(normalize(vFace));
      float cutEdge = edgeLight * smoothstep(0.03, 0.12, 1.0 - max(square.x, max(square.y, square.z)));
      normal = normalize(mix(normal, nonPerturbedNormal, cutEdge));
      roughnessFactor = mix(roughnessFactor, 0.2, cutEdge);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuse + ${(2 * COAT).toFixed(2)}, cutEdge);
      // The face of the plates is at height 0. Little of the studio comes down into a slot, or to the foot of a plate.
      diffuseColor.rgb *= mix(1.0, 0.1, slots * smoothstep(0.0002, 0.001, vDeep));`)
      // Seen along its surface every metal would turn white; at the rim of a part that is a row of sparks.
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
      material.specularF90 *= smoothstep(0.0, 0.2, dot(normal, normalize(vViewPosition)));`)
      // The boxes of the studio light the metal, the lamp only leads: alone it would burn the plate white on its side.
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.directSpecular *= ${LAMP.toFixed(2)};`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
      #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
        // What is turned away from the lamp is not in the shadow of anything.
        radiance *= mix(1.0, mix(${SHADED.toFixed(2)}, 1.0, directLight.color.g / max(1e-4, directionalLights[0].color.g)), smoothstep(0.0, 0.3, dot(geometryNormal, directionalLights[0].direction)));
      #endif`)
  }
  m.customProgramCacheKey = () => 'brushed'
}
/** The clear layer on anodised metal reflects this much of everything, whatever the dye below. The tone curve counts on it. */
const COAT = 0.046
/** Mean of the map of the brushing, in light. */
const TONE = 0.827
/** How much of the lamp shines back from the metal. */
const LAMP = 0.5
/** What is left of a reflection in full shadow. */
const SHADED = 0.5

/**
 * Print is a shape a third of a millimetre wide, so from far it is thinner than a pixel and would sparkle as the camera moves. The model says
 * in its UVs how high each letter is and what it is for (`ink` in blender/scripts/synth01/kit.py). Here each piece fades while it is still
 * wider than a pixel: marks and names go altogether below some six pixels of the picture as it is drawn, the smallest first, a wire of the bay is faint from near as well, and
 * the names of stages and modules stay. What is left from far are forms, colours and the line.
 */
export function printed(m: MeshStandardMaterial) {
  m.transparent = true
  m.depthWrite = false
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot; varying vec2 vPrint;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position; vPrint = vec2(uv.x * 0.016, 1.0 - uv.y);')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot; varying vec2 vPrint;').replace('#include <opaque_fragment>', `
      // Height of the letter in pixels, across the side that is seen shortest.
      float tall = vPrint.x / max(1e-7, max(length(dFdx(vSpot)), length(dFdy(vSpot))));
      diffuseColor.a *= vPrint.y > 0.8 ? 1.0 : vPrint.y > 0.4 ? smoothstep(4.6, 5.8, tall) : vPrint.y > 0.15 ? 0.4 * smoothstep(3.0, 7.0, tall) : smoothstep(4.4, 5.8, tall);
      #include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => 'printed'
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
