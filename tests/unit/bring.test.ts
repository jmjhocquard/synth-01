import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Pattern } from '../../src/dsp/score.ts'

const wire = vi.hoisted(() => ({ sent: [] as Record<string, unknown>[] }))
vi.mock('../../src/audio/host.ts', () => ({ FIREFOX: false, host: { state: 'running', tele: new Float32Array(300), position: () => 0, configure() {}, hush() {}, sample: async () => null, onTele: () => () => {}, start: async () => true, heard: async () => true, send: (m: Record<string, unknown>) => void wire.sent.push(m) } }))
const { whySilent } = await import('../../src/audio/audible.ts')
const { FORMER } = await import('../../src/content/catalog.ts')
const { MOVEMENTS, holds } = await import('../../src/content/movements.ts')
const { FIGURES, PHRASES, RHYTHMS, ROLES, isRhythm } = await import('../../src/content/phrasebook.ts')
const { CATEGORIES, PRESETS, presetById } = await import('../../src/content/presets.ts')
const { TEMPLATES } = await import('../../src/content/templates.ts')
const { inScale } = await import('../../src/music/theory.ts')
const { checkConnection } = await import('../../src/patch/rules.ts')
const { four } = await import('../four.ts')
const { MAX_PATTERNS, parseProject, seated } = await import('../../src/project/schema.ts')
const { paramById } = await import('../../src/spec/instrument.ts')
const { addNote, edit, editPart, openProject, part, setFocus, state, undo } = await import('../../src/state/store.ts')
const { bedOf, beside, filled, fitting, hearFigure, hearMovement, isKit, move, place, together } = await import('../../src/ui/bring.ts')
const { PREVIEW } = await import('../../src/dsp/monitor.ts')
const { ANY, browse, choose, everything, keepSound, originOf } = await import('../../src/ui/library.ts')

const note = (start: number, pitch: number, length = 1, id = 1) => ({ id, start, length, pitch, velocity: 0.8, accent: false, probability: 1 })
const pattern = (length: number, ...notes: ReturnType<typeof note>[]): Pattern => ({ length, notes: notes.map((n, i) => ({ ...n, id: i + 1 })), lanes: [] })
const by = (id: string) => FIGURES.find((f) => f.id === id)!, saved = () => parseProject(JSON.parse(JSON.stringify(state().project)))
beforeEach(() => { openProject(four('T'), null); wire.sent.length = 0 })

describe('phrases and rhythms', () => {
  it.each(FIGURES.map((f) => [f.id, f] as const))('%s is whole: range, length, key, no note over another', (_, f) => {
    const { notes, length } = f.pattern, drums = isRhythm(f)
    // One is seven steps long on purpose: it shifts against the bar.
    expect(f.id === 'hypnotic' ? [7] : [16, 32, 48, 64]).toContain(length)
    expect(notes.length).toBeGreaterThan(0)
    expect(new Set(notes.map((n) => n.id)).size).toBe(notes.length)
    for (const n of notes) {
      expect(n.start).toBeGreaterThanOrEqual(0)
      expect(n.start).toBeLessThan(length)
      expect(n.start + n.length).toBeLessThanOrEqual(length + 0.51)
      expect(n.pitch).toBeGreaterThanOrEqual(drums ? 36 : 26)
      expect(n.pitch).toBeLessThanOrEqual(96)
    }
    const over = notes.filter((a) => notes.some((b) => a !== b && a.pitch === b.pitch && a.start <= b.start && b.start < a.start + a.length - 0.26))
    expect(over.map((n) => [n.start, n.pitch])).toEqual([])
    if (!drums) expect(notes.filter((n) => !inScale(n.pitch, f.key, f.scale)).length / notes.length).toBeLessThan(0.12)
    const s = presetById.get(f.sound)!
    expect(isKit(s.params)).toBe(drums)
    for (const c of ROLES[f.role].suits) expect(CATEGORIES).toContain(c)
    expect(place(f, 'new', true)).toBe(true)
    expect(saved()).toEqual(state().project)
    expect(whySilent(state().project, -1)).toEqual([])
  })
  it('are kept apart, and every role has a choice', () => {
    expect(new Set(FIGURES.map((f) => f.id)).size).toBe(FIGURES.length)
    expect(new Set(FIGURES.map((f) => f.name)).size).toBe(FIGURES.length)
    expect([PHRASES.some(isRhythm), RHYTHMS.every(isRhythm)]).toEqual([false, true])
    for (const r of Object.keys(ROLES)) expect(FIGURES.filter((f) => f.role === r).length, r).toBeGreaterThanOrEqual(3)
    expect(new Set(RHYTHMS.map((f) => f.genre)).size).toBeGreaterThanOrEqual(8)
  })
  it('bring tempo and key into an empty song, and follow the song once it has notes', () => {
    const f = by('acid')
    place(f, 'new', true)
    expect([state().project.tempo, state().project.key, part().name]).toEqual([f.tempo, f.key, 'Wet cardboard acid'])
    undo()
    expect([state().project.tempo, part().patterns[0].notes.length, part().name]).toEqual([112, 0, 'Part A'])
    edit('', (p) => ({ ...p, key: 2, tempo: 90 }))
    addNote({ start: 0, pitch: 60 })
    const mine = part().patterns[0]
    place(f, 'new', false)
    // A to D is a fourth up, the shorter way round.
    expect([state().project.tempo, part().active, part().patterns[0], part().patterns[1].notes[0].pitch - f.pattern.notes[0].pitch, part().name]).toEqual([90, 1, mine, 5, 'Part A'])
    setFocus(2)
    place(by('broken'), 'new', true)
    // Drums keep their keys.
    expect(part().patterns[0].notes.map((n) => n.pitch)).toEqual(by('broken').pattern.notes.map((n) => n.pitch))
  })
  it('go beside what is there: both come out whole, nothing is lost, and Undo takes it back in one step', () => {
    addNote({ start: 0, pitch: 60 })
    editPart('', (p) => ({ ...p, patterns: [pattern(16, note(0, 60), note(8, 55, 2))] }))
    const was = state().project, f = by('robot')
    expect(f.pattern.length).toBe(32)
    expect(place(f, 'add', false)).toBe(true)
    const now = part().patterns[0]
    expect([now.length, part().active, part().patterns.length]).toEqual([32, 0, 1])
    // One's own bar is played twice to fill the length of the phrase.
    expect(now.notes.slice(0, 4).map((n) => [n.start, n.pitch])).toEqual([[0, 60], [8, 55], [16, 60], [24, 55]])
    expect(new Set(now.notes.map((n) => n.id)).size).toBe(now.notes.length)
    expect(saved()).toEqual(state().project)
    undo()
    expect(state().project).toEqual(was)
  })
  it.each([['acid', 'add'], ['acid', 'replace'], ['four-floor', 'add'], ['four-floor', 'replace']] as const)('%s leaves the pattern its name (%s)', (id, how) => {
    const f = FIGURES.find((x) => x.id === id) ?? RHYTHMS[0]
    editPart('', (p) => ({ ...p, patterns: [{ ...pattern(16, note(0, 60)), name: 'Verse' }] }))
    expect(place(f, how, false)).toBe(true)
    expect(part().patterns[0]).toMatchObject({ name: 'Verse', length: how === 'add' ? together(16, f.pattern.length) : f.pattern.length })
  })
  it('take the place of a pattern only when asked to', () => {
    editPart('', (p) => ({ ...p, patterns: [pattern(16, note(0, 60)), pattern(16, note(0, 61))], active: 1 }))
    const first = part().patterns[0]
    place(by('acid'), 'replace', false)
    expect([part().active, part().patterns[0], part().patterns[1].notes.length]).toEqual([1, first, by('acid').pattern.notes.length])
  })
  it('are refused when there is no room, with a reason, and nothing changes', () => {
    editPart('', (p) => ({ ...p, patterns: Array.from({ length: MAX_PATTERNS }, () => pattern(16, note(0, 60))) }))
    const was = state().project
    expect(place(by('acid'), 'new', true)).toBe(false)
    expect(state().project).toBe(was)
    expect(state().notices.at(-1)?.text).toContain(`All ${MAX_PATTERNS} patterns of instrument A`)
    editPart('', (p) => ({ ...p, patterns: [pattern(64, ...Array.from({ length: 500 }, (_, i) => note(i / 8, 30 + (i % 8), 0.1)))], active: 0 }))
    expect(fitting(by('robot'), 'add')).toMatch(/a pattern holds 512/)
  })
  it('lengths: the shortest in which both fit whole, never longer than a pattern can be', () => {
    expect([together(16, 32), together(12, 16), together(48, 64), together(64, 16), together(5, 7)]).toEqual([32, 48, 64, 64, 35])
    const cut = filled(pattern(48, note(0, 60, 2), note(15, 62, 3)), 64)
    expect(cut.notes.map((n) => [n.start, n.length])).toEqual([[0, 2], [15, 3], [48, 2], [63, 1]])
    const { pattern: both, dropped } = beside(pattern(16, note(4, 60, 2)), pattern(16, note(5, 60), note(5, 64), note(6, 60)))
    expect([both.notes.map((n) => [n.start, n.pitch]), dropped]).toEqual([[[4, 60], [5, 64], [6, 60]], 1])
  })
  it('can be heard without touching the project, with their own sound or with mine, and stopped', async () => {
    const was = state().project, f = by('acid')
    hearFigure(f)
    await new Promise((r) => setTimeout(r))
    expect(state().previewing).toBe('figure:acid')
    expect(wire.sent.some((m) => m.t === 'preview')).toBe(true)
    hearFigure(f, true)
    await new Promise((r) => setTimeout(r))
    expect(state().previewing).toBe('figure:acid:mine')
    hearFigure(f, true)
    expect([state().previewing, state().project]).toEqual([null, was])
  })
})
describe('movements', () => {
  it.each(MOVEMENTS.map((m) => [m.id, m] as const))('%s: written as announced, saved, seen as in place, and undone in one step', (_, m) => {
    choose(everything().find((e) => e.id === 'stage')!)
    editPart('', (p) => ({ ...p, patterns: [pattern(32, note(0, 60, 16))] }))
    const was = state().project, notes = part().patterns[0].notes, plan = m.plan(bedOf(was, 0))
    expect([!!plan.lane, !!plan.cable]).toEqual([m.way === 'lane', m.way === 'cable'])
    expect(plan.seconds).toBeGreaterThan(0)
    expect(plan.low).not.toBe(plan.high)
    for (const c of plan.curve) expect(c.every((v) => v >= 0 && v <= 1) && new Set(c).size > 1).toBe(true)
    for (const [k, v] of Object.entries(plan.values)) { const p = paramById.get(k)!; expect(v >= p.min && v <= p.max, k).toBe(true) }
    if (plan.cable) expect(checkConnection(plan.cable.from, plan.cable.to, part().cables).ok).toBe(true)
    move(m)
    expect(part().patterns[0].notes).toEqual(notes)
    expect(holds(bedOf(state().project, 0), plan)).toBe(true)
    // Written once, it is there: asking again changes nothing.
    const now = state().project
    move(m)
    expect(state().project).toBe(now)
    expect(saved()).toEqual(now)
    undo()
    expect(state().project).toEqual(was)
  })
  it('say beforehand which lane, cable or LFO would give way', () => {
    const of = (id: string) => MOVEMENTS.find((m) => m.id === id)!, plan = (id: string) => of(id).plan(bedOf(state().project, 0))
    expect(plan('open').over).toEqual([])
    move(of('open'))
    expect(plan('close').over).toEqual(['The Cutoff lane that this pattern has now.'])
    move(of('close'))
    expect(part().patterns[0].lanes).toHaveLength(1)
    move(of('wobble'))
    // The same LFO on the same input: its cable stays, but what it does there does not.
    expect(plan('dice').over).toEqual([expect.stringContaining('What LFO 1 does to')])
    expect(plan('wobble').over.length === 0 || holds(bedOf(state().project, 0), plan('wobble'))).toBe(true)
    expect(plan('breath').over).toEqual([expect.stringContaining('An input holds one cable')])
    expect(part().cables.filter((c) => c.to === 'filter.cv')).toHaveLength(1)
    move(of('breath'))
    expect(part().cables.filter((c) => c.to === 'filter.cv')).toHaveLength(1)
  })
  it('a lane covers the pattern and nothing beyond it, whatever its length', () => {
    for (const n of [1, 5, 16, 64]) for (const m of MOVEMENTS.filter((x) => x.way === 'lane')) {
      const v = m.plan({ params: part().params, cables: [], pattern: { length: n, lanes: [] }, tempo: 100 }).lane!.values
      expect([v.length, v.slice(0, n).every((x) => x !== null), v.slice(n).every((x) => x === null)], `${m.id} ${n}`).toEqual([64, true, true])
    }
  })
  it('are heard on request, those that a preview can play', async () => {
    const was = state().project
    hearMovement(MOVEMENTS.find((m) => m.id === 'open')!)
    expect(wire.sent).toEqual([])
    hearMovement(MOVEMENTS.find((m) => m.id === 'wobble')!)
    await new Promise((r) => setTimeout(r))
    expect([state().previewing, state().project]).toEqual(['motion:wobble', was])
  })
})
describe('what is there already', () => {
  it('a lane of the pattern stays when a figure brings one for the same knob', () => {
    place(by('acid'), 'new', true)
    move(MOVEMENTS.find((m) => m.id === 'close')!)
    const { length, lanes: [lane] } = part().patterns[0]
    expect(fitting(by('opening'), 'add')).toMatchObject({ lanes: 1 })
    place(by('opening'), 'add', false)
    const { lanes } = part().patterns[0]
    expect(lanes.map((l) => l.param)).toEqual([lane.param])
    expect(lanes[0].values.slice(0, length)).toEqual(lane.values.slice(0, length))
  })
  it('an empty pattern that the song plays as a rest stays empty', () => {
    place(by('acid'), 'new', true)
    const full = part().patterns[0], rows = state().project.parts.length
    editPart('', (p) => ({ ...p, patterns: [full, pattern(16), pattern(16)] }))
    expect(fitting(by('neon'), 'new')).toMatchObject({ at: 1 })
    edit('', (x) => ({ ...x, scenes: [{ steps: 16, patterns: Array.from({ length: rows }, () => 1) }] }))
    expect(fitting(by('neon'), 'new')).toMatchObject({ at: 2 })
    editPart('', (p) => ({ ...p, patterns: [full, pattern(16)] }))
    expect(fitting(by('neon'), 'new')).toMatchObject({ at: 2 })
  })
  it('a sound saved under a name from before 2.3 does not take that name', async () => {
    const [name, id] = Object.entries(FORMER)[0]
    choose(everything().find((e) => e.id === id)!)
    expect(await keepSound(name, 'Keys', [])).not.toBe(name)
    expect(originOf(name)?.id).toBe(id)
  })
  it('a figure is heard to its end', () => {
    for (const f of FIGURES) expect((f.pattern.length * 15) / f.tempo, f.id).toBeLessThanOrEqual(PREVIEW.phrase)
  })
})
describe('new projects', () => {
  it.each(TEMPLATES.map((t) => [t.id, t] as const))('%s starts without a note, saves and opens again', (_, t) => {
    const p = t.build()
    // Exactly the instruments it names, and no empty ones beside them.
    expect(p.parts).toHaveLength(t.ready.length)
    expect(p.parts.flatMap((x) => x.patterns.flatMap((q) => [...q.notes, ...q.lanes]))).toEqual([])
    expect(p.parts.slice(0, t.ready.length).map((x) => x.name)).toEqual(t.ready)
    // Opening it only writes down which seat each instrument has.
    expect(parseProject(JSON.parse(JSON.stringify(p)))).toEqual(seated(p))
  })
})
describe('sounds that were renamed', () => {
  it('are still found by the name a saved project carries, and by searching for it', () => {
    for (const [name, id] of Object.entries(FORMER)) {
      expect(PRESETS.some((p) => p.name === name), name).toBe(false)
      expect(originOf(name)?.id, name).toBe(id)
      expect(browse(everything(), { ...ANY, q: name }, [], []).map((e) => e.id), name).toContain(id)
    }
    expect([originOf('toString'), originOf('No such sound')]).toEqual([null, null])
  })
})
