/** What an independent review found in the sound engine before 2.4: a click with the other DRIVE, and a song that depended on the silence before it. */
import { expect, it } from 'vitest'
import type { Project } from '../../src/project/schema.ts'
import { note, pattern, wire } from './rigs.ts'
import { PLAIN, db, peak, rig, run } from './util.ts'

const step = (x: Float32Array) => { let m = 0; for (let i = 1; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - x[i - 1])); return m }
const DRIVEN = { ...PLAIN, 'oscA.wave': 0, 'control.mode': 2, 'drive.on': 1, 'drive.amount': 0.5, 'drive.mix': 1, 'master.volume': 0.6 }

it.each([true, false])('the other DRIVE takes over under a note without a click (to the new one: %s)', (fine) => {
  let score!: Project
  const r = rig((p) => { if (!fine) p.fine = true; score = p }, DRIVEN)
  r.liveOn(0, 48, 1); run(r, 0.4)
  const calm = step(run(r, 0.3).l), next = structuredClone(score)
  if (fine) next.fine = true; else delete next.fine
  r.setArrangement(next)
  expect(step(run(r, 0.3).l)).toBeLessThan(calm * 1.6)
  expect(r.parts[0]).toMatchObject({ nextFine: false, drive: { fine } })
  // And back within the same moment, before the fade is over.
  r.setArrangement(score); r.setArrangement(next)
  expect(step(run(r, 0.3).l)).toBeLessThan(calm * 1.6)
  expect(peak(run(r, 0.2).l)).toBeGreaterThan(0.01)
})
it.each([true, false])('a project with the other DRIVE is opened over a ringing sound without a click (to the new one: %s)', (fine) => {
  // Whether it would click depends on where in its wave the sound is, so at several places.
  for (let at = 0; at < 8; at++) {
    let score!: Project
    const r = rig((p) => { if (!fine) p.fine = true; score = p }, DRIVEN)
    r.liveOn(0, 48, 1); run(r, 0.4 + at * 0.003)
    const calm = step(run(r, 0.3).l), next = structuredClone(score)
    if (fine) next.fine = true; else delete next.fine
    r.panic(); r.setScore(next, true)
    const last = r.L[r.L.length - 1]
    const x = run(r, 0.1).l
    expect(Math.max(step(x), Math.abs(x[0] - last))).toBeLessThan(calm * 1.6)
  }
})
it('a song sounds the same however long it was silent before Play', () => {
  const make = () => rig((p) => {
    p.parts = [p.parts[0]]
    // The filter moves with a free LFO, and the instrument enters after 8 s.
    p.parts[0].cables = wire('lfo1.out>filter.cv*0.6')
    pattern(64, [note(33, 8, 48)], 60)(p)
  }, { ...PLAIN, 'filter.cutoff': 900, 'lfo1.sync': 0, 'lfo1.rate': 0.37, 'lfo1.shape': 1 })
  const a = make(), b = make()
  run(b, 3)
  a.play(0); b.play(0)
  const x = run(a, 9.5).l, y = run(b, 9.5).l
  expect(peak(x)).toBeGreaterThan(0.01)
  expect(db(peak(x.map((v, i) => v - y[i])) / peak(x))).toBeLessThan(-120)
})
