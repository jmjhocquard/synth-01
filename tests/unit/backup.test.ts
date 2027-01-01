import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Answer, Task } from '../../src/files/tasks.ts'
import { answer } from '../../src/files/tasks.ts'
import { keep } from '../../src/files/exact.ts'
import { cleanMarks, readMarks, withMarks, within } from '../../src/files/marks.ts'
import { unzip, zip } from '../../src/files/zip.ts'
import { newProject, parseProject } from '../../src/project/schema.ts'
import { wholeZone } from '../../src/sampling/zone.ts'

vi.mock('../../src/audio/host.ts', () => ({ FIREFOX: false, host: { state: 'running', tele: new Float32Array(300), position: () => 0, configure() {}, sample: async () => null, onTele: () => () => {}, start: async () => true, heard: async () => true, send() {} } }))
vi.stubGlobal('window', globalThis)
vi.stubGlobal('Worker', class { onmessage: ((e: { data: Answer }) => void) | null = null; terminate() { this.onmessage = null } postMessage(m: Task) { void answer(m, (data) => this.onmessage?.({ data })) } })
const { backupFile, restoreBackup } = await import('../../src/state/backup.ts'), { openFile } = await import('../../src/state/engine.ts')
const { addRecording, allRecordings, bytesOf, change, recordings, removeRecordings, usersOf } = await import('../../src/state/recordings.ts')
const { VERSIONS, bringBack, db, deleteProject, saveProject, storeSample, versionsOf } = await import('../../src/state/db.ts')
const { openProject, part, setState, state } = await import('../../src/state/store.ts'), { mono, playWith } = await import('../../src/state/sampling.ts'), { putRecording } = await import('../../src/state/recordings.ts')
const { lookInto, takeStretch } = await import('../../src/files/files.ts')

const tone = (n: number, by = 5) => Float32Array.from({ length: n }, (_, i) => Math.round(Math.sin(i / by) * 20000) / 32768 + 0)
const elsewhere = () => Promise.all([recordings.list.clear(), recordings.sound.clear(), db.samples.clear(), db.projects.clear(), db.patches.clear(), db.settings.clear()])
const said = () => state().notices.map((n) => n.text).join(' ')
beforeEach(async () => { await elsewhere(); setState({ notices: [] }); openProject(newProject('Open'), null) })

async function fill() {
  const { recording } = await addRecording([tone(3000), tone(3000, 8)], 44100, 'Rain')
  await change(recording.key, { star: true, tags: ['wet'] })
  const old = await storeSample('Door', { data: tone(500, 3), rate: 44100, root: 0 }), p = newProject('Song'), q = newProject('Other')
  await saveProject(null, { ...p, tempo: 99, parts: p.parts.map((x) => ({ ...x, sampling: { pick: 'turn' as const, zones: [wholeZone(recording)] } })) })
  await saveProject(null, { ...q, parts: q.parts.map((x) => ({ ...x, sampleKey: old, sampleName: 'Door' })) })
  await db.patches.put({ id: 'x', name: 'Mine', updated: 5, data: { name: 'Mine', params: p.parts[0].params, cables: [] } })
  return { key: recording.key, old, bytes: await bytesOf(recording.key) }
}
describe('a backup of everything', () => {
  it('brings projects, sounds and samples to another device, with their names, words and stars', async () => {
    const { key, old, bytes } = await fill(), rows = (await db.projects.toArray()).map(({ name, updated, data }) => ({ name, updated, data })).sort((a, b) => a.updated - b.updated), b = await backupFile()
    expect([b.projects, b.sounds, b.recordings, b.missing]).toEqual([2, 1, 1, []])
    await elsewhere()
    expect(await restoreBackup(b.data, [])).toEqual({ projects: 2, sounds: 1, recordings: 1, here: 0, bad: 0, trouble: [] })
    expect((await db.projects.toArray()).map(({ name, updated, data }) => ({ name, updated, data })).sort((a, c) => a.updated - c.updated)).toEqual(rows)
    expect((await allRecordings())[0]).toMatchObject({ key, name: 'Rain', star: true, tags: ['wet'] })
    expect([await bytesOf(key), !!(await db.samples.get(old)), (await db.patches.toArray()).map((r) => r.name)]).toEqual([bytes, true, ['Mine']])
  })
  it('adds nothing twice, and replaces nothing that was changed here', async () => {
    const { key } = await fill(), b = await backupFile()
    await change(key, { name: 'Storm', tags: ['loud'] })
    const row = (await db.projects.toArray()).find((r) => r.name === 'Song')!
    await db.projects.put({ ...row, data: { ...row.data, tempo: 140 } })
    await openFile(new File([b.data], b.name))
    expect(said()).toBe('Brought back: 1 project. 2 of its projects and sounds were here already.')
    expect((await db.projects.toArray()).map((r) => [r.name, r.data.tempo]).sort()).toEqual([['Other', 112], ['Song 2', 99], ['Song', 140]])
    expect((await allRecordings()).map((r) => [r.name, r.tags])).toEqual([['Storm', ['loud']]])
    expect(state().project.name).toBe('Open')
    setState({ notices: [] })
    await openFile(new File([b.data], b.name))
    expect(said()).toContain('is here already')
  })
  it('a damaged project in it is counted and the rest comes, and any other file is told from it', async () => {
    await fill()
    const b = await backupFile(), all = await Promise.all((await unzip(b.data, 1e9)).map(async (e) => ({ name: e.name, bytes: await e.bytes() })))
    const broken = zip(all.map((e) => (e.name.includes('Song') ? { ...e, bytes: new TextEncoder().encode('{"format":') } : e)))
    await elsewhere()
    expect(await restoreBackup(broken, [])).toMatchObject({ projects: 1, bad: 1, sounds: 1, recordings: 1 })
    expect(await restoreBackup(zip([{ name: 'project.json', bytes: new TextEncoder().encode('{}') }]), [])).toBeNull()
    await expect(restoreBackup(zip([{ name: 'backup.json', bytes: new TextEncoder().encode('{"format":"synth-01-backup","version":2}') }]), [])).rejects.toThrow('newer')
    await expect(restoreBackup(zip([{ name: 'backup.json', bytes: new TextEncoder().encode('[]') }]), [])).rejects.toThrow('damaged')
  })
  it('each project in it also opens by itself', async () => {
    await fill()
    const e = (await unzip((await backupFile()).data, 1e9)).find((x) => x.name.startsWith('projects/'))!
    expect(parseProject(JSON.parse(new TextDecoder().decode(await e.bytes()))).name).toBe('Song')
  })
})
describe('earlier versions of a project', () => {
  const idle = () => new Promise((r) => setTimeout(r, 20))
  it('are kept from the start of a visit and every ten minutes, ten at most, and some stay old', async () => {
    const now = vi.spyOn(Date, 'now')
    let t = 1.8e12, id: string | null = null
    for (let i = 0; i < 40; i++, t += 6 * 60e3) { now.mockReturnValue(t); id = (await saveProject(id, { ...newProject('Song'), tempo: 60 + i })).id; await idle() }
    const all = await versionsOf(id!), at = all.map((v) => v.at)
    expect([all.length, all[0].data.tempo, at]).toEqual([10, 60, [...at].sort((a, b) => a - b)])
    expect(all.at(-1)!.data.tempo).toBeGreaterThan(95)
    expect((await db.projects.get(id!))!.data.tempo).toBe(99)
    now.mockRestore()
  })
  it('go with the project and come back with it, and keep their samples in use', async () => {
    const { recording: { key } } = await addRecording([tone(100)], 44100, 'Rain'), p = newProject('Song')
    const { id } = await saveProject(null, { ...p, parts: p.parts.map((x) => ({ ...x, sampleKey: key })) })
    await saveProject(id, p); await idle()
    expect((await usersOf(key)).projects).toEqual(['Song (earlier version)'])
    const row = await deleteProject(id, newProject())
    expect(await db.settings.get(VERSIONS + id)).toBeUndefined()
    await bringBack(row!)
    expect((await versionsOf(id)).length).toBe(1)
    await removeRecordings([key])
  })
})
describe('the note and the loop of a WAV file', () => {
  const marks = { root: 45, cents: 25, loop: { from: 100, to: 900, way: 'round' as const } }
  it('come back from a file that was saved with them, and the sound is the same', async () => {
    const plain = keep([tone(1001)], 44100), file = withMarks(plain, marks, 44100), read = (await readMarks(new Blob([file])))!
    expect({ ...read, cents: Math.round(read.cents!) }).toEqual(marks)
    const f = new File([file], 'Bell.wav'), look = await lookInto(f), { kept } = await takeStretch(f, look, 0, look.seconds)
    expect([look.marks?.root, kept.bytes]).toEqual([45, plain])
    expect(await readMarks(new Blob([plain]))).toBeUndefined()
    expect(withMarks(plain, undefined, 44100)).toBe(plain)
  })
  it('are used when the recording plays over the keyboard, and left out where they do not fit', async () => {
    const { kept } = await takeStretch(new File([keep([tone(1000)], 44100)], 'x.wav'), await lookInto(new File([keep([tone(1000)], 44100)], 'x.wav')), 0, 1), { recording } = await putRecording(kept, 'Bell', [], marks)
    playWith([recording], 'keyboard')
    expect(part().sampling!.zones[0]).toMatchObject({ root: 45, tune: -25, loop: { from: 100, to: 900, way: 'round' } })
    playWith([recording, recording], 'kit')
    expect(part().sampling!.zones.map((z) => [z.root, z.loop])).toEqual([[36, undefined], [37, undefined]])
    expect(within(marks, 50, 500)).toEqual({ root: 45, cents: 25 })
    expect(within(marks, 50, 900)?.loop).toEqual({ from: 50, to: 850, way: 'round' })
  })
  it('nothing odd in them is believed', async () => {
    expect([cleanMarks(null), cleanMarks({ root: 200 }), cleanMarks({ loop: { from: 9, to: 3 } }), cleanMarks({ root: Number.NaN, loop: { from: 0, to: 20, way: 'x' } })]).toEqual([undefined, undefined, undefined, { loop: { from: 0, to: 20, way: 'round' } }])
    const cut = withMarks(keep([tone(100)], 44100), marks, 44100)
    for (let n = 0; n < cut.length; n += 7) await readMarks(new Blob([cut.slice(0, n)]))
  })
})
it('a stereo recording whose channels cancel each other is heard, and every other one stays as it was', () => {
  const a = tone(1000), not = a.map((x) => -x), b = tone(1000, 9)
  expect(mono([a, not])).toEqual(a)
  expect(mono([a, b])).toEqual(a.map((x, i) => x / 2 + b[i] / 2))
  expect(mono([a, not.map((x) => x * 0.9)])).toEqual(a.map((x, i) => x / 2 + Math.fround(not[i] * 0.9) / 2))
})

describe('what an independent review found before 2.4', () => {
  const params = newProject('x').parts[0].params, sound = (name: string, more = {}) => ({ id: name, name, updated: 5, data: { name, params, cables: [], ...more } })
  const names = async () => (await db.patches.toArray()).map((r) => r.name).sort()
  it('brings back a deleted sound that differs from another only in its macros, its words or its number', async () => {
    const macros = Array.from({ length: 4 }, (_, i) => ({ name: `M${i}`, value: 0.5, to: [{ param: 'filter.cutoff', from: 0, to: 1 }] })) as never
    await db.patches.bulkPut([sound('Pad'), sound('Pad 2', { macros }), sound('Pad 3', { tags: ['wide'], category: 'Pad' })])
    const b = await backupFile()
    await db.patches.bulkDelete(['Pad 2', 'Pad 3'])
    expect(await restoreBackup(b.data, [])).toMatchObject({ sounds: 2, here: 1 })
    expect(await names()).toEqual(['Pad', 'Pad 2', 'Pad 3'])
    expect(await restoreBackup(b.data, [])).toMatchObject({ sounds: 0, here: 3 })
    // Other words on a sound that is here do not make it another one.
    await db.patches.update('Pad', { data: { ...sound('Pad').data, tags: ['soft'], category: 'Pad' } })
    expect(await restoreBackup(b.data, [])).toMatchObject({ sounds: 0, here: 3 })
  })
  it('a damaged row is left out and named, and the rest is kept', async () => {
    await fill()
    await db.patches.put({ id: 'bad', name: 'Broken', updated: 1, data: { name: 'Broken' } } as never)
    await db.projects.put({ id: 'bad', name: 'Lost', updated: 1 } as never)
    await db.projects.put({ id: 'nameless', updated: 2, data: { ...newProject('Q') } } as never)
    const b = await backupFile()
    expect([b.projects, b.sounds, b.damaged.sort()]).toEqual([3, 1, ['Broken', 'Lost']])
    // Bringing it back beside the damaged rows works as well.
    expect(await restoreBackup(b.data, [])).toMatchObject({ projects: 0, sounds: 0, here: 4, bad: 0 })
    await elsewhere()
    expect(await restoreBackup(b.data, [])).toMatchObject({ projects: 3, sounds: 1, bad: 0 })
  })
  it('two projects that differ only in their name both come back', async () => {
    const p = newProject('Song')
    await saveProject(null, p); await saveProject(null, { ...p, name: 'Song copy' })
    const b = await backupFile()
    await elsewhere()
    expect(await restoreBackup(b.data, [])).toMatchObject({ projects: 2, here: 0 })
    expect((await db.projects.toArray()).map((r) => r.name).sort()).toEqual(['Song', 'Song copy'])
    expect(await restoreBackup(b.data, [])).toMatchObject({ projects: 0, here: 2 })
  })
  it('a project the list names many times is stored once', async () => {
    const list = { format: 'synth-01-backup', version: 1, made: '', recordings: [], sounds: [], projects: Array.from({ length: 50 }, () => ({ file: 'projects/a.json', updated: 5 })) }, bytes = (x: unknown) => new TextEncoder().encode(JSON.stringify(x))
    await saveProject(null, newProject('Song'))
    const row = (await db.projects.toArray())[0]
    await elsewhere()
    expect(await restoreBackup(await zip([{ name: 'backup.json', bytes: bytes(list) }, { name: 'projects/a.json', bytes: bytes(row.data) }]), [])).toMatchObject({ projects: 1, bad: 49 })
    expect(await db.projects.count()).toBe(1)
  })
  it('a file whose entries share their bytes, or whose projects swell beyond reason, is refused before anything is stored', async () => {
    const enc = (x: string) => new TextEncoder().encode(x), file = await zip([{ name: 'a.json', bytes: enc('{"a":1}') }, { name: 'b.json', bytes: enc('{"a":1}') }])
    const raw = new Uint8Array(await file.arrayBuffer()), v = new DataView(raw.buffer), at = v.getUint32(raw.length - 6, true), second = at + 46 + v.getUint16(at + 28, true) + v.getUint16(at + 30, true)
    expect((await unzip(new Blob([raw]), 1e6)).length).toBe(2)
    v.setUint32(second + 42, 0, true)
    await expect(unzip(new Blob([raw]), 1e6)).rejects.toMatchObject({ why: 'damaged' })
    // The size an entry claims is enough: nothing of it is unpacked.
    const list = { format: 'synth-01-backup', version: 1, made: '', recordings: [], sounds: [], projects: [{ file: 'p.json', updated: 5 }] }
    const big = new Uint8Array(await (await zip([{ name: 'backup.json', bytes: enc(JSON.stringify(list)) }, { name: 'p.json', bytes: enc('{}') }])).arrayBuffer()), w = new DataView(big.buffer), first = w.getUint32(big.length - 6, true)
    w.setUint32(first + 46 + w.getUint16(first + 28, true) + w.getUint16(first + 30, true) + 24, 65e6, true)
    await expect(restoreBackup(new Blob([big]), [])).rejects.toMatchObject({ why: 'large' })
    expect(await db.projects.count()).toBe(0)
  })
  it('projects and sounds that are tiny in the file and large once stored come to an end', async () => {
    const enc = (x: unknown) => new TextEncoder().encode(JSON.stringify(x)), list = { format: 'synth-01-backup', version: 1, made: '', recordings: [], projects: [], sounds: new Array(20000).fill(0) }
    await expect(restoreBackup(await zip([{ name: 'backup.json', bytes: enc(list) }]), [])).rejects.toMatchObject({ why: 'large' })
    expect(await db.patches.count()).toBe(0)
  })
  it('thousands of sounds of one name take seconds, and Stop ends it with nothing half done', async () => {
    const many = { format: 'synth-01-backup', version: 1, made: '', projects: [], recordings: [], sounds: Array.from({ length: 3000 }, (_, i) => ({ format: 'synth-01-patch', version: 2, name: 'Pad', params: { 'filter.cutoff': 100 + i }, cables: [] })) }
    const file = await zip([{ name: 'backup.json', bytes: new TextEncoder().encode(JSON.stringify(many)) }])
    const stop = new AbortController(), run = restoreBackup(file, [], { signal: stop.signal })
    setTimeout(() => stop.abort(), 100)
    await expect(run).rejects.toMatchObject({ name: 'AbortError' })
    expect(await db.patches.count()).toBe(0)
    expect(await restoreBackup(file, [])).toMatchObject({ sounds: 3000 })
    expect(new Set(await names()).size).toBe(3000)
  }, 20000)
})
