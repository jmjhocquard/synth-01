import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'
import { emptyPattern, newProject } from '../../src/project/schema.ts'

vi.stubGlobal('window', globalThis)
const { ask, useAsk } = await import('../../src/state/ask.ts')
const { bringBack, db, deleteProject, freeName, saveProject, storeSample } = await import('../../src/state/db.ts')
const { addPattern, deletePattern, editPattern, gone, openProject, setState, state, undo } = await import('../../src/state/store.ts')

const note = { id: 1, start: 0, pitch: 60, length: 1, velocity: 0.8, accent: false, probability: 1 }
beforeEach(async () => { await Promise.all([db.projects.clear(), db.samples.clear()]); setState({ notices: [] }); openProject(newProject('One'), null) })

it('a question is answered once, and another one means no to the first', async () => {
  const first = ask({ title: 'A', text: '', yes: 'Yes' }), second = ask({ title: 'B', text: '', yes: 'Yes' })
  expect(await first).toBe(false)
  expect(useAsk.getState().open?.title).toBe('B')
  useAsk.getState().open!.answer(true)
  expect([await second, useAsk.getState().open]).toEqual([true, null])
})
it('what was cleared or deleted is told with the project it left, and Undo takes the notice away with the change', () => {
  editPattern('', (p) => ({ ...p, notes: [note] as typeof p.notes }))
  editPattern('', (p) => ({ ...p, notes: [], lanes: [] }))
  gone('Pattern 1 cleared.')
  expect(state().notices.map((n) => [n.text, n.after === state().project])).toEqual([['Pattern 1 cleared. Undo brings it back.', true]])
  undo()
  expect([state().notices.length, state().project.parts[0].patterns[0].notes.length]).toEqual([0, 1])
  addPattern()
  deletePattern()
  expect(state().notices.at(-1)?.text).toBe('Pattern 2 deleted. Undo brings it back.')
  // Another change, and the button would take that one back instead.
  editPattern('', (p) => ({ ...p, length: 8 }))
  expect(state().notices.at(-1)?.after === state().project).toBe(false)
})
it('a deleted project comes back whole, with the audio only it used', async () => {
  const p = newProject('Rain'), key = await storeSample('Rain', { data: new Float32Array([0.1, 0.2]), rate: 44100, root: 0 })
  p.parts[0] = { ...p.parts[0], sampleKey: key, sampleName: 'Rain', patterns: [{ ...emptyPattern(), notes: [note] as never }] }
  const { id } = await saveProject(null, p), row = await db.projects.get(id)
  vi.stubGlobal('navigator', { locks: { query: async () => ({ held: [] }) } })
  const d = await deleteProject(id, state().project)
  expect([await db.projects.count(), await db.samples.count(), d?.name]).toEqual([0, 0, 'Rain'])
  await bringBack(d!)
  expect([await db.projects.get(id), await db.samples.count()]).toEqual([row, 1])
  vi.unstubAllGlobals()
})
it('two deleted projects that shared a sound each come back with it, in any order', async () => {
  vi.stubGlobal('navigator', { locks: { query: async () => ({ held: [] }) } })
  const key = await storeSample('Rain', { data: new Float32Array([0.3, 0.4]), rate: 44100, root: 0 })
  const make = (name: string) => { const p = newProject(name); p.parts[0] = { ...p.parts[0], sampleKey: key, sampleName: 'Rain' }; return saveProject(null, p) }
  const a = await make('First'), b = await make('Second'), first = await deleteProject(a.id, state().project)
  expect(await db.samples.count()).toBe(1)
  await deleteProject(b.id, state().project)
  expect(await db.samples.count()).toBe(0)
  await bringBack(first!)
  expect([(await db.projects.toArray()).map((r) => r.name), await db.samples.count()]).toEqual([['First'], 1])
  vi.unstubAllGlobals()
})
it('a project that was saved again after it was deleted is not overwritten by the old one', async () => {
  const { id } = await saveProject(null, newProject('Song')), old = await deleteProject(id, state().project)
  const newer = { ...old!, data: { ...old!.data, tempo: 77 } }
  await db.projects.put(newer)
  expect(await bringBack(old!)).toBe('Song 2')
  expect([await db.projects.get(id), (await db.projects.toArray()).map((r) => r.name).sort()]).toEqual([newer, ['Song', 'Song 2']])
})
it('new projects get names that can be told apart', async () => {
  expect(await freeName('Untitled')).toBe('Untitled')
  await saveProject(null, newProject())
  expect(await freeName('Untitled')).toBe('Untitled 2')
  await saveProject(null, newProject('Untitled 2'))
  expect(await freeName('Untitled')).toBe('Untitled 3')
})
