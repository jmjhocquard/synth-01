import { Object3D, PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { BODY, DECK, INPUTS, OUTPUTS, PARAMS } from '../../src/spec/instrument.ts'
import { pick } from '../../src/three/pick.ts'

/** The two surfaces side by side with their real tilt, seen from the front and from both sides. */
const panel = new Object3D(), deck = new Object3D()
deck.rotation.x = -Math.PI / 2
panel.rotation.x = -Math.PI / 2 + (BODY.panel.rakeDeg * Math.PI) / 180
panel.position.set(0, 0.02, -0.25)
for (const o of [panel, deck]) o.updateMatrixWorld()
const cams = [[0.32, 0.9, 0.9], [-0.2, 0.9, 0.8], [0.8, 0.9, 0.7]].map((at) => {
  const c = new PerspectiveCamera(35, 1.4, 0.01, 10)
  c.position.fromArray(at)
  c.lookAt(0.32, 0, -0.15)
  c.updateMatrixWorld()
  return c
})
const at = (s: Object3D, x: number, y: number, z: number, c: PerspectiveCamera) => {
  const v = new Vector3(x / 1000, y / 1000, z / 1000).applyMatrix4(s.matrixWorld).project(c)
  return pick(panel, deck, c, v.x, v.y)
}
const K = DECK.keys, OFF: Record<number, number> = { 1: -2, 3: 2, 6: -2, 8: 0, 10: 2 }
describe.each(cams.map((c, i) => [i, c] as const))('picking from view %i', (_, c) => {
  it('every key plays its own note', () => {
    let w = 0
    for (let i = 0; i < K.count; i++) {
      const note = K.first + i, off = OFF[note % 12]
      if (off === undefined) for (const y of [6, 22, 36]) expect(at(deck, K.x + (w + 0.5) * K.whitePitch, K.y + y, 6.2, c), `white ${note}`).toMatchObject({ kind: 'key', note })
      else for (const y of [6, 40, 76]) expect(at(deck, K.x + w * K.whitePitch + off, K.y + K.whiteL - K.blackL + y, 16.2, c), `black ${note}`).toMatchObject({ kind: 'key', note })
      if (off === undefined) w++
    }
  })
  it('every control and jack answers at its own place', () => {
    const top = { knob: 10, knobL: 13, selector: 9, fader: 8, switch: 8, button: 2.4 } as Record<string, number>
    for (const p of PARAMS) expect(at(panel, p.x, p.y, top[p.kind]!, c), p.id).toEqual({ kind: 'param', id: p.id })
    for (const p of [...INPUTS, ...OUTPUTS]) expect(at(panel, p.x, p.y, 2.2, c), p.id).toMatchObject({ kind: 'jack', id: p.id })
  })
  it('every step and deck button answers', () => {
    for (let i = 0; i < DECK.steps.count; i++) expect(at(deck, DECK.steps.x + i * DECK.steps.pitch, DECK.steps.y, 2.2, c)).toEqual({ kind: 'step', index: i })
    for (const b of DECK.buttons) expect(at(deck, b.x, b.y, 2.1, c)).toEqual({ kind: 'deck', id: b.id })
  })
})

/** From a chair in front of the table the camera looks almost along the keys, so mostly their fronts show. */
describe.each([['low, in front', [0.32, 0.16, 0.8]], ['lower, from the left', [-0.1, 0.12, 0.7]], ['low, from the right', [0.75, 0.2, 0.6]]] as const)('picking from %s', (_, from) => {
  const c = new PerspectiveCamera(35, 1.4, 0.01, 10)
  c.position.fromArray(from)
  c.lookAt(0.32, 0.02, -0.12)
  c.updateMatrixWorld()
  it('the tops and fronts of the keys play, never the panel behind them', () => {
    let w = 0
    for (let i = 0; i < K.count; i++) {
      const note = K.first + i, off = OFF[note % 12]
      if (off === undefined) {
        const x = K.x + (w++ + 0.5) * K.whitePitch
        expect(at(deck, x, K.y + 20, 6.2, c), `white ${note} top`).toMatchObject({ kind: 'key', note })
        for (const z of [1, 5]) expect(at(deck, x, K.y, z, c), `white ${note} front`).toMatchObject({ kind: 'key', note })
      } else for (const z of [8, 14]) expect(at(deck, K.x + w * K.whitePitch + off, K.y + K.whiteL - K.blackL, z, c), `black ${note} front`).toMatchObject({ kind: 'key', note })
    }
  })
  it('controls and steps still answer', () => {
    for (const p of PARAMS.filter((q) => q.kind.startsWith('knob'))) expect(at(panel, p.x, p.y, p.kind === 'knobL' ? 13 : 10, c), p.id).toEqual({ kind: 'param', id: p.id })
    for (let i = 0; i < DECK.steps.count; i++) {
      const hit = at(deck, DECK.steps.x + i * DECK.steps.pitch, DECK.steps.y, 2.2, c)
      // This low, a black key can really stand in front of a step button.
      if (hit?.kind === 'key') expect(OFF[hit.note % 12]).toBeDefined()
      else expect(hit).toEqual({ kind: 'step', index: i })
    }
  })
})
it('nothing on the front answers through the back of the case', () => {
  const c = new PerspectiveCamera(35, 1.4, 0.01, 10)
  c.position.set(0.32, 0.4, -1.2)
  c.lookAt(0.32, 0.05, -0.2)
  c.updateMatrixWorld()
  for (let x = -0.9; x <= 0.9; x += 0.1) for (let y = -0.9; y <= 0.9; y += 0.1) expect(pick(panel, deck, c, x, y)).toBeNull()
})
