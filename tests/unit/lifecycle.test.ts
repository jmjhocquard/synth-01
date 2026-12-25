import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/** The audio thread, replaced by a list of what it was sent, and a browser that lets sound out when the test says so. */
const wire = vi.hoisted(() => ({ pos: 0, sent: [] as Record<string, unknown>[], state: 'running', watchers: [] as (() => void)[], heard: async (): Promise<boolean> => true, parts: null as null | { ready(): void; failed(): void } }))
vi.mock('../../src/audio/host.ts', () => ({
  FIREFOX: false,
  host: {
    get state() { return wire.state },
    tele: new Float32Array(300), position: () => wire.pos, sample: async () => null, onTele: () => () => {}, onEnded() {}, onPreviewed(_: number) {},
    configure(p: { ready(): void; failed(): void }) { wire.parts = p }, watch: (f: () => void) => void wire.watchers.push(f),
    start: async () => true, heard: () => wire.heard(), send: (m: Record<string, unknown>) => void wire.sent.push(m),
  },
}))
for (const t of ['window', 'document']) vi.stubGlobal(t, { addEventListener() {}, setTimeout, visibilityState: 'visible' })
vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} })
const engine = await import('../../src/state/engine.ts')
const { host } = await import('../../src/audio/host.ts')
const { newProject } = await import('../../src/project/schema.ts')
const { edit, editPart, loadPatch, openProject, part, redo, setFocus, setParam, setState, state, undo } = await import('../../src/state/store.ts')
const { audition, choose, compare, everything } = await import('../../src/ui/library.ts')
const { setUi } = await import('../../src/ui/ui.ts')
const { USER_SAMPLE } = await import('../../src/dsp/samples.ts')
await engine.boot(() => newProject('T'))

const kinds = () => wire.sent.map((m) => m.t)
const settle = () => new Promise((r) => setTimeout(r))
const to = (s: string) => { wire.state = s; for (const f of wire.watchers) f() }
const sound = (id: string) => everything().find((e) => e.id === id)!
/** The browser holds the sound back until the returned function is called. */
const holdBack = () => { let go = (_: boolean) => {}; const p = new Promise<boolean>((r) => { go = r }); wire.heard = () => p; wire.state = 'off'; return go }
beforeEach(async () => {
  wire.heard = async () => true
  to('running')
  setState({ hold: false, chord: 'off', lock: false, notices: [] })
  setUi({ autoPreview: false })
  openProject(newProject('T'), null)
  engine.panic()
  await settle()
  wire.sent.length = 0
})

describe('choosing a sound', () => {
  it('replaces the old one as a whole and plays nothing', () => {
    choose(sound('harbour'))
    expect(kinds().filter((t) => t !== 'sample')).toEqual(['swap'])
    wire.sent.length = 0
    choose(sound('cloud'))
    expect(wire.sent.find((m) => m.t === 'swap')).toMatchObject({ waits: true })
    choose(sound('kite'))
    expect(wire.sent.findLast((m) => m.t === 'swap')).toMatchObject({ waits: false })
    expect(state().previewing).toBeNull()
  })
  it('compared with its original, it is exchanged there and back, and the engine ends on what the project holds', () => {
    choose(sound('girder'))
    setParam('filter.cutoff', 333)
    wire.sent.length = 0
    compare()
    expect(wire.sent.filter((m) => m.t === 'swap')).toMatchObject([{ part: 0, params: { 'filter.cutoff': sound('girder').params['filter.cutoff'] } }])
    compare()
    expect(wire.sent.findLast((m) => m.t === 'swap')).toMatchObject({ params: { 'filter.cutoff': 333 } })
    compare()
    wire.sent.length = 0
    setParam('filter.cutoff', 500)
    expect(wire.sent.filter((m) => m.t !== 'sample')).toMatchObject([{ t: 'swap', params: { 'filter.cutoff': 500 } }])
    // Another project in the middle of a comparison is sent once, whole.
    compare()
    wire.sent.length = 0
    openProject(newProject('Next'), null)
    expect(kinds().filter((t) => t === 'swap' || t === 'score')).toEqual(['score'])
  })
  it('also by Undo and Redo, while a new name or a turned knob replaces nothing', () => {
    choose(sound('kite'))
    undo()
    redo()
    expect(kinds().filter((t) => t === 'swap').length).toBe(3)
    wire.sent.length = 0
    editPart('', (p) => ({ ...p, name: 'Mine' }))
    editPart('', (p) => ({ ...p, params: { ...p.params, 'filter.res': 0.5 } }))
    expect(kinds()).toEqual(['param'])
  })
  it('ends a note that is being recorded there, not at Stop', async () => {
    await engine.record()
    wire.pos = 4
    engine.noteOn('kb:KeyA', 60, 0.8)
    wire.pos = 5.5
    choose(sound('kite'))
    wire.pos = 14
    engine.noteOff('kb:KeyA')
    engine.stop()
    wire.pos = 0
    expect(part().patterns[part().active].notes.map((n) => n.length)).toEqual([1.5])
  })
  it('lets go of the keys of that part only', () => {
    engine.noteOn('kb:KeyA', 60, 0.8)
    setFocus(1)
    engine.noteOn('kb:KeyS', 64, 0.8)
    loadPatch(sound('kite'))
    expect([...engine.soundingNotes()]).toEqual([])
    wire.sent.length = 0
    engine.noteOff('kb:KeyS')
    expect(kinds()).toEqual([])
  })
  it('previews only when the player asked for that, and never over the song', async () => {
    setUi({ autoPreview: true })
    choose(sound('kite'))
    await settle()
    expect(kinds()).toContain('preview')
    wire.sent.length = 0
    await engine.play()
    choose(sound('cellar'))
    await settle()
    expect(kinds()).not.toContain('preview')
  })
})
describe('a preview', () => {
  it('of a sound made with an imported file never claims to be ready without it', async () => {
    const e = sound('cloud')
    audition({ ...e, id: 'own:1', params: { ...e.params, 'sampler.sample': USER_SAMPLE } })
    await settle()
    expect(wire.sent.find((m) => m.t === 'preview')).toMatchObject({ job: { sample: true } })
    expect(wire.sent.find((m) => m.t === 'previewSample')).toMatchObject({ data: null })
  })
  it('changes nothing in the project, and the same button ends it', async () => {
    const before = state().project
    audition(sound('kite'))
    await settle()
    expect([state().previewing, kinds()]).toEqual(['kite', ['preview']])
    audition(sound('kite'))
    expect([state().previewing, kinds()]).toEqual([null, ['preview', 'previewStop']])
    expect(state().project).toBe(before)
  })
  it('that waited for the sound to start gives way to the next one', async () => {
    const go = holdBack()
    audition(sound('kite'))
    audition(sound('cellar'))
    go(true)
    await settle()
    expect(wire.sent.filter((m) => m.t === 'preview').length).toBe(1)
    expect(state().previewing).toBe('cellar')
  })
  it('that ended by itself frees its button; the end of an older one does not', async () => {
    audition(sound('kite'))
    await settle()
    const first = (wire.sent.find((m) => m.t === 'preview') as unknown as { job: { id: number } }).job.id
    audition(sound('cellar'))
    await settle()
    host.onPreviewed(first)
    expect(state().previewing).toBe('cellar')
    host.onPreviewed((wire.sent.findLast((m) => m.t === 'preview') as unknown as { job: { id: number } }).job.id)
    expect(state().previewing).toBeNull()
  })
  it.each([['Stop', () => engine.stop()], ['Panic', () => engine.panic()], ['Play', () => engine.play()], ['another project', () => openProject(newProject('U'), null)]] as const)('ends with %s', async (_, end) => {
    audition(sound('kite'))
    await settle()
    wire.sent.length = 0
    await end()
    expect(state().previewing).toBeNull()
    expect(kinds().some((t) => t === 'previewStop' || t === 'panic')).toBe(true)
  })
})
describe('what waits for the sound to start', () => {
  it.each([['Stop', () => engine.stop()], ['Panic', () => engine.panic()], ['another project', () => openProject(newProject('U'), null)]] as const)('comes to nothing after %s', async (_, end) => {
    const go = holdBack()
    void engine.play()
    engine.noteOn('kb:KeyA', 60, 0.8)
    engine.noteOn('flat:1', 62, 0.8)
    engine.noteOff('flat:1')
    audition(sound('kite'))
    end()
    wire.sent.length = 0
    go(true)
    await settle()
    expect(kinds()).toEqual([])
    expect([state().playing, state().previewing]).toEqual([false, null])
  })
  it('a key held down plays although Play was pressed after it', async () => {
    const go = holdBack()
    engine.noteOn('kb:KeyA', 60, 0.8)
    void engine.play()
    go(true)
    await settle()
    expect(kinds()).toContain('on')
    expect(kinds()).toContain('play')
  })
  it('says so when the sound came too late for Play', async () => {
    const go = holdBack()
    void engine.play()
    go(false)
    await settle()
    expect(state().notices.at(-1)?.text).toMatch(/press Play again/i)
  })
  it.each([['before', true], ['after', false]] as const)('a preview asked for %s Play leaves its button free when the browser refuses both', async (_, first) => {
    const go = holdBack()
    if (first) audition(sound('kite'))
    void engine.play()
    if (!first) audition(sound('kite'))
    go(false)
    await settle()
    expect(state().previewing).toBeNull()
  })
  it('is dropped when the browser keeps the sound back, not played later', async () => {
    const go = holdBack()
    void engine.play()
    engine.noteOn('kb:KeyA', 60, 0.8)
    audition(sound('kite'))
    go(false)
    await settle()
    expect(kinds().filter((t) => t === 'play' || t === 'on' || t === 'preview')).toEqual([])
    expect([state().playing, state().previewing]).toEqual([false, null])
  })
})
describe('an interruption', () => {
  it('pauses the song, ends every note and starts nothing when the sound is back', async () => {
    await engine.play()
    engine.noteOn('kb:KeyA', 60, 0.8)
    to('interrupted')
    expect([state().playing, state().paused, engine.soundingNotes().size]).toEqual([false, true, 0])
    expect(kinds()).toContain('panic')
    expect(state().notices.at(-1)!.text).toMatch(/paused/)
    wire.sent.length = 0
    to('starting')
    wire.parts!.ready()
    to('running')
    await settle()
    expect(kinds().filter((t) => t === 'play' || t === 'on' || t === 'preview')).toEqual([])
    await engine.play()
    expect([state().playing, state().paused]).toEqual([true, false])
  })
  it.each([['an interruption', () => to('interrupted')], ['another project', () => openProject(newProject('U'), null)]] as const)('%s puts the bend wheel back, as the engine does', (_, act) => {
    engine.bend(1)
    act()
    expect(engine.wheels.bend).toBe(0)
  })
  it('of a stopped instrument says nothing and pauses nothing', () => {
    to('suspended')
    expect([state().paused, state().notices]).toEqual([false, []])
  })
})
describe('Stop', () => {
  it('lets go of keys that Hold kept down, but not of those under a finger', () => {
    engine.setHold(true)
    engine.noteOn('kb:KeyA', 60, 0.8)
    engine.noteOff('kb:KeyA')
    engine.stop()
    expect(engine.soundingNotes().size).toBe(0)
    engine.noteOn('kb:KeyS', 62, 0.8)
    engine.stop()
    expect([...engine.soundingNotes()]).toEqual([62])
  })
  it('goes back to the start, Pause does not', async () => {
    await engine.play()
    engine.pause()
    expect([state().playing, state().paused]).toEqual([false, true])
    engine.stop()
    expect(state().paused).toBe(false)
  })
})
it('counts in for as many bars of the meter as chosen', async () => {
  edit('', (p) => ({ ...p, meter: '3/4' }))
  for (const [bars, steps] of [[0, 0], [1, 12], [2, 24]]) {
    engine.setClick({ on: false, level: 0.6, accent: 0.7, divide: 1, sound: 0 }, bars)
    wire.sent.length = 0
    await engine.record()
    expect(wire.sent.find((m) => m.t === 'play')).toMatchObject({ countIn: steps })
    engine.stop()
  }
  expect(part().name).toBeTruthy()
})
