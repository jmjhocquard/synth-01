import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, expect, it, vi } from 'vitest'

vi.mock('../../src/audio/host.ts', () => ({ FIREFOX: false, host: { state: 'off', tele: new Float32Array(300), position: () => 0, configure() {}, sample: async () => null, onTele: () => () => {}, start: async () => true, heard: async () => true, send() {} } }))
const { copyName, db, dropUnsaved, duplicateProject, keepUnsaved, lastProject, openStored, present, restoreUnsaved } = await import('../../src/state/db.ts')
const { saveCopy, saveNow } = await import('../../src/state/engine.ts')
const { newProject } = await import('../../src/project/schema.ts')
const { edit, openProject, setState, state, undo } = await import('../../src/state/store.ts')

const rename = (name: string) => edit('name', (p) => ({ ...p, name }))
const names = async () => (await db.projects.toArray()).map((r) => r.name).sort()
beforeEach(async () => { await db.projects.clear(); openProject(newProject('One'), null) })

it('many saves at once leave one project with the last version', async () => {
  const runs = []
  for (let i = 0; i < 12; i++) { rename(`v${i}`); runs.push(saveNow()) }
  expect(await Promise.all(runs)).toEqual(Array(12).fill(true))
  expect(await names()).toEqual(['v11'])
  expect(state().saved).toBe('clean')
})
it('a save still under way when another project opens lands in its own place', async () => {
  rename('First')
  const slow = saveNow()
  openProject(newProject('Second'), null)
  const next = saveNow()
  await Promise.all([slow, next])
  expect(await names()).toEqual(['First', 'Second'])
  expect(state().project.name).toBe('Second')
})
it('an edit made during a save is not called saved', async () => {
  rename('Before')
  const run = saveNow()
  await Promise.resolve()
  await Promise.resolve()
  const put = vi.spyOn(db.projects, 'put')
  rename('During')
  await run
  const stored = (await names())[0]
  if (stored === 'Before') expect(state().saved).toBe('pending')
  else expect(state().saved).toBe('clean')
  put.mockRestore()
  await saveNow()
  expect(await names()).toEqual(['During'])
})
it('a project another tab has saved meanwhile is kept, and this one becomes a copy', async () => {
  rename('Shared')
  await saveNow()
  const id = state().projectId!
  await db.projects.update(id, { updated: Date.now() + 5000, name: 'From the other tab' })
  rename('Mine')
  await saveNow()
  expect(await names()).toEqual(['From the other tab', 'Mine (this tab)'])
  expect(state().projectId).not.toBe(id)
})
it('a failed save says so, keeps the work and succeeds later', async () => {
  rename('Precious')
  const put = vi.spyOn(db.projects, 'put').mockRejectedValue(new Error('full'))
  setState({ notices: [] })
  expect(await saveNow()).toBe(false)
  expect([state().saved, state().project.name, state().notices.length]).toEqual(['failed', 'Precious', 1])
  put.mockRestore()
  expect(await saveNow()).toBe(true)
  expect([state().saved, await names()]).toEqual(['clean', ['Precious']])
})
it('a save that falls through at the very end is not taken for done', async () => {
  rename('Before')
  await saveNow()
  rename('Precious')
  // Every write has succeeded, and then the browser gives the whole transaction up, as a full disk makes it do.
  const put = vi.spyOn(db.settings, 'put').mockImplementationOnce(((x: never) => db.settings.toCollection().first().then(() => { Dexie.currentTransaction.abort(); return x })) as never)
  expect(await saveNow()).toBe(false)
  put.mockRestore()
  expect(await names()).toEqual(['Before'])
  expect(await saveNow()).toBe(true)
  expect([state().saved, await names()]).toEqual(['clean', ['Precious']])
})
it('imported audio that nothing uses stays at the next start: only the player deletes anything', async () => {
  await db.samples.bulkPut(['used', 'replaced'].map((key) => ({ key, name: key, rate: 44100, root: 0, data: new ArrayBuffer(8) })))
  await saveNow()
  present()
  await restoreUnsaved()
  await lastProject()
  expect(await db.samples.count()).toBe(2)
})
it('saving a copy keeps the original as it was and goes on in the copy', async () => {
  rename('Song')
  await saveNow()
  const first = state().projectId
  rename('Song with a twist')
  expect(await saveCopy()).toBe(true)
  expect(state().projectId).not.toBe(first)
  expect(await names()).toEqual(['Song with a twist', 'Song with a twist copy'])
  // Undo goes back in the music, not to the name of the project left behind.
  undo()
  expect(state().project.name).toBe('Song with a twist copy')
  rename('Elsewhere')
  await saveNow()
  expect(await names()).toEqual(['Elsewhere', 'Song with a twist'])
})
it('a copy that cannot be stored leaves the project in its own place', async () => {
  rename('Kept')
  await saveNow()
  const id = state().projectId
  // The project itself is stored already and not written again, so this is the copy.
  const put = vi.spyOn(db.projects, 'put').mockImplementation((() => Promise.reject(new Error('full'))) as never)
  expect(await saveCopy()).toBe(false)
  put.mockRestore()
  expect([state().projectId, state().project.name]).toEqual([id, 'Kept'])
  await saveNow()
  expect(await names()).toEqual(['Kept'])
})
it('stored projects can be duplicated, and names count on', async () => {
  rename('Loop')
  await saveNow()
  expect(await duplicateProject(state().projectId!)).toBe('Loop copy')
  expect(await duplicateProject(state().projectId!)).toBe('Loop copy 2')
  expect((await db.projects.toArray()).map((r) => r.data.name).sort()).toEqual(['Loop', 'Loop copy', 'Loop copy 2'])
  expect(await duplicateProject('nowhere')).toBeNull()
  expect(copyName('Loop copy 2', ['Loop copy'])).toBe('Loop copy 2')
  expect(copyName('x'.repeat(80), []).length).toBeLessThanOrEqual(80)
})

const shelf = new Map<string, string>()
const storage = () => {
  shelf.clear()
  const s = { getItem: (k: string) => shelf.get(k) ?? null, setItem: (k: string, v: string) => { shelf.set(k, v); Object.assign(s, { [k]: v }) }, removeItem: (k: string) => { shelf.delete(k); Reflect.deleteProperty(s, k) } }
  vi.stubGlobal('localStorage', s)
}
it('work written down while leaving is there at the next start', async () => {
  storage()
  rename('Stored')
  await saveNow()
  const id = state().projectId!
  await openStored(id)
  expect(keepUnsaved(id, { ...state().project, name: 'Changed at the last moment' })).toBe(true)
  await restoreUnsaved()
  expect(await names()).toEqual(['Changed at the last moment'])
  expect((await lastProject())?.id).toBe(id)
  expect(shelf.size).toBe(0)
  dropUnsaved()
})
it('work of a project never stored before is kept too', async () => {
  storage()
  keepUnsaved(null, newProject('Never stored'))
  await restoreUnsaved()
  expect(await names()).toEqual(['Never stored'])
  expect((await lastProject())?.project.name).toBe('Never stored')
  dropUnsaved()
})
it('work written down never replaces a project saved since, and is not doubled when the save was in time', async () => {
  storage()
  rename('Mine')
  await saveNow()
  const id = state().projectId!
  await openStored(id)
  keepUnsaved(id, state().project)
  await db.projects.update(id, { updated: Date.now() + 5000 })
  await restoreUnsaved()
  expect(await names()).toEqual(['Mine'])
  keepUnsaved(id, { ...state().project, name: 'Mine, later' })
  await db.projects.update(id, { updated: Date.now() + 9000, name: 'From another tab' })
  await restoreUnsaved()
  expect(await names()).toEqual(['From another tab', 'Mine, later (unsaved)'])
  dropUnsaved()
})
it('a note that cannot be read is dropped, and a refusing browser does no harm', async () => {
  storage()
  localStorage.setItem('synth-01.unsaved.x', '{"id":')
  localStorage.setItem('synth-01.unsaved.y', '{"id":null,"data":{"format":"else"}}')
  localStorage.setItem('someone else', 'stays')
  await restoreUnsaved()
  expect([...shelf.keys()]).toEqual(['someone else'])
  expect(await names()).toEqual([])
  vi.stubGlobal('localStorage', { setItem() { throw new Error('full') } })
  expect(keepUnsaved(null, newProject('x'))).toBe(false)
  await restoreUnsaved()
  vi.unstubAllGlobals()
})

it('a stored project that was opened and saved without a change is the one that opens at the next start', async () => {
  rename('Old')
  await saveNow()
  const id = state().projectId!
  openProject(newProject('New'), null)
  await saveNow()
  openProject((await openStored(id))!, id)
  await saveNow()
  expect((await lastProject())?.project.name).toBe('Old')
  expect(await names()).toEqual(['New', 'Old'])
})
