import 'fake-indexeddb/auto'
import { deflateRawSync } from 'node:zlib'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { USER_SAMPLE } from '../../src/dsp/samples.ts'
import { answer } from '../../src/files/tasks.ts'
import type { Answer, Task } from '../../src/files/tasks.ts'
import { crc, unzip, zip } from '../../src/files/zip.ts'
import { type Project, newProject, written } from '../../src/project/schema.ts'
import { kitOf, wholeZone } from '../../src/sampling/zone.ts'

const wire = vi.hoisted(() => ({ sent: [] as Record<string, unknown>[] }))
vi.mock('../../src/audio/host.ts', () => ({ FIREFOX: false, host: { state: 'running', tele: new Float32Array(300), position: () => 0, configure() {}, sample: async () => null, onTele: () => () => {}, start: async () => true, heard: async () => true, send: (m: Record<string, unknown>) => void wire.sent.push(m) } }))
/** The worker's work, done here. */
vi.stubGlobal('window', globalThis)
vi.stubGlobal('Worker', class { onmessage: ((e: { data: Answer }) => void) | null = null; terminate() { this.onmessage = null } postMessage(m: Task) { void answer(m, (data) => this.onmessage?.({ data })) } })
const { lacking, listed, oldKey, openBundle, projectFile, replaced, room, soundFile, soundsFile, tell } = await import('../../src/state/bundle.ts')
const { openFile } = await import('../../src/state/engine.ts')
const { addRecording, allRecordings, bytesOf, change, recordings, soundOf } = await import('../../src/state/recordings.ts')
const { db, loadSample, storeSample } = await import('../../src/state/db.ts')
const { edit, openProject, part, setFocus, setState, state } = await import('../../src/state/store.ts')

const tone = (n: number, by = 5) => Float32Array.from({ length: n }, (_, i) => Math.round(Math.sin(i / by) * 20000) / 32768 + 0)
/** Another device: nothing of this one is there. */
const elsewhere = () => Promise.all([recordings.list.clear(), recordings.sound.clear(), db.samples.clear(), db.projects.clear(), db.patches.clear()])
beforeEach(async () => { await elsewhere(); setState({ notices: [] }) })
const said = () => state().notices.map((n) => n.text).join(' ')
const entries = async (b: Blob) => Promise.all((await unzip(b, 1e9)).map(async (e) => ({ name: e.name, bytes: await e.bytes() })))
const text = (s: string) => new TextEncoder().encode(s)
async function song(): Promise<Project> {
  const a = (await addRecording([tone(3000), tone(3000, 8)], 44100, 'Rain')).recording, b = (await addRecording([tone(500, 3)], 48000, 'Door / "back"')).recording, p = newProject('My song')
  p.parts[0] = { ...p.parts[0], params: { ...p.parts[0].params, 'sampler.sample': USER_SAMPLE }, sampling: kitOf([a, b]) }
  return p
}
const file = async (p: Project) => { const f = await projectFile(p); return new File([f.data], f.name) }

describe('a project file', () => {
  it('is plain JSON as before when there is nothing to bring along', async () => {
    const p = newProject('Plain'), f = await projectFile(p)
    expect([f.name, await f.data.text(), f.missing]).toEqual(['plain.synth01.json', written(p), []])
  })
  it('brings its recordings to another device, exactly and with their names', async () => {
    const p = await song(), keys = p.parts[0].sampling!.zones.map((z) => z.key), was = await Promise.all(keys.map(bytesOf)), f = await projectFile(p)
    expect([f.name, f.missing]).toEqual(['my-song.synth01.zip', []])
    expect((await entries(f.data)).map((e) => e.name)).toEqual(['project.json', `recordings/Rain.${keys[0]}.wav`, `recordings/Door back.${keys[1]}.wav`])
    await elsewhere()
    const x = await openBundle(f.data)
    expect(x).toMatchObject({ kind: 'project', trouble: [], project: JSON.parse(JSON.stringify(p)) })
    expect(await Promise.all(keys.map(bytesOf))).toEqual(was)
    expect((await allRecordings()).map((r) => r.name).sort()).toEqual(['Door back', 'Rain'])
  })
  it('also those that only a snapshot plays, and each only once', async () => {
    const p = await song(), a = p.parts[0], extra = (await addRecording([tone(900, 11)], 44100, 'Snap')).recording
    a.snaps = [{ name: 'S', sound: 'x', params: a.params, cables: [], sampleKey: null, sampleName: null, sampling: { pick: 'turn', zones: [...a.sampling!.zones, wholeZone(extra, { id: 9 })] } }]
    expect(await entries((await projectFile(p)).data)).toHaveLength(4)
  })
  it('names what is not on this device', async () => {
    const p = await song()
    await recordings.sound.delete(p.parts[0].sampling!.zones[0].key)
    const f = await projectFile(p)
    expect(f.missing).toEqual(['Rain'])
    expect(await lacking(p)).toMatchObject([{ name: 'Rain', old: false }])
    await elsewhere()
    expect((await openBundle(f.data)).trouble).toEqual([{ name: 'Rain', why: 'is not in the file' }])
  })
  it('brings audio imported before 2.3 too, with the key it had, down to the sign of a zero', async () => {
    const data = tone(2000)
    data[7] = -0
    data[8] = 0.1234567
    const key = await storeSample('old.wav', { data, rate: 44100, root: 0 }), p = newProject('Old')
    expect(await oldKey(data)).toBe(key)
    p.parts[0] = { ...p.parts[0], sampleKey: key, sampleName: 'old.wav' }
    const f = await projectFile(p)
    await elsewhere()
    expect((await openBundle(f.data)).trouble).toEqual([])
    const back = (await loadSample(key))!
    expect([back.rate, Object.is(back.data[7], -0), back.data.length]).toEqual([44100, true, 2000])
    expect(back.data).toEqual(data)
    expect(await lacking(p)).toEqual([])
  })
})
describe('a sound file', () => {
  it('brings its recordings, and leaves out those that rest behind a built-in sample', async () => {
    const p = (await song()).parts[0], x = { name: 'Rainy', params: p.params, cables: [], sampling: p.sampling }, f = await soundFile(x)
    expect(f.name).toBe('rainy.patch.zip')
    await elsewhere()
    expect(await openBundle(f.data)).toMatchObject({ kind: 'sound', trouble: [], sound: { name: 'Rainy', sampling: p.sampling } })
    expect(await allRecordings()).toHaveLength(2)
    const rests = await soundFile({ ...x, params: { ...x.params, 'sampler.sample': 0 } })
    expect([rests.name, JSON.parse(await rests.data.text()).sampling]).toEqual(['rainy.patch.json', undefined])
  })
  it('keeps the old kind of audio, and so do several sounds in one file', async () => {
    const key = await storeSample('old.wav', { data: tone(500), rate: 44100, root: 0 }), p = newProject().parts[0], x = { name: 'Older', params: { ...p.params, 'sampler.sample': USER_SAMPLE }, cables: [], sampleKey: key, sampleName: 'old.wav' }
    const one = await soundFile(x), all = await soundsFile([x, { name: 'Plain', params: p.params, cables: [] }])
    await elsewhere()
    expect(await openBundle(one.data)).toMatchObject({ kind: 'sound', sound: { sampleKey: key, sampleName: 'old.wav' }, trouble: [] })
    await elsewhere()
    await openFile(new File([all.data], all.name))
    expect((await db.patches.toArray()).map((r) => [r.name, r.data.sampleKey])).toEqual(expect.arrayContaining([['Older', key], ['Plain', undefined]]))
    expect(await loadSample(key)).not.toBeNull()
  })
})
describe('a file someone has changed', () => {
  const rebuilt = async (p: Project, how: (all: { name: string; bytes: Uint8Array<ArrayBuffer> }[]) => { name: string; bytes: Uint8Array<ArrayBuffer> }[]) => { const all = await entries((await projectFile(p)).data); await elsewhere(); return zip(how(all)) }
  it('a recording that is not what its name says is named and left out, and the rest opens', async () => {
    const p = await song(), b = await rebuilt(p, ([j, a, d]) => { a.bytes[1000] ^= 1; return [j, a, d] }), x = await openBundle(b)
    expect(x).toMatchObject({ kind: 'project', trouble: [{ name: 'Rain', why: 'is damaged' }] })
    expect((await allRecordings()).map((r) => r.name)).toEqual(['Door back'])
  })
  it('recordings nobody asked for, odd names and a second one of the same name are passed over', async () => {
    const p = await song(), k = p.parts[0].sampling!.zones[0].key
    const b = await rebuilt(p, ([j, a, d]) => [j, a, { name: a.name, bytes: text('something else') }, { name: '../../evil.wav', bytes: a.bytes }, { name: `recordings/${'f'.repeat(64)}.wav`, bytes: d.bytes }, { name: `recordings/../${k}.wav`, bytes: d.bytes }, d])
    expect((await openBundle(b)).trouble).toEqual([])
    expect(await allRecordings()).toHaveLength(2)
  })
  it('one that was unpacked and packed again with a folder around it still opens', async () => {
    const b = await rebuilt(await song(), (all) => [...all.map((e) => ({ ...e, name: `My song/${e.name}` })), { name: '__MACOSX/project.json', bytes: text('x') }])
    expect((await openBundle(b)).trouble).toEqual([])
    expect(await allRecordings()).toHaveLength(2)
  })
  it('two projects, no project, half a project and thousands of entries are refused with a reason', async () => {
    const p = await song(), refusal = async (b: Blob) => openBundle(b).then(() => 'opened', (e: Error) => e.message), j = { name: 'project.json', bytes: text(written(p)) }
    expect(await refusal(zip([j, j]))).toMatch(/more than one/)
    expect(await refusal(zip([{ ...j, name: 'readme.txt' }]))).toMatch(/no SYNTH-01 project/)
    expect(await refusal(zip([{ ...j, bytes: j.bytes.slice(0, 200) }]))).toMatch(/damaged/)
    expect(await refusal(zip([j, ...Array.from({ length: 12001 }, (_, i) => ({ name: `${i}`, bytes: text('') }))]))).toMatch(/too much/)
    const cut = (await projectFile(p)).data
    expect(await refusal(cut.slice(0, cut.size - 30))).toMatch(/damaged/)
  })
  it('an entry that claims gigabytes is not unpacked, and one that unpacks to more than it says stops', async () => {
    const p = await song(), [z] = p.parts[0].sampling!.zones
    /** Rewrites what the list says of the size of the last entry. */
    const claim = async (b: Blob, full: number, packed?: Uint8Array) => {
      const v = new Uint8Array(await b.arrayBuffer()), d = new DataView(v.buffer)
      let at = v.length - 22 - 46
      while (d.getUint32(at, true) !== 0x02014b50) at--
      d.setUint32(at + 24, full, true)
      if (packed) d.setUint16(at + 10, 8, true)
      return new Blob([v])
    }
    const j = { name: 'project.json', bytes: text(written({ ...p, parts: [{ ...p.parts[0], sampling: { pick: 'turn', zones: [z] } }] })) }, name = `recordings/${z.key}.wav`
    await elsewhere()
    expect((await openBundle(await claim(zip([j, { name, bytes: text('tiny') }]), 3e9))).trouble).toEqual([{ name: 'Rain', why: 'is too large for this device' }])
    const bomb = new Uint8Array(deflateRawSync(new Uint8Array(5e6)))
    expect(crc(bomb)).toBeGreaterThan(0)
    expect((await openBundle(await claim(zip([j, { name, bytes: bomb }]), 1000, bomb))).trouble).toEqual([{ name: 'Rain', why: 'is damaged' }])
    expect(await allRecordings()).toEqual([])
    // Twenty megabytes of silence out of twenty kilobytes.
    const swell = new Uint8Array(deflateRawSync(new Uint8Array(2e7)))
    expect((await openBundle(await claim(zip([j, { name, bytes: swell }]), 2e7, swell))).trouble).toEqual([{ name: 'Rain', why: 'is damaged' }])
  })
  it('without room for its recordings it is not opened halfway', async () => {
    const b = (await projectFile(await song())).data
    await elsewhere()
    vi.stubGlobal('navigator', { storage: { estimate: async () => ({ quota: 1000, usage: 900 }) } })
    try { expect(await room()).toBe(100); await expect(openBundle(b)).rejects.toMatchObject({ why: 'large' }) } finally { vi.unstubAllGlobals(); restub() }
  })
})
function restub() {
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('Worker', class { onmessage: ((e: { data: Answer }) => void) | null = null; terminate() { this.onmessage = null } postMessage(m: Task) { void answer(m, (data) => this.onmessage?.({ data })) } })
}
describe('opening by what the bytes say', () => {
  it('a project with recordings, whatever its name, and the recordings are there before it is', async () => {
    const f = await file(await song())
    await elsewhere()
    openProject(newProject('Before'), null)
    await openFile(new File([f], 'song.mid.json'))
    expect([state().project.name, said()]).toEqual(['My song', ''])
    expect(await soundOf(part().sampling!.zones[1].key)).not.toBeNull()
  })
  it('a project that could not be saved is left only when the player says so, wherever the file was chosen', async () => {
    openProject(newProject('Mine'), null)
    // The page marks every edit like this once it has started.
    const work = (notes: string) => { edit('', (q) => ({ ...q, notes })); setState({ saved: 'pending' }) }
    work('an hour of work')
    const put = vi.spyOn(db.projects, 'put').mockRejectedValue(new Error('full')), ask = vi.fn(() => false), other = new File([written(newProject('Other'))], 'other.json')
    const { useAsk } = await import('../../src/state/ask.ts'), off = useAsk.subscribe(({ open }) => open?.answer(ask()))
    try {
      await openFile(other)
      expect([state().project.name, state().project.notes, ask.mock.calls.length]).toEqual(['Mine', 'an hour of work', 1])
      ask.mockReturnValue(true)
      await openFile(other)
      expect([state().project.name, ask.mock.calls.length]).toEqual(['Other', 2])
    } finally { put.mockRestore(); off() }
    // Saved without a question where it can be, with what was changed while the file was read.
    openProject(newProject('Mine too'), null)
    const going = openFile(other)
    work('meanwhile')
    await going
    expect([state().project.name, (await db.projects.toArray()).some((r) => (r.data as { notes?: string }).notes === 'meanwhile')]).toEqual(['Other', true])
  })
  it('says what is missing and where to put it right, also for a plain file', async () => {
    const p = await song()
    await elsewhere()
    await openFile(new File([written(p)], 'x.json'))
    expect(state().project.name).toBe('My song')
    expect(said()).toMatch(/Rain and Door \/ "back" are not in the file and not on this device\. Under Samples/)
  })
  it('does not open over a project that was opened meanwhile, nor put a sound into the wrong instrument', async () => {
    const f = await file(await song())
    await elsewhere()
    let going = openFile(f)
    openProject(newProject('Quicker'), null)
    await going
    expect([state().project.name, said()]).toEqual(['Quicker', expect.stringMatching(/was not opened, because another project/)])
    const p = (await song()).parts[0], s = await soundFile({ name: 'Rainy', params: p.params, cables: [], sampling: p.sampling }), two = newProject('Two')
    openProject({ ...two, parts: [two.parts[0], { ...two.parts[0], slot: 1 }] }, null)
    going = openFile(new File([s.data], s.name))
    setFocus(1)
    await going
    expect(state().project.parts.map((x) => x.name)).toEqual(['Rainy', 'Plain sound'])
  })
  it('an empty file, an audio file and a text all get an answer', async () => {
    for (const [name, data, answer] of [['a.json', '', /a\.json is empty/], ['b.json', 'fLaC and more', /is an audio file\. Import it under Samples/], ['c.zip', 'hello', /c\.zip could not be read/], ['d.mid', 'hello', /MIDI/]] as const) {
      setState({ notices: [] })
      await openFile(new File([data], name))
      expect(said()).toMatch(answer)
    }
  })
})
describe('a recording that is missing', () => {
  it('can be replaced: zones stay inside the new sound, snapshots follow, and nothing else changes', async () => {
    const p = await song(), a = p.parts[0], [z] = a.sampling!.zones, to = { key: 'e'.repeat(64), name: 'New', frames: 1000 }
    a.sampling!.zones[0] = { ...z, from: 200, to: 2900, loop: { from: 300, to: 2800, fade: 0, way: 'round' } }
    a.snaps = [{ name: 'S', sound: 'x', params: a.params, cables: [], sampleKey: null, sampleName: null, sampling: { pick: 'turn', zones: [{ ...z, from: 2000 }] } }]
    const q = replaced({ ...p, parts: [a, newProject().parts[0]] }, z.key, to)
    expect(q.parts[0].sampling!.zones[0]).toMatchObject({ key: to.key, name: 'Rain', from: 200, to: 1000, loop: { from: 300, to: 1000 }, lo: z.lo })
    expect(q.parts[0].sampling!.zones[1]).toBe(a.sampling!.zones[1])
    expect(q.parts[0].snaps![0].sampling!.zones[0]).toMatchObject({ key: to.key, from: 0, to: 1000 })
    expect(q.parts[1].sampling).toBeUndefined()
  })
  it('of the old kind becomes a zone over the whole keyboard', () => {
    const p = newProject()
    p.parts[0] = { ...p.parts[0], sampleKey: 'a'.repeat(64), sampleName: 'old.wav' }
    expect(replaced(p, 'a'.repeat(64), { key: 'e'.repeat(64), name: 'New', frames: 1000 }).parts[0]).toMatchObject({ sampleKey: null, sampleName: null, sampling: { zones: [{ key: 'e'.repeat(64), lo: 0, hi: 127, to: 1000 }] } })
  })
  it('is told of in sentences', () => {
    expect(tell([{ name: 'A', why: 'is damaged' }, { name: 'B', why: 'is damaged' }, { name: 'C', why: 'is not in the file' }])).toBe('A and B are damaged. C is not in the file.')
    expect([listed(['A']), listed(['A', 'B', 'C', 'D']), listed(['A', 'B', 'C', 'D', 'E'])]).toEqual(['A', 'A, B, C and D', 'A, B, C and 2 others'])
  })
})
it('a renamed recording travels under its new name', async () => {
  const p = await song()
  await change(p.parts[0].sampling!.zones[0].key, { name: 'Storm' })
  expect((await entries((await projectFile(p)).data))[1].name).toMatch(/^recordings\/Storm\./)
})
