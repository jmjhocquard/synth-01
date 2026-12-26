import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'
import { USER_SAMPLE } from '../../src/dsp/samples.ts'
import { keep } from '../../src/files/exact.ts'
import { type Answer, type Task, answer } from '../../src/files/tasks.ts'
import { newProject } from '../../src/project/schema.ts'
import { wholeZone } from '../../src/sampling/zone.ts'

vi.mock('../../src/audio/host.ts', () => ({ FIREFOX: false, host: { state: 'running', tele: new Float32Array(300), position: () => 0, hush() {}, configure() {}, sample: async () => null, onTele: () => () => {}, start: async () => true, heard: async () => true, send() {} } }))
vi.mock('../../src/ui/Menu.tsx', () => ({ away: (f: () => void) => f() }))
vi.stubGlobal('window', globalThis)
vi.stubGlobal('Worker', class { onmessage: ((e: { data: Answer }) => void) | null = null; terminate() { this.onmessage = null } postMessage(m: Task) { void answer(m, (data) => this.onmessage?.({ data })) } })
const ask = vi.fn(() => true)
const { useAsk } = await import('../../src/state/ask.ts')
useAsk.subscribe(({ open }) => open?.answer(ask()))
const { putInPlace } = await import('../../src/ui/samples/import.ts')
const { lacking } = await import('../../src/state/bundle.ts')
const { addRecording, allRecordings, removeRecordings, recordings } = await import('../../src/state/recordings.ts')
const { db, storeSample } = await import('../../src/state/db.ts')
const { openProject, setState, state } = await import('../../src/state/store.ts')

const tone = (n: number, by: number) => Float32Array.from({ length: n }, (_, i) => Math.round(Math.sin(i / by) * 20000) / 32768 + 0)
const wav = (name: string, n: number, by: number) => new File([keep([tone(n, by)], 44100)], name)
const said = () => state().notices.map((n) => n.text).join(' ')
beforeEach(async () => { await Promise.all([recordings.list.clear(), recordings.sound.clear(), db.samples.clear()]); setState({ notices: [] }); ask.mockReset().mockReturnValue(true) })
/** The open project plays a recording that is not here any more. */
async function broken() {
  const r = (await addRecording([tone(3000, 5)], 44100, 'Rain')).recording, p = newProject('One')
  p.parts[0] = { ...p.parts[0], sampling: { pick: 'turn', zones: [wholeZone(r)] } }
  openProject(p, null)
  await removeRecordings([r.key])
  return (await lacking(state().project))[0]
}
it('the same sound comes back without a question, whatever its file is called', async () => {
  const w = await broken()
  expect(w).toMatchObject({ name: 'Rain', old: false })
  await putInPlace(w, wav('other.wav', 3000, 5))
  expect([ask.mock.calls.length, said(), await lacking(state().project)]).toEqual([0, 'Rain is back.', []])
})
it('another sound is used only after a yes', async () => {
  const w = await broken(), before = state().project
  ask.mockReturnValue(false)
  await putInPlace(w, wav('Gong.wav', 900, 9))
  expect([state().project, await allRecordings()]).toEqual([before, []])
  ask.mockReturnValue(true)
  await putInPlace(w, wav('Gong.wav', 900, 9))
  expect(state().project.parts[0].sampling!.zones[0].key).toBe((await allRecordings())[0].key)
  expect(await lacking(state().project)).toEqual([])
})
it('when another project is opened meanwhile, nothing lands in it', async () => {
  const w = await broken(), next = newProject('Two')
  ask.mockImplementation(() => { openProject(next, null); return true })
  await putInPlace(w, wav('Gong.wav', 900, 9))
  expect(state().project.parts[0].sampling).toEqual(next.parts[0].sampling)
  expect(said()).toContain('It was not used, because another project was opened.')
  expect((await allRecordings()).map((r) => r.name)).toEqual(['Gong'])
})
it('audio from before 2.3 is known again by its sound', async () => {
  const data = tone(2000, 7), key = await storeSample('Door.wav', { data, rate: 44100, root: 0 }), p = newProject('Old')
  p.parts[0] = { ...p.parts[0], sampleKey: key, sampleName: 'Door.wav', params: { ...p.parts[0].params, 'sampler.sample': USER_SAMPLE } }
  openProject(p, null)
  await db.samples.clear()
  const [w] = await lacking(state().project)
  expect(w).toMatchObject({ key, old: true })
  await putInPlace(w, wav('found.wav', 2000, 7))
  expect([ask.mock.calls.length, await lacking(state().project)]).toEqual([0, []])
  expect(await db.samples.get(key)).toBeTruthy()
})
