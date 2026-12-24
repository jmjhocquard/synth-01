import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'

const clock = { pos: 0 }, sent: { t: string; id?: number; at?: number }[] = []
vi.mock('../../src/audio/host.ts', () => ({ FIREFOX: false, host: { state: 'running', tele: new Float32Array(300), position: () => clock.pos, configure() {}, sample: async () => null, onTele: () => () => {}, start: async () => true, send: (m: { t: string }) => { sent.push(m) } } }))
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
  expect(sent.filter((m) => m.t === 'skip')).toEqual([{ t: 'skip', part: 0, id: a.id, at: 20 }, { t: 'skip', part: 0, id: c.id, at: 32 }])
  stop()
})
