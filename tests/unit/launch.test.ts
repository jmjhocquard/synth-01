import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TELE } from '../../src/audio/protocol.ts'
import type { Cue } from '../../src/dsp/rack.ts'

const tele = new Float32Array(300), hear: (() => void)[] = [], sent: { t: string; cue?: Cue }[] = []
vi.mock('../../src/audio/host.ts', () => ({ FIREFOX: false, host: { state: 'running', tele, position: () => tele[TELE.pos], configure() {}, sample: async () => null, watch: () => () => {}, onTele: (f: () => void) => { hear.push(f); return () => {} }, start: async () => true, heard: async () => true, send: (m: { t: string }) => { sent.push(m) } } }))
vi.stubGlobal('window', globalThis)
vi.stubGlobal('addEventListener', () => {})
vi.stubGlobal('document', { addEventListener() {}, visibilityState: 'visible' })
const { boot, keepSnap, launch, noteOff, noteOn, panic, play, recall, record, stop } = await import('../../src/state/engine.ts')
const { four } = await import('../four.ts')
const { choosePattern, edit, openProject, part, plug, redo, setFocus, setParam, state, turn, undo } = await import('../../src/state/store.ts')

boot(() => four('L'))
/** The song has come to this step. */
const at = (pos: number) => { tele[TELE.playing] = 1; tele[TELE.pos] = pos; for (const f of hear) f() }
const active = () => state().project.parts.map((p) => p.active), cues = () => sent.filter((m) => m.t === 'cue').map((m) => m.cue)
beforeEach(async () => { stop(); openProject(four('L'), null); edit('', (p) => ({ ...p, mode: 'pattern' })); choosePattern(4); choosePattern(0); sent.length = 0 })

it('changes at once while nothing plays, and waits for the bar while something does', async () => {
  launch(1, 'bar')
  expect(active()).toEqual([1, 0, 0, 0])
  await play(0)
  at(5)
  launch(2, 'bar')
  expect(active()).toEqual([1, 0, 0, 0])
  expect(cues()).toEqual([[{ at: 16, pattern: 2 }, null, null, null]])
  at(15.9)
  expect(active()[0]).toBe(1)
  at(16.1)
  expect(active()[0]).toBe(2)
  expect(state().cue).toEqual([])
  // The engine hears no more of it than the arrangement.
  expect(cues()).toHaveLength(1)
})
it('is on time even just before the bar line, and follows the time signature', async () => {
  await play(0)
  at(15.999)
  launch(1, 'bar')
  expect(state().cue[0]).toEqual({ at: 32, pattern: 1 })
  edit('', (p) => ({ ...p, meter: '3/4' }))
  at(17)
  launch(1, 'bar')
  expect(state().cue[0]).toEqual({ at: 24, pattern: 1 })
})
it('can wait until the new pattern starts from its own first step', async () => {
  edit('', (p) => ({ ...p, parts: p.parts.map((x, i) => (i ? x : { ...x, patterns: x.patterns.map((q, k) => (k === 1 ? { ...q, length: 64 } : q)) })) }))
  await play(0)
  at(20)
  launch(1, 'top')
  expect(state().cue[0]).toEqual({ at: 64, pattern: 1 })
})
it('changes every part in one step of Undo, and lets another press or another way of choosing win', async () => {
  await play(0)
  at(2)
  launch(1, 'bar', [0, 1, 2, 3])
  setFocus(2)
  launch(3, 'bar')
  setFocus(0)
  launch(0, 'bar')
  expect(state().cue).toEqual([null, { at: 16, pattern: 1 }, { at: 16, pattern: 3 }, { at: 16, pattern: 1 }])
  setFocus(1)
  choosePattern(4)
  expect(state().cue[1]).toBeNull()
  at(16)
  expect(active()).toEqual([0, 4, 3, 1])
  expect(state().past.length).toBeGreaterThan(0)
})
it('is forgotten by Stop, by another project and when the song takes over', async () => {
  for (const end of [stop, () => openProject(four('M'), null), () => edit('', (p) => ({ ...p, mode: 'song' }))]) {
    edit('', (p) => ({ ...p, mode: 'pattern' }))
    await play(0)
    at(1)
    launch(1, 'bar')
    expect(state().cue).toHaveLength(4)
    end()
    expect(state().cue).toEqual([])
    at(17)
    expect(active()[0]).toBe(0)
    stop()
  }
})
it('starts at its first step also when its length does not fit the bar', async () => {
  for (const [length, meter, from, at0] of [[12, '4/4', 17, 24], [6, '4/4', 1, 6], [8, '3/4', 9, 16], [4, '4/4', 1, 16]] as const) {
    edit('', (p) => ({ ...p, meter, parts: p.parts.map((x, i) => (i ? x : { ...x, active: 0, patterns: x.patterns.map((q, k) => (k === 1 ? { ...q, length } : q)) })) }))
    await play(0)
    at(from)
    launch(1, 'top')
    expect(state().cue[0]).toEqual({ at: at0, pattern: 1 })
    stop()
  }
})
it('stops waiting when the open pattern is chosen at once, and when the song starts again', async () => {
  await play(0)
  at(2)
  launch(1, 'bar')
  launch(0, 'now')
  expect(state().cue).toEqual([])
  launch(1, 'bar')
  await play(0)
  expect(state().cue).toEqual([])
})
it('leaves Redo alone when nothing changes', () => {
  setParam('filter.cutoff', 500)
  undo()
  choosePattern(0)
  launch(0, 'now')
  redo()
  expect(part().params['filter.cutoff']).toBe(500)
})

describe('recording while a pattern waits', () => {
  it('writes a key pressed a little early into the pattern that takes over, new or not', async () => {
    for (const to of [1, 6]) {
      openProject(four('R'), null)
      choosePattern(1)
      choosePattern(0)
      await record()
      at(5)
      launch(to, 'bar')
      sent.length = 0
      at(15.8)
      noteOn('kb:a', 60, 0.8)
      at(17)
      noteOff('kb:a')
      const [old, next] = [part().patterns[0], part().patterns[to]]
      expect([old.notes.length, next.notes.length, part().active]).toEqual([0, 1, to])
      expect(next.notes[0].start).toBe(0)
      expect(sent.find((m) => m.t === 'skip')).toMatchObject({ pattern: to, at: 16 })
      stop()
    }
  })
  it('keeps a switch where it was set until the end of the pattern, and does not record a new variation', async () => {
    await record()
    at(5.5)
    setParam('arp.on', 1)
    const lane = part().patterns[0].lanes.find((l) => l.param === 'arp.on')!
    expect(lane.values.slice(0, 16)).toEqual([0, 0, 0, 0, 0, ...Array(11).fill(1)])
    turn('', { 'filter.cutoff': 300 })
    expect(part().patterns[0].lanes).toHaveLength(1)
    stop()
  })
  it('forgets a key still down when another project is opened', async () => {
    await record()
    at(1)
    noteOn('midi:1', 60, 0.8)
    const other = four('Other')
    other.parts[0].patterns[0].notes = [{ id: 1, start: 0, length: 8, pitch: 60, velocity: 0.8, accent: false, probability: 1 }]
    openProject(other, null)
    noteOff('midi:1')
    await record()
    at(3)
    stop()
    expect(part().patterns[0].notes[0].length).toBe(8)
  })
})

describe('a glide to a snapshot', () => {
  const ready = () => { keepSnap(); setParam('filter.cutoff', 200); setParam('filter.res', 0.9) }
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] }); return () => { panic(); vi.useRealTimers() } })
  it('is one step of Undo, whatever is turned in another part meanwhile', () => {
    ready()
    const was = part().params, past = state().past.length
    recall(0, 8)
    setFocus(1)
    for (let i = 0; i < 50; i++) { vi.advanceTimersByTime(40); setParam('filter.cutoff', 300 + i) }
    expect(state().past.length).toBe(past + 2)
    vi.advanceTimersByTime(20000)
    expect(state().project.parts[0].params).toEqual(state().project.parts[0].snaps![0].params)
    undo()
    undo()
    expect(state().project.parts[0].params).toEqual(was)
  })
  it('ends where a cable is plugged in, and keeps the cable', () => {
    ready()
    recall(0, 32)
    vi.advanceTimersByTime(400)
    expect(plug('lfo2.out', 'oscB.pitch')).toBe(true)
    const then = part().params
    vi.advanceTimersByTime(4000)
    expect(part().cables.map((c) => c.from)).toContain('lfo2.out')
    expect(part().params).toEqual(then)
  })
  it('goes on in one part while another part gets its own, and ends with Panic', () => {
    ready()
    recall(0, 4)
    setFocus(1)
    ready()
    recall(0, 0)
    vi.advanceTimersByTime(20000)
    for (const i of [0, 1]) expect(state().project.parts[i].params).toEqual(state().project.parts[i].snaps![0].params)
    setParam('filter.cutoff', 200)
    recall(0, 32)
    vi.advanceTimersByTime(400)
    panic()
    const then = state().project
    vi.advanceTimersByTime(4000)
    expect(state().project).toBe(then)
  })
})
it('sends the engine only what it plays by', async () => {
  for (let i = 0; i < 8; i++) keepSnap()
  sent.length = 0
  edit('', (p) => ({ ...p, tempo: 90 }))
  await vi.waitFor(() => expect(sent.length).toBeGreaterThan(0))
  expect(JSON.stringify(sent)).not.toContain('snaps')
})
it('patterns launched one after another while the song plays are one step of Undo, and work before and after them has steps of its own', async () => {
  edit('', (p) => ({ ...p, tempo: 101, mode: 'pattern' }))
  await play(0)
  for (let i = 0; i < 150; i++) launch(i % 2, 'now')
  edit('', (p) => ({ ...p, tempo: 102 }))
  const at = state().past.length
  undo()
  expect(state().project.tempo).toBe(101)
  undo()
  expect([state().past.length, state().project.tempo]).toEqual([at - 2, 101])
})
