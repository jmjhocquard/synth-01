import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { newProject } from '../../src/project/schema.ts'
import { db, lastProject, loadSample, openStored, saveProject, storeSample } from '../../src/state/db.ts'
import { addNote, choosePattern, editPattern, endGesture, openProject, part, pattern, plug, redo, setFocus, setLane, setParam, setPatternLength, setState, state, toggleStep, touchJack, undo, unplug } from '../../src/state/store.ts'

beforeEach(() => openProject(newProject('T'), null))
describe('editing', () => {
  it('folds one knob turn into one undo step and restores it exactly', () => {
    const before = state().project
    for (let i = 0; i < 50; i++) setParam('filter.res', i / 100)
    endGesture()
    setParam('filter.res', 0.9)
    expect(state().past).toHaveLength(2)
    undo()
    expect(part().params['filter.res']).toBeCloseTo(0.49)
    undo()
    expect(state().project).toBe(before)
    redo()
    redo()
    expect(part().params['filter.res']).toBe(0.9)
  })
  it('clamps and snaps values', () => {
    setParam('filter.cutoff', 1e9)
    setParam('oscA.wave', 1.4)
    setParam('filter.res', Number.NaN)
    expect([part().params['filter.cutoff'], part().params['oscA.wave'], part().params['filter.res']]).toEqual([18000, 1, 0.15])
  })
  it('keeps parts independent', () => { setFocus(2); setParam('filter.res', 0.8); setFocus(0); expect(part().params['filter.res']).toBe(0.15) })
})
describe('patching', () => {
  it('connects, replaces, lifts and removes cables', () => {
    expect(plug('lfo1.out', 'filter.cv')).toBe(true)
    expect(plug('lfo2.out', 'filter.cv')).toBe(true)
    expect(part().cables.map((c) => c.from)).toEqual(['lfo2.out'])
    touchJack('in', 'filter.cv')
    expect([part().cables.length, state().pending]).toEqual([0, 'lfo2.out'])
    touchJack('in', 'vca.am')
    expect([part().cables[0].to, state().pending]).toEqual(['vca.am', null])
    unplug(part().cables[0].id)
    expect(part().cables).toHaveLength(0)
  })
  it('gives new cables colours that can be seen, never charcoal', () => {
    for (const to of ['filter.cv', 'oscA.fm', 'oscB.fm', 'vca.am', 'oscA.pwm', 'lfo2.rate']) plug('lfo1.out', to)
    expect(part().cables.length).toBeGreaterThan(4)
    expect(part().cables.map((c) => c.color)).not.toContain(2)
  })
  it('refuses an illegal cable and says why', () => {
    expect(plug('oscA.out', 'env1.gate')).toBe(false)
    expect(state().notices.at(-1)?.kind).toBe('error')
    expect(part().cables).toHaveLength(0)
  })
})
describe('patterns', () => {
  it('toggles steps, shortens and automates', () => {
    toggleStep(3, 64)
    expect(pattern().notes[0]).toMatchObject({ start: 3, pitch: 64 })
    toggleStep(3, 60)
    expect(pattern().notes).toHaveLength(0)
    setPatternLength(32)
    setState({ page: 1 })
    setPatternLength(16)
    expect(state().page).toBe(0)
    setLane('filter.cutoff', 2, 0.5)
    expect(pattern().lanes[0].values[2]).toBe(0.5)
    setLane('filter.cutoff', 2, null)
    expect(pattern().lanes).toHaveLength(0)
  })
  it('makes patterns on demand and stops at the note limit', () => {
    choosePattern(3)
    expect([part().patterns.length, part().active]).toEqual([4, 3])
    editPattern('', (p) => ({ ...p, notes: Array.from({ length: 512 }, (_, i) => ({ id: i + 1, start: 0, length: 1, pitch: 60, velocity: 1, accent: false, probability: 1 })) }))
    expect(addNote({ start: 1, pitch: 60 })).toBe(-1)
  })
})
describe('storage', () => {
  it('saves, reopens and remembers the last project', async () => {
    const { id } = await saveProject(null, newProject('Kept'))
    expect((await lastProject())?.project.name).toBe('Kept')
    expect((await openStored(id))?.name).toBe('Kept')
  })
  it('forks instead of overwriting another tab', async () => {
    const { id } = await saveProject(null, newProject('Shared'))
    const row = (await db.projects.get(id))!
    await db.projects.put({ ...row, updated: row.updated + 50, data: { ...row.data, name: 'Theirs' } })
    const r = await saveProject(id, newProject('Mine'))
    expect(r.forked).toBe(true)
    expect((await db.projects.get(id))?.data.name).toBe('Theirs')
    expect((await db.projects.get(r.id))?.name).toBe('Mine (this tab)')
  })
  it('stores a sample once', async () => {
    const data = new Float32Array([0, 0.5, -0.5])
    const a = await storeSample('a.wav', { data, rate: 44100, root: 0 }), b = await storeSample('b.wav', { data, rate: 44100, root: 0 })
    expect(a).toBe(b)
    expect(await loadSample(a)).toEqual({ data, rate: 44100, root: 0 })
  })
})
