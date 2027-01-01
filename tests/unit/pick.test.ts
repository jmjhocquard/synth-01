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
const K = DECK.keys, OFF: Record<number, number> = { 1: 0, 3: 0, 6: 0, 8: 0, 10: 0 }, WHITE = 4.6, BLACK = 6.2
describe.each(cams.map((c, i) => [i, c] as const))('picking from view %i', (_, c) => {
  it('every key plays its own note', () => {
    let w = 0
    for (let i = 0; i < K.count; i++) {
      const note = K.first + i, off = OFF[note % 12]
      if (off === undefined) for (const y of [2, 22, 36, 56]) expect(at(deck, K.x + (w + 0.5) * K.whitePitch, K.y + y, WHITE, c), `white ${note}`).toMatchObject({ kind: 'key', note })
      else for (const y of [2, 20, 39]) for (const x of [-9, 0, 9]) expect(at(deck, K.x + w * K.whitePitch + off + x, K.y + K.depth - K.blackL + y, BLACK, c), `black ${note}`).toMatchObject({ kind: 'key', note })
      if (off === undefined) w++
    }
  })
  it('no finger falls between two keys: the joints and the open bed play the natural beside them', () => {
    const naturals = Array.from({ length: K.count }, (_, i) => K.first + i).filter((n) => OFF[n % 12] === undefined), bed = -1, width = naturals.length * K.whitePitch
    for (let x = 0.3; x < width; x += 1.13) for (let y = 1; y < K.depth; y += 3) {
      const w = Math.floor(x / K.whitePitch), hit = at(deck, K.x + x, K.y + y, y <= K.whiteL ? WHITE : bed, c)
      expect(hit?.kind, `${x} ${y}`).toBe('key')
      if (hit?.kind !== 'key') continue
      // In front its own natural. Behind, from the open bed, one of its neighbours at most: a sharp can stand before it.
      if (y < K.whiteL) expect(hit.note, `${x} ${y}`).toBe(naturals[w])
      else expect(Math.abs(hit.note - naturals[w]), `${x} ${y}`).toBeLessThanOrEqual(2)
    }
    // The gap behind E and B, in the middle between two sharps, with nothing over it.
    for (const [i, n] of naturals.entries()) if ((n % 12 === 4 || n % 12 === 11) && i + 1 < naturals.length) for (const d of [-2, 2]) expect(at(deck, K.x + (i + 1) * K.whitePitch + d, K.y + K.depth - 12, bed, c)).toMatchObject({ note: d < 0 ? n : n + 1 })
  })
  it('in both rows the front of a cap plays louder than its back', () => {
    const hard = (x: number, y: number, z: number) => { const h = at(deck, K.x + x, K.y + y, z, c); return h?.kind === 'key' ? h.force : Number.NaN }
    for (const [x, y0, l, z] of [[K.whitePitch / 2, 0, K.whiteL, WHITE], [K.whitePitch, K.depth - K.blackL, K.blackL, BLACK]] as const) {
      expect(hard(x, y0 + 2, z)).toBeGreaterThan(0.95)
      expect(hard(x, y0 + l - 2, z)).toBeLessThan(0.5)
    }
  })
  it('every control and jack answers at its own place', () => {
    const top = { knob: 9, knobL: 11, selector: 7.2, fader: 7, switch: 3.2, button: 2.4 } as Record<string, number>
    for (const p of PARAMS) expect(at(panel, p.x, p.y, top[p.kind]!, c), p.id).toEqual({ kind: 'param', id: p.id })
    for (const p of [...INPUTS, ...OUTPUTS]) expect(at(panel, p.x, p.y, 2, c), p.id).toMatchObject({ kind: 'jack', dir: p.dir, id: p.id })
  })
  it('every step and deck button answers', () => {
    for (let i = 0; i < DECK.steps.count; i++) expect(at(deck, DECK.steps.x + i * DECK.steps.pitch, DECK.steps.y, 2.6, c)).toEqual({ kind: 'step', index: i })
    for (const b of DECK.buttons) {
      const hit = at(deck, b.x, b.y, 2.6, c)
      // A black key can really stand before the middle of a page button. Its rear half is free then.
      if (hit?.kind === 'key') expect(OFF[hit.note % 12]).toBeDefined()
      expect(hit?.kind === 'key' ? at(deck, b.x, b.y + 3.4, 2.6, c) : hit, b.id).toEqual({ kind: 'deck', id: b.id })
    }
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
        expect(at(deck, x, K.y + 20, WHITE, c), `white ${note} top`).toMatchObject({ kind: 'key', note })
        for (const z of [0.5, 4]) expect(at(deck, x, K.y, z, c), `white ${note} front`).toMatchObject({ kind: 'key', note })
      } else for (const z of [5, 6]) expect(at(deck, K.x + w * K.whitePitch + off, K.y + K.depth - K.blackL, z, c), `black ${note} front`).toMatchObject({ kind: 'key', note })
    }
  })
  it('controls and steps still answer', () => {
    for (const p of PARAMS.filter((q) => q.kind.startsWith('knob'))) expect(at(panel, p.x, p.y, p.kind === 'knobL' ? 11 : 9, c), p.id).toEqual({ kind: 'param', id: p.id })
    for (let i = 0; i < DECK.steps.count; i++) {
      const hit = at(deck, DECK.steps.x + i * DECK.steps.pitch, DECK.steps.y, 2.6, c)
      // This low, a key can really stand in front of a step button: then the line of sight has to run below its top where it ends.
      if (hit?.kind === 'key') {
        const eye = deck.worldToLocal(c.position.clone()).multiplyScalar(1000), k = (K.y + K.depth - DECK.steps.y) / (eye.y - DECK.steps.y)
        expect(2.6 + (eye.z - 2.6) * k).toBeLessThan(OFF[hit.note % 12] === undefined ? WHITE : BLACK)
      }
      else expect(hit).toEqual({ kind: 'step', index: i })
    }
  })
})
it('nothing on the front answers through the back of the case', () => {
  const c = new PerspectiveCamera(35, 1.4, 0.01, 10)
  c.position.set(0.32, 0.12, -1.2)
  c.lookAt(0.32, 0.05, -0.2)
  c.updateMatrixWorld()
  for (let x = -0.9; x <= 0.9; x += 0.1) for (let y = -0.9; y <= 0.9; y += 0.1) expect(pick(panel, deck, c, x, y)).toBeNull()
})
it('from behind and above, what stands on the panel answers and nothing answers through it', () => {
  const c = new PerspectiveCamera(35, 1.4, 0.01, 10)
  c.position.set(0.32, 0.5, -1)
  c.lookAt(0.32, 0.05, -0.3)
  c.updateMatrixWorld()
  for (const j of [...INPUTS, ...OUTPUTS]) expect(at(panel, j.x, j.y, 2, c), j.id).toMatchObject({ kind: 'jack', dir: j.dir, id: j.id })
  for (let x = 4; x < BODY.panel.w; x += 9) for (let y = 4; y < BODY.panel.h; y += 9) expect(at(panel, x, y, 0, c)?.kind ?? '', `${x} ${y}`).not.toMatch(/key|step|deck|wheel/)
})
