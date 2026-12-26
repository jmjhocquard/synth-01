import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { type Zone, LEAST, MAX_ZONES, answering, cleanSampling, keysOf, kitOf, nextId, tidy, tidyAll, wholeZone } from '../../src/sampling/zone.ts'
import { type Project, newProject, parsePatch, parseProject, patchJson, toFile } from '../../src/project/schema.ts'
import { USER_SAMPLE } from '../../src/dsp/samples.ts'
import { openIn22 } from '../schema-2.2.ts'

vi.mock('../../src/audio/host.ts', () => ({ host: { send: () => {}, configure: () => {}, sample: async () => null, rate: 48000 } }))
const { mono, playWith, setSampling, soundFor, storedKeys, zonesToEdit, missing } = await import('../../src/state/sampling.ts')
const { editPart, openProject, part, state, undo, setParam, endGesture } = await import('../../src/state/store.ts')
const { keepSnap, recall } = await import('../../src/state/engine.ts')
const { addRecording, recordings } = await import('../../src/state/recordings.ts')
const { db, storeSample } = await import('../../src/state/db.ts')

const key = (n: number) => n.toString(16).padStart(64, '0'), src = (n: number, frames = 1000) => ({ key: key(n), name: `Sound ${n}`, frames })
const through = (p: Project) => parseProject(JSON.parse(JSON.stringify(toFile(p))))

describe('a zone', () => {
  it('covers all of a recording and every key at first', () => {
    expect(wholeZone(src(1))).toMatchObject({ from: 0, to: 1000, lo: 0, hi: 127, root: 60, whole: false })
  })
  it('is put in an order that can be played, whatever its numbers were', () => {
    const x = tidy({ ...wholeZone(src(1)), from: 900.4, to: 100.6, lo: 80, hi: 20, force: [0.9, 0.2], loop: { from: 2000, to: -5, fade: 0, way: 'round' } })
    expect(x).toMatchObject({ from: 101, to: 900, lo: 20, hi: 80, force: [0.2, 0.9], loop: { from: 101, to: 900 } })
    // However it is pushed about, a loop stays inside its stretch and never gets too short to turn round.
    for (let i = 0; i < 500; i++) {
      const r = () => Math.round((Math.random() - 0.2) * 2000), y = tidy({ ...x, from: r(), to: r(), loop: { from: r(), to: r(), fade: 0, way: 'round' } }), l = y.loop!
      expect(y.from >= 0 && y.to - y.from >= LEAST && l.from >= y.from && l.to <= y.to && l.to - l.from >= LEAST, JSON.stringify(y)).toBe(true)
    }
    expect(tidy({ ...x, force: [0, 1] }).force).toBeUndefined()
  })
  it('answers to its keys and its force only', () => {
    const z: Zone[] = [wholeZone(src(1), { id: 0, lo: 40, hi: 50 }), wholeZone(src(2), { id: 1, lo: 50, hi: 60, force: [0.5, 1] })], on = (n: number, v: number) => answering(z, n, v).map((x) => x.id)
    expect([on(39, 1), on(40, 1), on(50, 0.4), on(50, 0.5), on(60, 1), on(61, 1)]).toEqual([[], [0], [0], [0, 1], [1], []])
  })
  it('in a kit has a key of its own, on which it sounds as recorded, and there are never more than fit', () => {
    const k = kitOf([src(1), src(2)])
    expect(k.zones.map((x) => [x.lo, x.hi, x.root, x.whole])).toEqual([[36, 36, 36, true], [37, 37, 37, true]])
    const many = kitOf(Array.from({ length: 300 }, (_, i) => src(i)), 0)
    expect(many.zones).toHaveLength(MAX_ZONES)
    expect(kitOf(Array.from({ length: 300 }, (_, i) => src(i))).zones.at(-1)!.hi).toBe(127)
    expect([nextId(k.zones), nextId([])]).toEqual([2, 0])
    expect(keysOf({ pick: 'turn', zones: [...k.zones, k.zones[0]] })).toEqual([key(1), key(2)])
  })
  it('gets a number of its own when two share one, and what cannot be read is no zone at all', () => {
    const z = wholeZone(src(1))
    expect(tidyAll({ pick: 'turn', zones: [z, z, { ...z, id: 9 }] }).zones.map((x) => x.id)).toEqual([0, 1, 2])
    expect(tidyAll({ pick: 'turn', zones: [{ ...z, id: 9 }, z] }).zones.map((x) => x.id)).toEqual([9, 0])
    for (const bad of [null, {}, { pick: 'turn', zones: [] }, { pick: 'both', zones: [z] }, { pick: 'turn', zones: [{ ...z, key: 'x' }] }, { pick: 'turn', zones: [{ ...z, gain: Number.NaN }] }, { pick: 'turn', zones: Array(MAX_ZONES + 1).fill(z) }]) expect(cleanSampling(bad)).toBeUndefined()
  })
})

describe('zones in files', () => {
  const p = (): Project => { const x = newProject('Zones'); x.parts[0].sampling = kitOf([src(1), src(2)]); x.parts[0].sampling!.zones[1].loop = { from: 10, to: 500, fade: 0.01, way: 'back and forth' }; return x }
  it('come back as they were, in an instrument and in a snapshot', () => {
    const x = p(), a = x.parts[0]
    a.snaps = [{ name: 'S', sound: 'x', params: a.params, cables: [], sampleKey: null, sampleName: null, sampling: a.sampling }]
    expect(through(x)).toEqual(x)
  })
  it('make a file that 2.2.1 refuses as newer, also when only a snapshot has them; without them it opens there', () => {
    const x = p(), only = newProject('Snap')
    only.parts[0].snaps = [{ name: 'S', sound: 'x', params: only.parts[0].params, cables: [], sampleKey: null, sampleName: null, sampling: x.parts[0].sampling }]
    for (const y of [x, only]) expect(() => openIn22(JSON.parse(JSON.stringify(toFile(y))))).toThrow('newer version of SYNTH-01')
    expect(openIn22(JSON.parse(JSON.stringify(toFile(newProject())))).parts).toHaveLength(4)
  })
  it('refuse a damaged file and mend an odd one', () => {
    const x = JSON.parse(JSON.stringify(p()))
    x.parts[0].sampling.zones[0].to = 0
    expect(parseProject(x).parts[0].sampling!.zones[0].to).toBe(LEAST)
    x.parts[0].sampling.zones[0].key = '../../etc'
    expect(() => parseProject(x)).toThrow('damaged')
  })
  it('stay out of a plain sound file, which could not bring the recordings', () => {
    const { params, cables, sampling } = p().parts[0], text = patchJson({ name: 'Kit', params, cables, sampling })
    expect(text).not.toContain('zones')
    expect(parsePatch(JSON.parse(text)).sampling).toBeUndefined()
  })
})

describe('recordings in an instrument', () => {
  beforeEach(async () => { openProject(newProject(), null); await Promise.all([recordings.list.clear(), recordings.sound.clear(), db.samples.clear()]) })
  const wave = (n = 400) => Float32Array.from({ length: n }, (_, i) => Math.sin(i / 9) / 2)
  it('one or several are put in by one step of Undo, and are heard at once', async () => {
    const a = (await addRecording([wave()], 44100, 'A')).recording, b = (await addRecording([wave(300)], 44100, 'B')).recording
    playWith([a, b], 'kit')
    expect([part().sampling!.zones.length, part().params['sampler.sample'], part().params['mixer.sampler']]).toEqual([2, USER_SAMPLE, 0.75])
    playWith([a, b], 'keyboard')
    expect(part().sampling!.zones).toMatchObject([{ key: a.key, to: 400, hi: 127 }])
    undo(); expect(part().sampling!.zones).toHaveLength(2)
    undo(); expect(part().sampling).toBeUndefined()
    playWith([], 'kit'); expect(part().sampling).toBeUndefined()
  })
  it('become the sound of an instrument that played something else, by one step of Undo', () => {
    editPart('', (p) => ({ ...p, name: 'Late stage piano', params: { ...p.params, 'mixer.a': 0.8, 'mixer.b': 0.12, 'env2.sustain': 0, 'filter.cutoff': 900 }, cables: [{ id: 'c', from: 'lfo1.out', to: 'filter.cv', amount: 1, color: 0 }] }))
    const before = part()
    expect(playWith([src(1)], 'keyboard')).toBe(true)
    const { params: v } = part()
    expect([v['mixer.a'], v['mixer.b'], v['mixer.sub'], v['mixer.noise'], v['mixer.grains'], v['mixer.sampler'], v['env2.sustain'], v['filter.cutoff']]).toEqual([0, 0, 0, 0, 0, 0.75, 1, 18000])
    expect([part().name, part().cables, part().patterns]).toEqual([part().sampling!.zones[0].name, [], before.patterns])
    undo(); expect(part()).toEqual(before)
  })
  it('keep the settings of an instrument that plays recordings already, and mix with a sound when they come from its sampler', () => {
    setParam('mixer.a', 0.5); endGesture()
    setSampling({ pick: 'turn', zones: [wholeZone(src(1))] })
    expect(part().params['mixer.a']).toBe(0.5)
    setParam('filter.cutoff', 700); endGesture()
    expect(playWith([src(2)], 'keyboard')).toBe(false)
    expect([part().params['filter.cutoff'], part().params['mixer.a'], part().sampling!.zones[0].key]).toEqual([700, 0.5, key(2)])
    // A built-in sample is a sound like any other.
    setParam('sampler.sample', 0); endGesture()
    expect(playWith([src(3)], 'keyboard')).toBe(true)
  })
  it('steps of one drag are one step of Undo, and a sampler that was turned down stays down', async () => {
    playWith([src(1)], 'keyboard')
    setParam('mixer.sampler', 0)
    endGesture()
    const z = part().sampling!.zones[0]
    for (const to of [900, 800, 700]) setSampling({ pick: 'turn', zones: [{ ...z, to }] }, 'end')
    endGesture()
    expect([part().sampling!.zones[0].to, part().params['mixer.sampler']]).toEqual([700, 0])
    undo(); expect(part().sampling!.zones[0].to).toBe(1000)
  })
  it('a snapshot brings its zones back', () => {
    playWith([src(1)], 'keyboard')
    keepSnap()
    playWith([src(2), src(3)], 'kit')
    recall(0, 0)
    expect(part().sampling!.zones.map((x) => x.key)).toEqual([key(1)])
  })
  it('a key is looked up among the recordings, then among the files from before 2.3', async () => {
    const now = (await addRecording([wave(), wave()], 48000, 'Stereo')).recording, old = await storeSample('old.wav', { data: wave(50), rate: 22050, root: 0 })
    expect([(await soundFor(now.key))!.data.length, (await soundFor(old))!.rate, await soundFor(key(9))]).toEqual([2, 22050, null])
    expect(await missing({ pick: 'turn', zones: [wholeZone(now), wholeZone(src(9))] })).toEqual([key(9)])
    const here = await storedKeys({ parts: [{ sampling: { pick: 'turn', zones: [wholeZone(now), wholeZone(src(9))] } }, {}] })
    expect([here(now.key), here(key(9))]).toEqual([true, false])
  })
  it('a file from before 2.3 becomes a zone, with a copy that 2.2 cannot delete', async () => {
    expect(await zonesToEdit()).toBeNull()
    const old = await storeSample('old.wav', { data: wave(50), rate: 22050, root: 0 })
    state().project.parts[0] = { ...part(), sampleKey: old, sampleName: 'old.wav' }
    const s = (await zonesToEdit())!
    expect(s.zones).toMatchObject([{ name: 'old.wav', to: 50 }])
    expect(await soundFor(s.zones[0].key)).toEqual({ data: [wave(50)], rate: 22050 })
    expect(await db.samples.count()).toBe(1)
  })
  it('two channels are mixed to one, halfway', () => {
    expect([...mono([new Float32Array([1, 0]), new Float32Array([0, -1])])]).toEqual([0.5, -0.5])
    const one = wave(); expect(mono([one])).toBe(one)
  })
})
