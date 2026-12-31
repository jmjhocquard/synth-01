import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'

const clock = { pos: 0 }, sent: { t: string; id?: number; at?: number }[] = []
vi.mock('../../src/audio/host.ts', () => ({ FIREFOX: false, host: { state: 'running', tele: new Float32Array(300), position: () => clock.pos, configure() {}, sample: async () => null, onTele: () => () => {}, start: async () => true, heard: async () => true, send: (m: { t: string }) => { sent.push(m) } } }))
const { noteOff, noteOn, record, setQuantize, stop } = await import('../../src/state/engine.ts')
const { swung } = await import('../../src/dsp/score.ts')
const { newProject } = await import('../../src/project/schema.ts')
const { edit, openProject, pattern } = await import('../../src/state/store.ts')

beforeEach(() => { openProject(newProject('R'), null); sent.length = 0; clock.pos = 0; setQuantize(1) })
const press = (at: number, up: number, note = 60) => { clock.pos = at; noteOn('t', note, 0.8); clock.pos = up; noteOff('t') }

it.each([0, 1])('takes swing out of what is played (grid %i), also after many passes', async (grid) => {
  setQuantize(grid)
  edit('', (p) => ({ ...p, swing: 0.75 }))
  await record()
  press(32 + swung(3, 0.75), 32 + swung(5, 0.75))
  const [n] = pattern().notes
  expect(n.start).toBeCloseTo(3, 6)
  expect(n.length).toBeCloseTo(2, 6)
  stop()
})
it('tells the engine once to leave out a note that was pressed early, and only then', async () => {
  await record()
  press(19.8, 20.5)
  press(22.2, 22.6, 62)
  press(31.7, 32.4, 64)
  const [a, b, c] = pattern().notes
  expect([a.start, b.start, c.start]).toEqual([4, 6, 0])
  expect(sent.filter((m) => m.t === 'skip')).toEqual([{ t: 'skip', part: 0, pattern: 0, id: a.id, at: 20 }, { t: 'skip', part: 0, pattern: 0, id: c.id, at: 32 }])
  stop()
})
it('what is turned while recording is written where it was turned, and the rest keeps the old place', async () => {
  const { setMacro, setParam, part, undo } = await import('../../src/state/store.ts'), { mustParam } = await import('../../src/spec/instrument.ts'), { toNorm } = await import('../../src/spec/values.ts')
  const cut = mustParam('filter.cutoff'), was = toNorm(cut, part().params['filter.cutoff'])
  setParam('filter.cutoff', 500)
  expect(pattern().lanes).toEqual([])
  undo()
  await record()
  clock.pos = 4.5
  setParam('filter.cutoff', 1000)
  clock.pos = 5.2
  setParam('filter.cutoff', 4000)
  const lane = pattern().lanes.find((l) => l.param === 'filter.cutoff')!
  expect(lane.values.slice(0, 16)).toEqual(Array.from({ length: 16 }, (_, i) => (i === 4 ? expect.closeTo(toNorm(cut, 1000), 6) : i === 5 ? expect.closeTo(toNorm(cut, 4000), 6) : expect.closeTo(was, 6))))
  // The second pass writes over the first; a macro is recorded as the controls it moves.
  clock.pos = 16 + 4.5
  setMacro(2, 0.5)
  expect(pattern().lanes.map((l) => l.param).sort()).toEqual(['env2.decay', 'env2.release', 'filter.cutoff'])
  stop()
  const n = pattern().lanes.length
  setParam('filter.res', 0.6)
  expect(pattern().lanes).toHaveLength(n)
})
it.each([[4, 7, 6.5], [4, 11, 10.5], [4, 15, 14.5], [8 / 3, 5, 4.6]])('a note near the end belongs to the first step where the grid (%f) is coarser than what is left of %i steps', async (grid, length, at) => {
  setQuantize(grid)
  edit('', (p) => ({ ...p, parts: p.parts.map((x) => ({ ...x, patterns: x.patterns.map((q) => ({ ...q, length })) })) }))
  await record()
  press(at, length + 0.4)
  const [n] = pattern().notes
  expect(n.start).toBe(0)
  expect(sent.filter((m) => m.t === 'skip')).toEqual([{ t: 'skip', part: 0, pattern: 0, id: n.id, at: length }])
  stop()
})
