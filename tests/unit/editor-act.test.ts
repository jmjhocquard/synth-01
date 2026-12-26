import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { equalParts, cutAt, addCut, dropCut } from '../../src/sampling/slices.ts'
import { cutOut } from '../../src/sampling/change.ts'
import { type Sampling, wholeZone } from '../../src/sampling/zone.ts'
import { MAX_PATTERNS, newProject } from '../../src/project/schema.ts'
import { swung } from '../../src/dsp/score.ts'

const listen = vi.fn()
vi.mock('../../src/audio/host.ts', () => ({ host: { send: () => {}, hush: () => {}, configure: () => {}, sample: async () => null, rate: 48000, listen } }))
const { marksFor, mine, put, recut, remake, sliced, used, withZone, wouldStray, writePhrase } = await import('../../src/ui/editor/act.ts')
const { forget, prepare, soundOnce } = await import('../../src/ui/editor/sound.ts')
const { addNotes, deleteInstrument, addInstrument, edit, openProject, part, redo, seat, state, undo } = await import('../../src/state/store.ts')
const { addRecording, recordings } = await import('../../src/state/recordings.ts')

const R = 48000, KEY = 'a'.repeat(64), note = (start: number, pitch: number) => ({ start, pitch, length: 1, velocity: 0.8, accent: false, probability: 1 })
const whole = (frames = 4 * R): Sampling => ({ pick: 'turn', zones: [wholeZone({ key: KEY, name: 'Loop', frames })] })
const four = (): Sampling => ({ pick: 'turn', zones: cutAt(equalParts(0, 4 * R, 4), 4 * R, whole().zones[0]) })
const steps = () => state().past.length
beforeEach(async () => { openProject(newProject('Test'), null); await recordings.list.clear(); await recordings.sound.clear(); forget(); listen.mockClear() })

describe('a change of zones', () => {
  it('made by one movement of the hand is one step of Undo, however long the hand rests', async () => {
    put(seat(), four())
    const before = part().sampling
    vi.useFakeTimers({ toFake: ['performance'] })
    try {
      for (let i = 0; i < 5; i++) { put(seat(), withZone(part().sampling!, 0, { from: 100 * (i + 1) }), i ? 'more' : 'first'); vi.advanceTimersByTime(2000) }
    } finally { vi.useRealTimers() }
    expect([steps(), part().sampling!.zones[0].from]).toEqual([2, 500])
    undo()
    expect(part().sampling).toEqual(before)
    redo()
    expect(part().sampling!.zones[0].from).toBe(500)
  })
  it('that goes on after an Undo, or without having begun, gets a step of its own', () => {
    put(seat(), four())
    put(seat(), four(), 'first')
    put(seat(), withZone(four(), 0, { from: 50 }), 'more')
    expect(steps()).toBe(2)
    undo()
    put(seat(), withZone(four(), 0, { from: 80 }), 'more')
    expect(steps()).toBe(2)
    undo()
    expect(part().sampling!.zones[0].from).toBe(0)
  })
  it('that changes nothing is none, and one for an instrument that is gone does nothing', () => {
    put(seat(), four())
    expect([put(seat(), four()), steps()]).toEqual([false, 1])
    addInstrument()
    const slot = seat()
    deleteInstrument(1)
    const now = state().project
    expect([put(slot, whole()), mine(slot), state().project === now]).toEqual([false, undefined, true])
  })
})

describe('slices and the notes that play them', () => {
  it('a marker more or less is told to the notes that would play another slice', () => {
    put(seat(), four())
    addNotes([note(0, 36), note(4, 37), note(8, 38), note(12, 39), note(14, 70)])
    // Cutting the second in two moves the third and the fourth one key up. Notes on keys without a slice do not count.
    expect(wouldStray(part(), { pick: 'turn', zones: addCut(part().sampling!.zones, KEY, 1.5 * R)! })).toEqual({ notes: 2, patterns: 1 })
    expect(wouldStray(part(), { pick: 'turn', zones: dropCut(part().sampling!.zones, 1) })).toEqual({ notes: 3, patterns: 1 })
    expect(wouldStray(part(), { pick: 'turn', zones: addCut(part().sampling!.zones, KEY, 3.5 * R)! })).toEqual({ notes: 0, patterns: 0 })
  })
  it.each([true, false])('one Undo brings markers, keys and notes back together, with the notes taken along: %s', (along) => {
    put(seat(), four())
    addNotes([note(0, 36), note(4, 37), note(8, 38), note(12, 39)])
    const { sampling, patterns } = part(), was = steps()
    recut(seat(), { pick: 'turn', zones: addCut(sampling!.zones, KEY, 1.5 * R)! }, along)
    expect(part().sampling!.zones.map((z) => z.lo)).toEqual([36, 37, 38, 39, 40])
    expect(part().patterns[0].notes.map((n) => n.pitch)).toEqual(along ? [36, 37, 39, 40] : [36, 37, 38, 39])
    expect(steps()).toBe(was + 1)
    undo()
    expect([part().sampling, part().patterns]).toEqual([sampling, patterns])
    // The same for a marker that is deleted: its note goes with the sound it joined.
    recut(seat(), { pick: 'turn', zones: dropCut(sampling!.zones, 1) }, along)
    expect(part().patterns[0].notes.map((n) => n.pitch)).toEqual(along ? [36, 36, 37, 38] : [36, 37, 38, 39])
    undo()
    expect([part().sampling, part().patterns]).toEqual([sampling, patterns])
  })
  it('and their phrase are one step of Undo, also when nothing was sliced before', () => {
    edit('', (p) => ({ ...p, swing: 0.6 }))
    const { sampling, patterns, params } = part(), was = steps()
    expect(writePhrase(seat(), four(), 32, 'open')).toBe(true)
    const p = part(), n = p.patterns[p.active]
    expect([steps(), p.sampling!.zones.length, n.length, n.notes.map((x) => x.pitch)]).toEqual([was + 1, 4, 32, [36, 37, 38, 39]])
    // Swing would move them, so they are written where swing brings them to the right place.
    expect(n.notes.map((x) => Math.round(swung(x.start, 0.6) * 100) / 100)).toEqual([0, 8, 16, 24])
    undo()
    expect([part().sampling, part().patterns, part().params]).toEqual([sampling, patterns, params])
    redo()
    expect([part().sampling!.zones.length, part().patterns[0].notes.length]).toEqual([4, 4])
  })
  it('go into a pattern of their own when that is wanted, and say so when there is none left', () => {
    addNotes([note(0, 60)])
    writePhrase(seat(), four(), 16, 'new')
    expect([part().patterns.length, part().active, part().patterns[0].notes.length, part().patterns[1].notes.length]).toEqual([2, 1, 1, 4])
    undo()
    expect([part().patterns.length, part().active, part().sampling]).toEqual([1, 0, undefined])
    edit('', (p) => ({ ...p, parts: p.parts.map((x) => ({ ...x, patterns: Array.from({ length: MAX_PATTERNS }, () => x.patterns[0]) })) }))
    const now = state().project
    expect([writePhrase(seat(), four(), 16, 'new'), state().project === now]).toEqual([false, true])
  })
  it('cover what was in use, and those that stay keep their settings', async () => {
    const s = four(), x = await prepare(KEY, 'Loop', [new Float32Array(4 * R)], R), louder = withZone(s, 1, { gain: 5 })
    expect(used(s.zones.slice(1, 3), KEY)).toEqual([R, 3 * R])
    const to = sliced(louder, louder.zones[2], marksFor({ by: 'parts', parts: 8 }, x, 0, 4 * R, 120))
    expect(to.zones.map((z) => [z.from / R, z.gain])).toEqual([[0, 0], [0.5, 0], [1, 5], [1.5, 0], [2, 0], [2.5, 0], [3, 0], [3.5, 0]])
    // At 120, a quarter is half a second. Silence has one beginning.
    expect([marksFor({ by: 'beat', steps: 4 }, x, 0, 4 * R, 120).length, marksFor({ by: 'sound', sense: 0.5 }, x, 0, 4 * R, 120)]).toEqual([8, [0]])
  })
})

describe('a new recording made of another', () => {
  const tone = (n: number, by = 0.5) => Float32Array.from({ length: n }, (_, i) => Math.sin(i * 0.05) * by)
  it('takes the place of the first in the zones it was made for, and one Undo brings the first back', async () => {
    const { recording: r } = await addRecording([tone(9000)], R, 'Tone'), x = (await soundOnce(r.key))!
    put(seat(), { pick: 'turn', zones: cutAt([0, 3000, 6000], 9000, wholeZone(r)) })
    const s = part().sampling!, was = steps()
    expect(await remake(seat(), s, x, new Set([1]), 'Tone, cut', () => cutOut(x.data, 3000, 6000))).toBe(true)
    const [a, b, c] = part().sampling!.zones
    expect([a.key === r.key, c.key === r.key, b.key === r.key, b.from, b.to, b.lo, steps()]).toEqual([true, true, false, 0, 3000, 37, was + 1])
    expect((await soundOnce(b.key))!.data[0]).toEqual(tone(9000).slice(3000, 6000))
    // The first is as it was.
    expect((await soundOnce(r.key))!.data[0]).toEqual(tone(9000))
    undo()
    expect(part().sampling).toEqual(s)
  })
  it('that is stopped leaves the project and the library as they were', async () => {
    const { recording: r } = await addRecording([tone(9000)], R, 'Tone'), x = (await soundOnce(r.key))!
    put(seat(), { pick: 'turn', zones: [wholeZone(r)] })
    const now = state().project
    await expect(remake(seat(), part().sampling!, x, new Set([0]), 'x', () => Promise.reject(new DOMException('Stopped', 'AbortError')))).rejects.toThrow()
    expect([state().project === now, await recordings.list.count()]).toEqual([true, 1])
  })
  it('that comes when another project is open stays out of it, and in the library', async () => {
    const { recording: r } = await addRecording([tone(9000)], R, 'Tone'), x = (await soundOnce(r.key))!
    put(seat(), { pick: 'turn', zones: [wholeZone(r)] })
    const s = part().sampling!
    expect(await remake(seat(), s, x, new Set([0]), 'Late', async () => { openProject(newProject('Other'), null); return cutOut(x.data, 0, 5000) })).toBe(false)
    expect([part().sampling, await recordings.list.count(), state().past.length]).toEqual([undefined, 2, 0])
  })
})

describe('the sound of a recording', () => {
  it('is loaded once, with its picture and its name, and folded to what the engine plays', async () => {
    const l = new Float32Array(200000).fill(0.5), { recording: r } = await addRecording([l, l.map(() => 0.25)], 44100, 'Wide'), get = vi.spyOn(recordings.sound, 'get')
    const [a, b] = await Promise.all([soundOnce(r.key), soundOnce(r.key)])
    expect([a === b, get.mock.calls.length, a!.name, a!.rate, a!.data.length, a!.mono[7], a!.peaks.frames]).toEqual([true, 1, 'Wide', 44100, 2, 0.375, 200000])
    get.mockRestore()
  })
  it('that is not here is null, and is looked for again the next time', async () => {
    const d = [new Float32Array(500).fill(0.1)], { recording: r } = await addRecording(d, R, 'Short')
    await recordings.sound.clear()
    expect(await soundOnce(r.key)).toBeNull()
    await addRecording(d, R, 'Short')
    expect((await soundOnce(r.key))!.data[0]).toHaveLength(500)
  })
  it('makes no sound by itself', () => expect(listen).not.toHaveBeenCalled())
})
