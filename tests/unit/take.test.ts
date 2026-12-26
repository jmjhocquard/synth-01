/** Findings of the review of recording, Undo and MIDI in: each of these went wrong before. */
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TELE } from '../../src/audio/protocol.ts'

const wire = vi.hoisted(() => ({ tele: new Float32Array(300), hear: [] as (() => void)[], sent: [] as { t: string; value?: number }[], host: {} as { onEnded: () => void } }))
vi.mock('../../src/audio/host.ts', () => {
  wire.host = { state: 'running', tele: wire.tele, position: () => wire.tele[0], configure() {}, sample: async () => null, watch: () => () => {}, onTele: (f: () => void) => { wire.hear.push(f); return () => {} }, hush() {}, onEnded() {}, onPreviewed() {}, start: async () => true, heard: async () => true, send: (m: { t: string }) => void wire.sent.push(m) } as never
  return { FIREFOX: false, host: wire.host }
})
vi.stubGlobal('window', globalThis)
vi.stubGlobal('addEventListener', () => {})
vi.stubGlobal('document', { addEventListener() {}, visibilityState: 'visible' })
const E = await import('../../src/state/engine.ts'), S = await import('../../src/state/store.ts'), { newPart, newProject } = await import('../../src/project/schema.ts')
const { db } = await import('../../src/state/db.ts'), { doubled } = await import('../../src/music/phrase.ts'), { fromMidi } = await import('../../src/project/frommidi.ts'), M = await import('../../src/input/midi.ts')
const { state } = S
E.boot(() => newProject('I'))
await vi.waitFor(() => { if (state().loads < 1) throw new Error('not yet') })

/** The audio thread reports where the song is. */
const at = (pos: number) => { wire.tele[TELE.playing] = 1; wire.tele[TELE.pos] = pos; for (const f of wire.hear) f() }
const note = (id: number, start: number, pitch: number) => ({ id, start, length: 1, pitch, velocity: 0.8, accent: false, probability: 1 })
const key = (from: number, to: number, pitch: number) => { at(from); E.noteOn('kb:a', pitch, 0.8); at(to); E.noteOff('kb:a') }
const pitches = (p = state().project, i = 0) => p.parts[i].patterns[0].notes.map((n) => n.pitch)
beforeEach(() => {
  E.stop(); E.setTakes('all', 'add'); E.setQuantize(1); S.setState({ chord: 'off', hold: false })
  const p = newProject('T')
  p.parts = ['A', 'B'].map((x, i) => newPart(i, x))
  for (const x of p.parts) x.patterns = [{ length: 16, notes: [note(1, 0, 40), note(2, 4, 41), note(3, 8, 42)], lanes: [] }]
  S.openProject(p, null); wire.tele.fill(0); wire.sent.length = 0
})
afterEach(() => { vi.useRealTimers() })

it('notes just recorded are heard on the next pass, also when they took the place of others that are left out', async () => {
  E.setTakes('mine', 'replace')
  await E.record()
  for (const [k, p] of [60, 62, 64, 65].entries()) key(k * 4, k * 4 + 1, p)
  expect([pitches(), pitches(S.heard())]).toEqual([[60, 62, 64, 65], [60, 62, 64, 65]])
  E.stop(); S.setState({ focus: 1 }); E.setTakes('mine', 'add')
  await E.record()
  S.removeNotes(new Set([3]))
  key(12, 13, 65)
  expect(pitches(S.heard(), 1)).toEqual([65])
})
it('a recording ends when its song does, and when Undo or a button makes the scenes play', async () => {
  S.edit('', (p) => ({ ...p, scenes: [{ steps: 16, patterns: [-1, 0] }], mode: 'song', loopSong: false }))
  await E.record()
  expect([state().project.mode, state().recording]).toEqual(['pattern', true])
  S.undo()
  await Promise.resolve()
  expect([state().project.mode, state().recording, state().playing]).toEqual(['song', false, true])
  key(2, 3, 60)
  expect(pitches()).toEqual([40, 41, 42])
  await E.record()
  wire.host.onEnded()
  expect([state().playing, state().recording]).toEqual([false, false])
})
it('the page of steps shown is one the open pattern has, and buttons beyond its end write nothing', () => {
  S.setPatternLength(64); S.addPattern(); S.setPatternLength(16); S.choosePattern(0)
  S.setState({ page: 3 })
  S.choosePattern(1)
  expect(state().page).toBe(0)
  S.endGesture(); S.setPatternLength(64); S.setState({ page: 3 }); S.undo()
  expect([S.pattern().length, state().page]).toEqual([16, 0])
  S.toggleStep(50, 60)
  expect(S.pattern().notes).toEqual([])
})
it('two chords that share keys are written with the lengths they were held', async () => {
  S.removeNotes(new Set([1, 2, 3]))
  S.setState({ chord: 'own', own: [0, 7] })
  await E.record()
  at(0); E.noteOn('kb:a', 48, 0.8)
  at(4); E.noteOn('kb:b', 55, 0.8)
  at(5); E.noteOff('kb:a')
  at(12); E.noteOff('kb:b')
  expect(S.pattern().notes.map((n) => [n.pitch, n.start, Math.round(n.length)])).toEqual([[48, 0, 5], [55, 0, 4], [55, 4, 8], [62, 4, 8]])
})
it('Undo of another knob does not put an instrument back into the middle of a glide that has arrived', () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
  E.keepSnap(); const goal = S.part().params['filter.cutoff']
  S.setParam('filter.cutoff', 200); S.endGesture()
  E.recall(0, 32)
  vi.advanceTimersByTime(4000)
  S.setFocus(1); S.setParam('filter.res', 0.9); S.endGesture()
  vi.advanceTimersByTime(40000)
  const cutoff = () => state().project.parts[0].params['filter.cutoff']
  expect(cutoff()).toBe(goal)
  S.undo()
  expect([cutoff(), state().project.parts[1].params['filter.res'] === 0.9]).toEqual([goal, false])
  // The glide itself is one step of its own.
  S.undo()
  expect(cutoff()).toBe(200)
})
it('Undo on the way does not strand the glide', () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
  E.keepSnap(); const goal = S.part().params['filter.cutoff']
  S.setParam('filter.cutoff', 200); S.endGesture()
  E.recall(0, 32)
  vi.advanceTimersByTime(4000)
  S.setFocus(1); S.setParam('filter.res', 0.9); S.endGesture()
  vi.advanceTimersByTime(1000)
  S.undo()
  vi.advanceTimersByTime(40000)
  expect(state().project.parts[0].params['filter.cutoff']).toBe(goal)
})
it('a pattern keeps its name when it is doubled', () => {
  S.renamePattern('Verse')
  expect(doubled(S.pattern(), 512)?.name).toBe('Verse')
})
it('choosing a sample while recording writes nothing that could not be found again', async () => {
  await E.record()
  at(3); S.setParam('sampler.sample', 2)
  expect(S.pattern().lanes).toEqual([])
  S.setParam('filter.res', 0.5)
  expect(S.pattern().lanes.map((l) => l.param)).toEqual(['filter.res'])
})
it('"Only this instrument" goes along when another one is chosen', async () => {
  E.setTakes('part', 'add')
  await E.record()
  expect([pitches(S.heard(), 0).length, pitches(S.heard(), 1).length]).toEqual([3, 0])
  S.setFocus(1)
  expect([pitches(S.heard(), 0).length, pitches(S.heard(), 1).length]).toEqual([0, 3])
})
it('the pitch comes back when the device that bent it is given up', () => {
  M.receive('d1', new Uint8Array([0xe0, 0, 100]))
  expect(E.wheels.bend).toBeGreaterThan(0.5)
  M.chooseMidi({ midiDevice: 'other' })
  expect([E.wheels.bend, wire.sent.filter((m) => m.t === 'bend').at(-1)?.value]).toEqual([0, 0])
})
it('a tab without changes of its own makes no second copy when another tab has saved', async () => {
  await db.projects.clear()
  expect(await E.saveNow()).toBe(true)
  const id = state().projectId!, row = (await db.projects.get(id))!
  await db.projects.put({ ...row, updated: row.updated + 5000 })
  await E.saveNow()
  expect(await db.projects.count()).toBe(1)
  expect(await E.saveCopy()).toBe(true)
  expect((await db.projects.toArray()).map((r) => r.name).sort()).toEqual(['T', 'T copy'])
  // Deleted elsewhere, it is stored again.
  await db.projects.clear()
  await E.saveNow()
  expect(await db.projects.count()).toBe(1)
})
it('a MIDI note longer than a pattern can hold is named', () => {
  const { left } = fromMidi({ tempo: 120, tracks: [{ name: '', channel: 0, notes: [{ start: 0, length: 256, pitch: 60, velocity: 0.8, accent: false, probability: 1 }] }] }, 'x.mid')
  expect(left).toBe('the end of a note longer than four bars')
})
it('a pattern that was changed in the step that added another is still there after Undo', () => {
  const a = [{ length: 16, notes: [], lanes: [] }, { length: 16, notes: [], lanes: [] }, { length: 16, notes: [], lanes: [] }], b = [a[0], { ...a[1] }]
  expect([0, 1, 2].map((n) => S.went(a, b)!(n))).toEqual([0, 1, -1])
  expect([0, 1, 2].map((n) => S.went(a, [a[0], a[2]])!(n))).toEqual([0, -1, 1])
})
