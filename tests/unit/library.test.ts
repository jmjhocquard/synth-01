import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/audio/host.ts', () => ({ FIREFOX: false, host: { state: 'off', tele: new Float32Array(300), position: () => 0, configure() {}, sample: async () => null, onTele: () => () => {}, start: async () => true, heard: async () => true, send() {} } }))
const { ANY, browse, choices, choose, compare, duplicate, everything, keepSound, refreshOwn, setDetails, useOwn } = await import('../../src/ui/library.ts')
const { HOME, addSounds, db, deleteProject, freshName, storeSample } = await import('../../src/state/db.ts')
const { USER_SAMPLE } = await import('../../src/dsp/samples.ts')
const { four } = await import('../four.ts')
const { parseSounds, soundsJson } = await import('../../src/project/schema.ts')
const { editPart, endGesture, heard, openProject, part, setFocus, setParam, state, undo } = await import('../../src/state/store.ts')

const all = () => everything(), find = (f: Partial<typeof ANY>, favourites: string[] = [], recent: string[] = [], sort: 'kind' | 'name' | 'newest' = 'kind') => browse(all(), { ...ANY, ...f }, favourites, recent, sort).map((e) => e.name)
const load = (name: string) => choose(all().find((e) => e.name === name)!)
beforeEach(async () => { await db.patches.clear(); await db.samples.clear(); await db.projects.clear(); await refreshOwn(); openProject(four('One'), null) })

describe('finding a sound', () => {
  it('by genre, by words in any order, and by several choices at once', () => {
    expect(find({ q: 'shoegaze' })).toContain('Blanket')
    expect(find({ q: 'bass ACID' })).toEqual(find({ q: 'acid bass' }))
    const both = find({ family: 'Bass', genre: 'Drum & bass' })
    expect(both).toContain('Wasp in a jar')
    expect(both.length).toBeLessThan(find({ family: 'Bass' }).length)
    expect(find({ family: 'Bass', genre: 'Classical' })).toEqual([])
    expect(find({ made: 'Granular' }).length).toBeGreaterThan(3)
    for (const n of find({ voices: 'Stacked' })) expect(all().find((e) => e.name === n)!.params['control.mode']).toBe(3)
  })
  it('every choice that is offered finds something', () => {
    for (const [k, list] of Object.entries(choices(all()))) for (const [v] of list) expect(find({ [k]: v }).length, `${k} ${v}`).toBeGreaterThan(0)
  })
  it('recent sounds stay in the order they were used, whatever the sorting', () => {
    expect(find({ shelf: 'Recent' }, [], ['girder', 'kite', 'cellar'], 'name')).toEqual(['Girder', 'Kite string', 'Cellar door'])
    const names = find({}, [], [], 'name')
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
  })
})
describe('sounds of one’s own', () => {
  it('never take the name of another sound, and replacing one keeps its place', async () => {
    load('Girder')
    setParam('filter.cutoff', 333)
    expect(await keepSound('Girder', 'Bass', ['mine'])).toBe('Girder 2')
    const row = useOwn.getState().rows[0]
    expect([row.category, row.tags, find({ shelf: 'Yours', family: 'Bass' })]).toEqual(['Bass', ['mine'], ['Girder 2']])
    setParam('filter.cutoff', 444)
    expect(await keepSound('Girder 2', 'Bass', [], row.own)).toBe('Girder 2')
    expect(useOwn.getState().rows.map((e) => [e.id, e.params['filter.cutoff']])).toEqual([[row.id, 444]])
    expect(await keepSound('Girder 2', 'Bass', [])).toBe('Girder 3')
  })
  it('can be renamed and copied without changing how they sound', async () => {
    load('Kite string')
    await keepSound('Mine', 'Lead', [])
    const before = useOwn.getState().rows[0]
    expect(await setDetails(before.own!, 'Yours truly', 'Pad', ['slow'])).toBe('Yours truly')
    const now = useOwn.getState().rows[0]
    expect([now.id, now.category, now.params]).toEqual([before.id, 'Pad', before.params])
    expect(await duplicate(now)).toBe('Yours truly 2')
    expect(useOwn.getState().rows).toHaveLength(2)
  })
  it('numbers count on instead of piling up', () => {
    expect(freshName('A', [])).toBe('A')
    expect(freshName('A 2', ['A', 'A 2', 'A 3'])).toBe('A 4')
    expect(freshName('x'.repeat(40), ['x'.repeat(40)]).length).toBeLessThanOrEqual(40)
  })
  it('go to a file and come back, once', async () => {
    load('Girder')
    await keepSound('One of mine', 'Bass', ['heavy'])
    const file = JSON.parse(soundsJson(useOwn.getState().rows.map((e) => e.own!.data)))
    expect(await addSounds(parseSounds(file).sounds)).toBe(0)
    await db.patches.clear()
    expect(await addSounds(parseSounds(file).sounds)).toBe(1)
    await refreshOwn()
    expect(useOwn.getState().rows.map((e) => [e.name, e.category, e.tags])).toEqual([['One of mine', 'Bass', ['heavy']]])
    // One that carries the name of a sound that comes with the instrument gets a number.
    expect(await addSounds([{ ...parseSounds(file).sounds[0], name: 'Girder' }], ['Girder'])).toBe(1)
    // The same file again finds it under that number.
    expect(await addSounds([{ ...parseSounds(file).sounds[0], name: 'Girder' }], ['Girder'])).toBe(0)
    expect((await db.patches.toArray()).map((r) => r.name).sort()).toEqual(['Girder 2', 'One of mine'])
    file.sounds.push({ nonsense: true })
    expect(parseSounds(file)).toMatchObject({ bad: 1 })
    expect(() => parseSounds({ ...file, sounds: [{}] })).toThrow('None of the sounds')
  })
  it('bring their imported audio along, and keep it from being tidied away', async () => {
    const key = await storeSample('door.wav', { data: new Float32Array([0, 1, 0]), rate: 44100, root: 0 })
    editPart('', (p) => ({ ...p, sampleKey: key, sampleName: 'door.wav', params: { ...p.params, 'sampler.sample': USER_SAMPLE, 'mixer.sampler': 0.8 } }))
    await keepSound('Door', 'Effect', [])
    openProject(four('Other'), null)
    expect(part().sampleKey).toBeNull()
    load('Door')
    expect([part().sampleKey, part().sampleName]).toEqual([key, 'door.wav'])
    // A project that used the same audio goes; the sound still needs it.
    const p = four('Used it')
    p.parts[0].sampleKey = key
    await db.projects.put({ id: 'x', name: 'Used it', updated: 1, data: p })
    await deleteProject('x', four('Open'))
    expect(await db.samples.count()).toBe(1)
    // The file of a sound says nothing about audio that stays behind.
    expect(soundsJson(useOwn.getState().rows.map((e) => e.own!.data))).not.toContain(key)
  })
})
it('a deleted project takes its imported audio along, but not while another tab is open that may still play it', async () => {
  const p = four('Goes')
  p.parts[0].sampleKey = await storeSample('door.wav', { data: new Float32Array([0, 1, 0]), rate: 44100, root: 0 })
  const left = async (tabs: number) => {
    vi.stubGlobal('navigator', { locks: { query: async () => ({ held: [...Array.from({ length: tabs }, () => ({ name: HOME, mode: 'shared' })), { name: 'something else', mode: 'shared' }] }) } })
    await db.projects.put({ id: 'x', name: 'Goes', updated: 1, data: p })
    try { await deleteProject('x', four('Open')) } finally { vi.unstubAllGlobals() }
    return [await db.projects.count(), await db.samples.count()]
  }
  expect(await left(2)).toEqual([0, 1])
  expect(await left(1)).toEqual([0, 0])
})
describe('comparing with the original', () => {
  const cutoff = () => part().params['filter.cutoff'], sounding = (i = 0) => heard().parts[i].params['filter.cutoff']
  it('is heard and not saved: the project keeps the changes, and a change ends it', () => {
    load('Girder')
    const original = cutoff()
    setParam('filter.cutoff', 333)
    const was = state().past.length
    compare()
    expect([sounding(), cutoff(), state().past.length]).toEqual([original, 333, was])
    compare()
    expect([sounding(), state().compare]).toEqual([333, null])
    compare()
    endGesture()
    setParam('filter.cutoff', 500)
    expect([state().compare, sounding()]).toEqual([null, 500])
    undo()
    expect([state().compare, sounding()]).toEqual([null, 333])
  })
  it('stays with its own part', () => {
    load('Girder')
    setParam('filter.cutoff', 333)
    compare()
    setFocus(1)
    load('Cellar door')
    setParam('filter.cutoff', 444)
    expect(state().compare?.part).toBe(0)
    compare()
    expect([state().compare?.part, sounding(0), state().project.parts.map((p) => p.name).slice(0, 2), cutoff()]).toEqual([1, 333, ['Girder', 'Cellar door'], 444])
    compare()
    expect([sounding(1), state().project.parts[0].params['filter.cutoff']]).toEqual([444, 333])
  })
  it('does not outlive the project', () => {
    load('Girder')
    setParam('filter.cutoff', 333)
    compare()
    openProject(four('Next'), null)
    expect([state().compare, heard()]).toEqual([null, state().project])
  })
})

it('new words for a sound keep what another tab has saved under it, and one deleted there is not brought back', async () => {
  editPart('', (p) => ({ ...p, name: 'Pad' }))
  await keepSound('Pad', 'Pad', [])
  const row = useOwn.getState().rows[0].own!, other = (await db.patches.get(row.id))!
  await db.patches.put({ ...other, data: { ...other.data, params: { ...other.data.params, 'filter.cutoff': 9000 } } })
  expect(await setDetails(row, 'Soft pad', 'Pad', ['warm'])).toBe('Soft pad')
  expect((await db.patches.get(row.id))!.data).toMatchObject({ name: 'Soft pad', tags: ['warm'], params: { 'filter.cutoff': 9000 } })
  await db.patches.delete(row.id)
  expect(await setDetails(row, 'Again', 'Pad', [])).toBeNull()
  expect(await db.patches.count()).toBe(0)
})
