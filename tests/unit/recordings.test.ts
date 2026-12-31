import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { keep, nameOfSound } from '../../src/files/exact.ts'
import { newProject } from '../../src/project/schema.ts'
import { bringBack, db, deleteProject, saveProject } from '../../src/state/db.ts'
import { SHAPE, addRecording, allRecordings, bytesOf, change, keysIn, recordings, removeRecordings, shapeOf, soundOf, takeIn, usersOf } from '../../src/state/recordings.ts'

const tone = (n: number, by = 5) => Float32Array.from({ length: n }, (_, i) => Math.round(Math.sin(i / by) * 20000) / 32768 + 0)
beforeEach(async () => { await Promise.all([recordings.list.clear(), recordings.sound.clear(), db.projects.clear(), db.patches.clear()]) })

describe('recordings on this device', () => {
  it('come back exactly, in stereo too', async () => {
    const l = tone(3000), r = tone(3000, 8), { recording, known } = await addRecording([l, r], 44100, '  Rain on tin\n ')
    expect([known, recording.name, recording.channels, recording.frames, recording.size]).toEqual([false, 'Rain on tin', 2, 3000, 44 + 12000])
    expect(await soundOf(recording.key)).toEqual({ data: [l, r], rate: 44100 })
    expect(await soundOf('nothing')).toBeNull()
  })
  it('are stored once, and keep the name they were given', async () => {
    const a = await addRecording([tone(100)], 44100, 'First')
    await change(a.recording.key, { name: 'Door', star: true, tags: [' wood ', 'wood', ''] })
    const b = await addRecording([tone(100)], 44100, 'Second')
    expect(b).toMatchObject({ known: true, recording: { key: a.recording.key, name: 'Door', star: true, tags: ['wood'] } })
    expect(await allRecordings()).toHaveLength(1)
    expect((await addRecording([tone(100)], 48000, 'Faster')).known).toBe(false)
  })
  it('one whose sound was lost is made whole when the same sound comes again', async () => {
    const { recording: { key } } = await addRecording([tone(100)], 44100, 'Lost')
    await recordings.sound.delete(key)
    expect((await addRecording([tone(100)], 44100, 'Again')).known).toBe(false)
    expect([(await allRecordings()).map((r) => r.name), !!(await soundOf(key))]).toEqual([['Lost'], true])
  })
  it('from a file get their key from their sound, and nothing damaged comes in', async () => {
    const bytes = keep([tone(50)], 44100), { recording } = await takeIn(bytes, 'From a friend')
    expect(recording.key).toBe(await nameOfSound(bytes))
    expect(await bytesOf(recording.key)).toEqual(bytes)
    await expect(takeIn(bytes.slice(0, 60), 'Cut')).rejects.toMatchObject({ why: 'damaged' })
    expect(await allRecordings()).toHaveLength(1)
  })
  it('stay in use while the project that plays them can still be brought back', async () => {
    const { recording: { key } } = await addRecording([tone(50)], 44100, 'Rain'), p = newProject('Song')
    const { id } = await saveProject(null, { ...p, parts: p.parts.map((x) => ({ ...x, sampleKey: key })) }), row = await deleteProject(id, newProject())
    expect(await usersOf(key)).toEqual({ projects: ['Song (deleted)'], sounds: [] })
    await bringBack(row!)
    expect(await usersOf(key)).toEqual({ projects: ['Song'], sounds: [] })
  })
  it('name what uses them, and go only when told to', async () => {
    const { recording: { key } } = await addRecording([tone(50)], 44100, 'Used'), p = newProject('Song with rain')
    await saveProject(null, { ...p, parts: p.parts.map((x) => ({ ...x, sampleKey: key })) })
    await saveProject(null, newProject('Another'))
    expect(await usersOf(key)).toEqual({ projects: ['Song with rain'], sounds: [] })
    await removeRecordings([key])
    expect([await allRecordings(), await soundOf(key)]).toEqual([[], null])
  })
  it('a key is found wherever it stands', () => {
    const a = 'a'.repeat(64), b = 'b'.repeat(64)
    expect([...keysIn({ parts: [{ sampleKey: a, zones: [{ key: b }] }], name: 'c'.repeat(63), n: null })]).toEqual([a, b])
  })
  it('are drawn from their lowest and highest values, however short', () => {
    const d = new Float32Array(SHAPE * 4)
    d[0] = -1; d[5] = 0.5; d[SHAPE * 4 - 1] = 2
    const s = shapeOf([d])
    expect([s.length, s[0], s[1], s[2], s[3], s[SHAPE * 2 - 1]]).toEqual([SHAPE * 2, -127, 0, 0, 64, 127])
    expect(shapeOf([Float32Array.of(1)]).every((x) => x === 127)).toBe(true)
  })
})
