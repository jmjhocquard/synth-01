import { readFileSync } from 'node:fs'
import { NodeIO, type Node } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import { expect, it } from 'vitest'
import { spec } from '../../scripts/export-spec.ts'
import { controls } from '../../scripts/write-controls.ts'
import { INPUTS, MODULES, OUTPUTS, PARAMS } from '../../src/spec/instrument.ts'
import { type LayerId, lifted } from '../../src/three/model.ts'
import { METER_DB, METER_MARKS, lampAt, split } from '../../src/ui/display.ts'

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
  // The two walls, inner and outer face, and their upper edges. The folded front of the lid hangs outside the front wall, everything else stands inside.
  const REAR = 267.0, FRONT = -132.2, OUTSIDE = -133.8, RIM = 65.9, LIP = 32.9
  for (const n of layers) {
    const id = n.getName().slice(6) as LayerId
    if (id === 'chassis') continue
    const all = corners(n)
    for (let f = 0; f <= 1.0001; f += 0.05) {
      const [, y, z] = lifted(id, f)
      if (all.some(([b, h]) => (b + y * 1000 > REAR && h + z * 1000 < RIM) || (h + z * 1000 < LIP && (b > OUTSIDE ? b + y * 1000 < FRONT : b + y * 1000 > OUTSIDE)))) out.push(`${id} at ${f.toFixed(2)}`)
    }
  }
  expect(out).toEqual([])
})
it('fingers fit between knobs, jacks and faders', () => {
  const skirt = (kind: string) => (kind === 'knobL' ? 12.3 : 5.9)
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
  expect(used).toEqual(expect.arrayContaining(['Shell', 'Ink']))
})
it('the output meter lights where its printed marks say', () => {
  expect(METER_MARKS).toHaveLength(4)
  for (const db of METER_MARKS) expect(METER_DB).toContain(db)
  expect([...METER_DB].sort((a, b) => a - b)).toEqual(METER_DB)
  // A mark takes its height from the lamp that lights at its level, and a louder lamp stands higher.
  for (const [i, db] of METER_DB.entries()) if (i) expect(lampAt(db)).toBeLessThan(lampAt(METER_DB[i - 1]))
})
it('the glass shows a value as figures and its unit, and leaves words alone', () => {
  expect(['900 Hz', '12.5 kHz', '-12 st', '+3.5 ct', '45%', '20 /s', '1/8', 'Low pass', '112.0 BPM'].map(split)).toEqual([['900', 'Hz'], ['12.5', 'kHz'], ['-12', 'st'], ['+3.5', 'ct'], ['45', '%'], ['20', '/s'], ['1/8', ''], ['Low pass', ''], ['112.0', 'BPM']])
})
