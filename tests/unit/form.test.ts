import { Object3D, PerspectiveCamera, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { newProject } from '../../src/project/schema.ts'
import { BODY, DECK } from '../../src/spec/instrument.ts'
import { padNotes } from '../../src/three/form.ts'
import { PADS, pick, pickKey } from '../../src/three/pick.ts'

const panel = new Object3D(), deck = new Object3D(), cam = new PerspectiveCamera(35, 1.4, 0.01, 10)
deck.rotation.x = -Math.PI / 2
panel.rotation.x = -Math.PI / 2 + (BODY.panel.rakeDeg * Math.PI) / 180
panel.position.set(0, 0.02, -0.25)
cam.position.set(0.32, 0.9, 0.9)
cam.lookAt(0.32, 0, -0.15)
for (const o of [panel, deck, cam]) o.updateMatrixWorld()
const at = (x: number, y: number, z: number, pads?: readonly number[]) => {
  const v = new Vector3(x / 1000, y / 1000, z / 1000).applyMatrix4(deck.matrixWorld).project(cam)
  return [pick(panel, deck, cam, v.x, v.y, 0, pads), pickKey(deck, cam, v.x, v.y, pads)]
}
const plain = () => ({ project: newProject(), focus: 0, octave: 0 })

it('every pad plays its own note, harder nearer the front', () => {
  const notes = padNotes(plain())
  PADS.forEach((p, i) => {
    for (const h of at(p.x, p.y, p.top, notes)) expect(h).toMatchObject({ kind: 'key', note: notes[i] })
    const [soft, hard] = [p.y + 15, p.y - 15].map((y) => at(p.x, y, p.top, notes)[1])
    expect(hard?.kind === 'key' && soft?.kind === 'key' && hard.force > soft.force).toBe(true)
  })
})
it('steps and machine keys answer as before, and between the pads nothing plays', () => {
  const notes = padNotes(plain()), q = DECK.pads
  expect(at(DECK.steps.x, DECK.steps.y, 2.6, notes)[0]).toEqual({ kind: 'step', index: 0 })
  expect(at(DECK.buttons[0].x, DECK.buttons[0].y, 4.4, notes)[0]).toMatchObject({ kind: 'deck', id: 'play' })
  expect(at(q.x + q.pitchX / 2, q.y, 0, notes)[1]).toBeNull()
})
it('the notes go up by the scale and follow key and octave, as on the page', () => {
  const s = plain()
  s.project.key = 2
  s.project.scale = 'major'
  expect(padNotes(s).slice(0, 8)).toEqual([50, 52, 54, 55, 57, 59, 61, 62])
  expect(padNotes({ ...s, octave: 1 })[0]).toBe(62)
})
it('a kit puts its twelve drums six across, and every drum has a pad', () => {
  const s = plain()
  Object.assign(s.project.parts[0].params, { 'mixer.sampler': 1, 'sampler.sample': 4 })
  const n = padNotes(s)
  expect([n.slice(0, 6), n.slice(8, 14)]).toEqual([[60, 61, 62, 63, 64, 65], [66, 67, 68, 69, 70, 71]])
  expect(new Set(n).size).toBe(12)
})
it('a note past the range of MIDI has no pad', () => {
  const p = PADS[15]
  expect(at(p.x, p.y, p.top, Array(16).fill(130))[1]).toBeNull()
})
