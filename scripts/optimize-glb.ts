/**
 * Finishes the Blender export for the web: blender/scripts/build/synth01.raw.glb -> public/models/synth01.glb.
 * Run with `node scripts/optimize-glb.ts`.
 *
 * Two rules keep the naming contract intact:
 *  - Positions stay FLOAT. glTF-Transform's position quantisation writes a scale and offset into the
 *    node that owns the mesh, which would move every control's pivot. Positions are snapped to a
 *    fine grid instead, which meshopt then packs almost as well.
 *  - Blender exports with node frames exactly as authored (local +Z out of the surface, +Y away from
 *    the player). Only the root, SYNTH01, is turned to make the file Y-up as glTF requires.
 */
import { statSync } from 'node:fs'
import { NodeIO, type Primitive } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'
import { dedup, prune, quantize, reorder } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

const src = new URL('../blender/scripts/build/synth01.raw.glb', import.meta.url).pathname
const dst = new URL('../public/models/synth01.glb', import.meta.url).pathname
const GRID = 2 ** 18 // steps per metre: 0.004 mm

await MeshoptEncoder.ready
await MeshoptDecoder.ready
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })

const doc = await io.read(src)
const root = doc.getRoot()
const before = snapshot()

let moved = 0
for (const mesh of root.listMeshes())
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION')
    const a = pos?.getArray()
    if (pos && a) pos.setArray(Float32Array.from(a, (v) => Math.round(v * GRID) / GRID))
    // Undersides and inner walls have no occlusion of their own and share one point of the atlas (OPEN in atlas.py).
    // The bake darkens that very spot, so they are moved to clean white beside it.
    const uv = prim.getAttribute('TEXCOORD_0'), at = [0, 0]
    if (uv && ['Cream', 'CreamDark', 'Graphite'].includes(prim.getMaterial()?.getName() ?? ''))
      for (let i = 0; i < uv.getCount(); i++) { uv.getElement(i, at); if (Math.hypot(at[0] - 0.985, at[1] - 0.5) < 1e-3) { uv.setElement(i, [0.985, 0.45]); moved++ } }
  }

await doc.transform(
  dedup({ keepUniqueNames: true }),
  prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }),
  reorder({ encoder: MeshoptEncoder, target: 'size' }),
  quantize({ pattern: /^TEXCOORD_0$/, quantizeTexcoord: 14 }),
)

const drift = compare(before, snapshot())
const main = root.listNodes().find((n) => n.getName() === 'SYNTH01')
if (!main) throw new Error('SYNTH01 root missing')
main.setRotation([-Math.SQRT1_2, 0, 0, Math.SQRT1_2])
root.getAsset().copyright = '2026 jmjhocquard, SYNTH-01, CC BY 4.0, https://creativecommons.org/licenses/by/4.0/'
root.getAsset().generator = 'SYNTH-01 build (Blender 5.3.1, glTF-Transform 4.5.1)'

doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER })
await io.write(dst, doc)

const tri = (p: Primitive) => (p.getIndices()?.getCount() ?? p.getAttribute('POSITION')?.getCount() ?? 0) / 3
let rendered = 0
let prims = 0
let unique = 0
for (const m of root.listMeshes()) {
  const t = m.listPrimitives().reduce((s, p) => s + tri(p), 0)
  unique += t
  prims += m.listPrimitives().length
  rendered += t * m.listParents().filter((p) => p.propertyType === 'Node').length
}
console.log(
  JSON.stringify(
    {
      bytes: statSync(dst).size, rawBytes: statSync(src).size, nodes: root.listNodes().length, meshes: root.listMeshes().length,
      primitives: prims, uniqueTriangles: unique, renderedTriangles: rendered, materials: root.listMaterials().map((m) => m.getName()),
      textures: root.listTextures().map((t) => `${t.getName()} ${t.getMimeType()} ${t.getSize()?.join('x')} ${t.getImage()?.byteLength}`), worstNodeDriftMm: drift, verticesMovedToWhite: moved,
    },
    null,
    1,
  ),
)

function snapshot() {
  return new Map(root.listNodes().map((n) => [n.getName(), [...n.getWorldMatrix()]]))
}
function compare(a: Map<string, number[]>, b: Map<string, number[]>) {
  let worst = 0
  if (a.size !== b.size) throw new Error(`node count changed ${a.size} -> ${b.size}`)
  for (const [name, m] of a) {
    const q = b.get(name)
    if (!q) throw new Error(`node lost: ${name}`)
    for (let i = 0; i < 16; i++) worst = Math.max(worst, Math.abs((m[i] ?? 0) - (q[i] ?? 0)) * (i > 11 ? 1000 : 1))
  }
  if (worst > 1e-6) throw new Error(`node transforms moved by ${worst}`)
  return worst
}
