import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TELE, fill } from '../../src/audio/protocol.ts'
import { Rack } from '../../src/dsp/rack.ts'
import type { Score } from '../../src/dsp/score.ts'

type Msg = { t: string; [k: string]: unknown }
const tele = new Float32Array(300), hear: (() => void)[] = [], sent: Msg[] = []
vi.mock('../../src/audio/host.ts', () => ({ FIREFOX: false, host: { state: 'running', tele, position: () => tele[TELE.pos], configure() {}, sample: async () => null, watch: () => () => {}, onTele: (f: () => void) => { hear.push(f); return () => {} }, onEnded() {}, onPreviewed() {}, start: async () => true, heard: async () => true, send: (m: Msg) => void sent.push(structuredClone(m)) } }))
vi.stubGlobal('window', globalThis)
vi.stubGlobal('addEventListener', () => {})
vi.stubGlobal('document', { addEventListener() {}, visibilityState: 'visible' })
const { bend, boot, keepSnap, launch, noteOff, noteOn, play, recall, record, setTakes, stop, wheel, wheels } = await import('../../src/state/engine.ts')
const { newPart, newProject } = await import('../../src/project/schema.ts')
const store = await import('../../src/state/store.ts')
const { addInstrument, addPattern, called, choosePattern, deleteInstrument, deletePattern, duplicateInstrument, duplicatePattern, edit, editPart, moveInstrument, movePattern, openPlace, openProject, part, patternName, redo, renameInstrument, renamePattern, seat, setFocus, setParam, setState, state, undo } = store
const { compare, choose, everything } = await import('../../src/ui/library.ts')

boot(() => newProject('I'))
// It opens its first project a moment later, which must not happen in the middle of a test.
await vi.waitFor(() => { if (store.state().loads < 1) throw new Error('not yet') })
const at = (pos: number) => { tele[TELE.playing] = 1; tele[TELE.pos] = pos; for (const f of hear) f() }
const names = () => state().project.parts.map((p) => p.name), seats = () => state().project.parts.map((_, i) => seat(i))
const last = (t: string) => sent.findLast((m) => m.t === t), kinds = () => sent.filter((m) => m.t !== 'sample').map((m) => m.t)
/** What the audio thread holds, put together from the messages as the worklet does it. */
let there: Score
const follow = () => { for (const m of sent) { if (m.t === 'score') there = m.score as Score; if (m.t === 'arrange') there = fill(m.score as never, there) } return there }
const abc = () => { const p = newProject('I'); p.parts = ['Ann', 'Bee', 'Cat'].map((n, i) => ({ ...newPart(i, n) })); p.scenes = [{ steps: 16, patterns: [0, -1, 0] }]; return p }
beforeEach(() => { stop(); setState({ hold: false, chord: 'off', lock: false }); openProject(abc(), null); tele.fill(0) })

describe('the list of instruments', () => {
  it('starts with one, and grows to eight', () => {
    openProject(newProject('One'), null)
    expect(names()).toHaveLength(1)
    for (let i = 1; i < 8; i++) { expect(addInstrument()).toBe(true); expect(state().focus).toBe(i) }
    expect(addInstrument()).toBe(false)
    expect(duplicateInstrument(0)).toBe(false)
    expect(names()).toHaveLength(8)
    expect(new Set(seats()).size).toBe(8)
    for (let i = 0; i < 7; i++) undo()
    expect([names().length, state().focus]).toEqual([1, 0])
  })
  it('keeps the last one', () => { deleteInstrument(0); deleteInstrument(0); deleteInstrument(0); expect(names()).toEqual(['Cat']) })
  it.each([
    ['added', () => addInstrument(), ['Ann', 'Bee', 'Cat', 'Plain sound'], [0, -1, 0, -1]],
    ['duplicated', () => duplicateInstrument(0), ['Ann', 'Ann', 'Bee', 'Cat'], [0, 0, -1, 0]],
    ['moved down', () => moveInstrument(0, 1), ['Bee', 'Ann', 'Cat'], [-1, 0, 0]],
    ['moved up', () => moveInstrument(2, -1), ['Ann', 'Cat', 'Bee'], [0, 0, -1]],
    ['deleted', () => deleteInstrument(0), ['Bee', 'Cat'], [-1, 0]],
    ['renamed', () => renameInstrument(1, 'Bass'), ['Ann', 'Bee', 'Cat'], [0, -1, 0]],
  ] as const)('%s in one step of Undo, and the scenes go with it', (_, act, after, scene) => {
    const was = state().project, past = state().past.length
    act()
    const now = state().project
    expect([names(), now.scenes[0].patterns, state().past.length]).toEqual([after, scene, past + 1])
    undo()
    expect(state().project).toBe(was)
    redo()
    expect(state().project).toBe(now)
  })
  it('does nothing at the ends of the list', () => {
    const was = state().project
    moveInstrument(0, -1)
    moveInstrument(2, 1)
    expect(state().project).toBe(was)
  })
  it('a name given by the player stays when another sound is chosen, and goes when it is cleared', () => {
    renameInstrument(0, '  Bass  ')
    choose(everything()[3])
    expect([called(part()), part().name]).toEqual(['Bass', everything()[3].name])
    renameInstrument(0, '')
    expect(called(part())).toBe(everything()[3].name)
  })
  it('a duplicate shares nothing with the first', () => {
    keepSnap()
    duplicateInstrument(0)
    setParam('filter.cutoff', 222)
    const [a, b] = state().project.parts
    expect(a.params['filter.cutoff']).not.toBe(222)
    expect(a.patterns[0]).not.toBe(b.patterns[0])
    expect(a.snaps![0]).not.toBe(b.snaps![0])
  })
})

describe('everything follows the instrument, not its number', () => {
  it('the chosen one stays chosen, also through Undo', () => {
    setFocus(1)
    moveInstrument(1, 1)
    expect([state().focus, part().name]).toEqual([2, 'Bee'])
    undo()
    expect(part().name).toBe('Bee')
    deleteInstrument(0)
    expect([state().focus, part().name]).toEqual([0, 'Bee'])
    undo()
    expect(part().name).toBe('Bee')
    deleteInstrument(1)
    expect(part().name).toBe('Cat')
  })
  it('a key held while the order changes ends where it began', () => {
    setFocus(1)
    noteOn('kb:a', 60, 0.8)
    moveInstrument(1, -1)
    moveInstrument(1, 1)
    setFocus(0)
    sent.length = 0
    noteOff('kb:a')
    expect(sent.filter((m) => m.t === 'off')).toEqual([{ t: 'off', part: 1, note: 60 }])
  })
  it('a key held in a deleted one sends nothing into another that takes its seat', () => {
    setFocus(1)
    noteOn('kb:a', 60, 0.8)
    deleteInstrument(1)
    addInstrument()
    expect(seat()).toBe(1)
    sent.length = 0
    noteOff('kb:a')
    expect(sent.filter((m) => m.t === 'off')).toEqual([])
  })
  it('the wheels', () => {
    setFocus(2)
    wheel(0.7)
    moveInstrument(2, -1)
    expect([part().name, wheels.mod]).toEqual(['Cat', 0.7])
    setFocus(0)
    expect(wheels.mod).toBe(0)
    setFocus(1)
    bend(1)
    expect(last('bend')).toMatchObject({ part: 2 })
    deleteInstrument(1)
    expect(wheels.mod).toBe(0)
    addInstrument()
    expect([seat(), wheels.mod]).toEqual([2, 0])
    bend(0)
  })
  it('a comparison with the original', () => {
    setFocus(2)
    choose(everything().find((e) => e.name === 'Girder')!)
    setParam('filter.cutoff', 333)
    compare()
    moveInstrument(2, -1)
    expect(state().compare?.part).toBe(1)
    expect(store.heard().parts[1].params['filter.cutoff']).not.toBe(333)
    deleteInstrument(1)
    expect(state().compare).toBeNull()
  })
  it('a glide to a snapshot', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
    try {
      keepSnap()
      setParam('filter.cutoff', 200)
      const goal = part().snaps![0].params, others = state().project.parts[1].params
      recall(0, 4)
      vi.advanceTimersByTime(80)
      moveInstrument(0, 1)
      moveInstrument(1, 1)
      vi.advanceTimersByTime(20000)
      expect(state().project.parts[2].params).toEqual(goal)
      expect(state().project.parts[0].params).toEqual(others)
      recall(0, 4)
      deleteInstrument(2)
      expect(() => vi.advanceTimersByTime(20000)).not.toThrow()
    } finally { vi.useRealTimers() }
  })
  it('a pattern that waits for its bar', async () => {
    addPattern(0)
    choosePattern(0)
    await play(0)
    at(2)
    launch(1, 'bar', [0])
    moveInstrument(0, 1)
    expect(state().cue[0]).toEqual({ at: 16, pattern: 1 })
    at(16.1)
    expect(state().project.parts.map((p) => p.active)).toEqual([0, 1, 0])
  })
  it('a recording, whose notes end in the instrument they were played on', async () => {
    setFocus(1)
    await record()
    at(1)
    noteOn('kb:a', 60, 0.8)
    moveInstrument(1, -1)
    at(4)
    noteOff('kb:a')
    expect(state().project.parts.map((p) => [p.name, p.patterns[p.active].notes.length])).toEqual([['Bee', 1], ['Ann', 0], ['Cat', 0]])
    expect(part().patterns[part().active].notes[0].length).toBeCloseTo(3, 1)
    noteOn('kb:b', 62, 0.8)
    deleteInstrument(0)
    expect(() => { at(5); noteOff('kb:b'); stop() }).not.toThrow()
    expect(state().project.parts.every((p) => p.patterns.every((q) => !q.notes.length))).toBe(true)
  })
})

describe('what the engine is told', () => {
  it('hears of a new list at once and as one message, with a new sound before it', () => {
    sent.length = 0
    duplicateInstrument(0)
    expect(kinds()).toEqual(['swap', 'arrange', 'focus'])
    expect(last('swap')).toMatchObject({ part: 3 })
    sent.length = 0
    moveInstrument(1, 1)
    expect(kinds()).toEqual(['arrange'])
    sent.length = 0
    deleteInstrument(0)
    expect(kinds()).toEqual(['arrange'])
  })
  it('ends with the same score as the project, whatever was done and undone', () => {
    const lean = (s: Score) => s.parts.map((p, i) => ({ slot: p.slot ?? i, active: p.active, level: p.level, patterns: p.patterns }))
    sent.length = 0
    openProject(abc(), null)
    const acts = [() => addInstrument(), () => addPattern(), () => duplicatePattern(0), () => moveInstrument(3, -1), () => movePattern(0, 1), () => duplicateInstrument(1), () => deletePattern(1), () => deleteInstrument(0), () => renamePattern('X'), () => editPart('', (p) => ({ ...p, level: 0.3 })), () => undo(), () => undo(), () => undo(), () => undo(), () => redo(), () => moveInstrument(0, 1), () => undo(), () => undo(), () => undo()]
    for (const act of acts) act()
    // An ordinary change waits for its turn; a new list does not, and takes it along.
    addInstrument()
    expect(lean(follow())).toEqual(lean(state().project))
  })
})

describe('patterns', () => {
  const list = () => part().patterns.map((q) => q.length)
  beforeEach(() => { edit('', (p) => ({ ...p, scenes: [0, 1, 2, -1].map((n) => ({ steps: 16, patterns: [n, -1, 0] })), parts: p.parts.map((x, i) => (i ? x : { ...x, patterns: [4, 8, 12].map((length) => ({ length, notes: [], lanes: [] })), active: 1 })) })) })
  const scenes = () => state().project.scenes.map((s) => s.patterns[0])
  it.each([
    ['added', () => addPattern(), [4, 8, 12, 8], 3, [0, 1, 2, -1]],
    ['duplicated', () => duplicatePattern(0), [4, 4, 8, 12], 1, [0, 2, 3, -1]],
    ['moved', () => movePattern(0, 1), [8, 4, 12], 0, [1, 0, 2, -1]],
    ['deleted', () => deletePattern(0), [8, 12], 0, [-1, 0, 1, -1]],
    ['deleted while open', () => deletePattern(1), [4, 12], 1, [0, -1, 1, -1]],
    ['deleted at the end', () => deletePattern(2), [4, 8], 1, [0, 1, -1, -1]],
  ] as const)('%s in one step of Undo, and scenes go on naming the same one', (_, act, lengths, open, named) => {
    const was = state().project
    act()
    expect([list(), part().active, scenes()]).toEqual([lengths, open, named])
    expect(state().project.scenes.map((s) => s.patterns[2])).toEqual([0, 0, 0, 0])
    undo()
    expect(state().project).toBe(was)
  })
  it('hold 32, and never fewer than one', () => {
    while (addPattern());
    expect(list()).toHaveLength(32)
    expect(duplicatePattern()).toBe(false)
    for (let i = 0; i < 40; i++) deletePattern(0)
    expect(list()).toHaveLength(1)
  })
  it('have names, which go with them', () => {
    renamePattern(' Verse ')
    movePattern(1, -1)
    expect([patternName(part(), 0), patternName(part(), 1)]).toEqual(['Verse', 'Pattern 2'])
    duplicatePattern()
    expect(patternName(part(), 1)).toBe('Verse copy')
    renamePattern('')
    expect(patternName(part(), 1)).toBe('Pattern 2')
    const was = state().project
    renamePattern('')
    expect(state().project).toBe(was)
  })
  it('one that waits is found again after the list has changed, and forgotten when it is deleted', async () => {
    await play(0)
    at(1)
    launch(2, 'bar')
    movePattern(2, -1)
    expect(state().cue[0]).toEqual({ at: 16, pattern: 1 })
    deletePattern(0)
    expect(state().cue[0]).toEqual({ at: 16, pattern: 0 })
    deletePattern(0)
    expect(state().cue).toEqual([])
  })
  it.each([
    ['the open one moves', () => movePattern(0, 1), { at: 16, pattern: 2 }],
    ['one before it is deleted', () => deletePattern(0), { at: 16, pattern: 1 }],
    ['an instrument before it is deleted', () => deleteInstrument(1), { at: 16, pattern: 2 }],
  ] as const)('one that waits is still played at its bar after %s', async (what, act, cue) => {
    // Three patterns with a pitch of their own. The first or the second is open, and the third waits.
    editPart('', (p) => ({ ...p, patterns: [50, 60, 70].map((pitch) => ({ length: 16, lanes: [], notes: [{ id: 1, start: 0, length: 1, pitch, velocity: 1, accent: false, probability: 1 }] })) }))
    const second = what.startsWith('one before')
    choosePattern(second ? 1 : 0)
    await play(0)
    at(1)
    launch(2, 'bar')
    await new Promise((r) => setTimeout(r, 30))
    let score = structuredClone(follow())
    const rack = new Rack(24000, structuredClone(score))
    rack.setCue(structuredClone(last('cue')!.cue) as never)
    const from = sent.length
    act()
    await new Promise((r) => setTimeout(r, 30))
    for (const m of sent.slice(from)) {
      if (m.t === 'arrange') rack.setArrangement(score = fill(m.score as never, score))
      if (m.t === 'cue') rack.setCue(m.cue as never)
    }
    expect(rack.score.parts[0].patterns[cue.pattern].notes[0].pitch).toBe(70)
    expect(state().cue[0]).toEqual(cue)
    expect((rack as unknown as { cue: unknown[] }).cue[0]).toEqual(cue)
  })
  it('what is selected belongs to one pattern: every change of what is open tells', () => {
    editPart('', (p) => ({ ...p, patterns: [...p.patterns, structuredClone(p.patterns[0])] }))
    const seen = new Set<string>(), tells = (act: () => void) => { const was = openPlace(state()); act(); expect(openPlace(state())).not.toBe(was); seen.add(openPlace(state())) }
    tells(() => deletePattern(0))
    tells(undo)
    tells(redo)
    tells(undo)
    tells(() => deleteInstrument(0))
    // It comes back, but the one chosen since stays open.
    undo()
    tells(() => setFocus(0))
    expect(seen.size).toBe(6)
    // A note written, or an instrument moved, leaves the open pattern what it is.
    const was = openPlace(state())
    editPart('', (p) => ({ ...p, patterns: p.patterns.map((q) => ({ ...q, length: 32 })) }))
    moveInstrument(1, 1)
    undo()
    undo()
    expect(openPlace(state())).toBe(was)
  })
  it('one recorded into keeps the notes when it moves, and the old ones stay quiet where they were', async () => {
    editPart('', (p) => ({ ...p, patterns: p.patterns.map((q, k) => (k === 1 ? { ...q, notes: [{ id: 9, start: 0, length: 1, pitch: 40, velocity: 1, accent: false, probability: 1 }] } : q)) }))
    setTakes('all', 'replace')
    await record()
    at(1)
    noteOn('kb:a', 60, 0.8)
    movePattern(1, -1)
    at(3)
    noteOff('kb:a')
    expect(part().patterns.map((q) => q.notes.map((n) => n.pitch).sort())).toEqual([[60], [], []])
    stop()
    setTakes('all', 'add')
  })
})
