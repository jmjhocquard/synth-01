import { readFileSync } from 'node:fs'
import { NodeIO, type Node } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import { expect, it } from 'vitest'
import { spec } from '../../scripts/export-spec.ts'
import { controls } from '../../scripts/write-controls.ts'
import { INPUTS, MODULES, OUTPUTS, PARAMS } from '../../src/spec/instrument.ts'
import { type LayerId, METER_DB, lifted } from '../../src/three/model.ts'

const read = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8')
it('the 3D model is built from the list of controls as it is now', () => expect(read('blender/instrument.json')).toBe(spec()))
it('docs/CONTROLS.md is up to date', () => expect(read('docs/CONTROLS.md')).toBe(controls()))
it('the finished model holds every control and jack, and none that does nothing', () => {
  const glb = readFileSync(new URL('../../public/models/synth01.glb', import.meta.url)), json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()) as { nodes: { name?: string }[] }
  const got = json.nodes.map((n) => n.name ?? '').filter((n) => /^(ctl|jack):/.test(n)).sort()
  expect(got).toEqual(MODULES.flatMap((m) => [...m.params.map((p) => `ctl:${p.id}`), ...m.inputs.map((j) => `jack:in:${j.id}`), ...m.outputs.map((j) => `jack:out:${j.id}`)]).sort())
})
it('no layer goes through the walls of the case while the instrument is taken apart', async () => {
  await MeshoptDecoder.ready
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
  const doc = await io.read(new URL('../../public/models/synth01.glb', import.meta.url).pathname)
  /** Depth and height of every corner of a layer, mm: the instrument looks the same from the left as from the right here. */
  const corners = (top: Node) => {
    const all: [number, number][] = [], v = [0, 0, 0]
    top.traverse((n) => {
      const m = n.getWorldMatrix()
      for (const p of n.getMesh()?.listPrimitives() ?? []) {
        const a = p.getAttribute('POSITION')!
        for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); all.push([-1000 * (m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]), 1000 * (m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13])]) }
      }
    })
    return all
  }
  const layers = doc.getRoot().listNodes().filter((n) => n.getName().startsWith('layer:')), out: string[] = []
  expect(layers).toHaveLength(7)
  const REAR = 234, FRONT = -210.5, RIM = 200, LIP = 40
  for (const n of layers) {
    const id = n.getName().slice(6) as LayerId
    if (id === 'chassis') continue
    const all = corners(n)
    for (let f = 0; f <= 1.0001; f += 0.05) {
      const [, y, z] = lifted(id, f)
      if (all.some(([b, h]) => (b + y * 1000 > REAR && h + z * 1000 < RIM) || (b + y * 1000 < FRONT && h + z * 1000 < LIP))) out.push(`${id} at ${f.toFixed(2)}`)
    }
  }
  expect(out).toEqual([])
})
it('fingers fit between knobs, jacks and faders', () => {
  const skirt = (kind: string) => (kind === 'knobL' ? 11 : 6)
  const least = <T extends { x: number; y: number }>(all: T[], gap: (d: number, a: T, b: T) => number) => Math.min(...all.flatMap((a, i) => all.slice(i + 1).map((b) => gap(Math.hypot(a.x - b.x, a.y - b.y), a, b))))
  const turned = PARAMS.filter((p) => ['knob', 'knobL', 'selector'].includes(p.kind)), jacks = [...INPUTS, ...OUTPUTS]
  expect(least(turned, (d, a, b) => d - skirt(a.kind) - skirt(b.kind))).toBeGreaterThanOrEqual(9)
  expect(least(jacks, (d) => d)).toBeGreaterThan(15)
  expect(least(PARAMS.filter((p) => p.kind === 'fader'), (d) => d)).toBeGreaterThanOrEqual(13.5)
  expect(Math.min(...turned.flatMap((p) => jacks.map((j) => Math.hypot(p.x - j.x, p.y - j.y) - skirt(p.kind) - 3.9)))).toBeGreaterThan(16)
})
it('the case is painted and lettered in materials the skins can colour', () => {
  const glb = readFileSync(new URL('../../public/models/synth01.glb', import.meta.url)), json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()) as { nodes: { name?: string; mesh?: number }[]; meshes: { primitives: { material: number }[] }[]; materials: { name: string }[] }
  const used = json.meshes[json.nodes.find((n) => n.name === 'static.chassis')!.mesh!].primitives.map((p) => json.materials[p.material].name)
  expect(used).toEqual(expect.arrayContaining(['Cream', 'PrintDark']))
})
it('the output meter lights where its printed marks say', () => {
  const marks = [...readFileSync('blender/scripts/synth01/layout.py', 'utf8').matchAll(/\((\d+), '(-?\d+)'\)/g)].map((m) => [Number(m[1]), Number(m[2])])
  expect(marks).toHaveLength(4)
  for (const [lamp, db] of marks) expect(METER_DB[lamp]).toBe(db)
  expect([...METER_DB].sort((a, b) => a - b)).toEqual(METER_DB)
})
