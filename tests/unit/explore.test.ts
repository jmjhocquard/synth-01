import 'fake-indexeddb/auto'
import type { Cable } from '../../src/patch/rules.ts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const wire = vi.hoisted(() => ({ sent: [] as Record<string, unknown>[] }))
vi.mock('../../src/audio/host.ts', () => ({ FIREFOX: false, host: { state: 'running', tele: new Float32Array(300), position: () => 0, configure() {}, sample: async () => null, onTele: () => () => {}, start: async () => true, heard: async () => true, send: (m: Record<string, unknown>) => void wire.sent.push(m) } }))
const { DEMOS, songFacts } = await import('../../src/content/demos.ts')
const { FIGURES } = await import('../../src/content/phrasebook.ts')
const { LESSONS } = await import('../../src/content/lessons.ts')
const { presetById } = await import('../../src/content/presets.ts')
const { hearFigure, takeFigure } = await import('../../src/ui/library.ts')
const { cleanParams, newProject, parseProject } = await import('../../src/project/schema.ts')
const { inScale } = await import('../../src/music/theory.ts')
const { mustParam } = await import('../../src/spec/instrument.ts')
const { checkConnection, connect } = await import('../../src/patch/rules.ts')
const { addNote, edit, editPart, openProject, part, setFocus, state, undo } = await import('../../src/state/store.ts')
const { whySilent } = await import('../../src/audio/audible.ts')

describe('songs', () => {
  it('cover the styles, and each card states what the song really is', () => {
    const styles = DEMOS.map((d) => d.style)
    expect(styles).toEqual(expect.arrayContaining(['Ambient', 'Electro', 'Synthwave', 'House', 'Acid', 'Minimal', 'Experimental', 'Classical', 'Cinematic', 'Drum & bass']))
    expect(new Set(styles).size).toBe(DEMOS.length)
    for (const d of DEMOS) {
      const p = d.build(), f = songFacts(p)
      expect(f.seconds, d.id).toBeGreaterThan(50)
      expect(p.notes, d.id).toContain('CC BY 4.0')
      expect(/public domain/.test(p.notes), d.id).toBe(!!d.after)
      // The stated key is the one that is heard: most notes that are not drums belong to it.
      const tones = p.parts.filter((x) => !/kit|kick|snare|hat|Bulkhead|Loose|Machine/i.test(x.name)).flatMap((x) => x.patterns.flatMap((q) => q.notes)), own = tones.filter((n) => inScale(n.pitch, p.key, p.scale as 'minor')).length
      expect(own / tones.length, d.id).toBeGreaterThan(0.85)
    }
  })
})
describe('phrases', () => {
  beforeEach(() => { openProject(newProject('T'), null); wire.sent.length = 0 })
  it('are whole, in their key, and heard with the sound they name', () => {
    expect(new Set(FIGURES.map((f) => f.id)).size).toBe(FIGURES.length)
    for (const f of FIGURES) {
      expect(presetById.has(f.sound), f.id).toBe(true)
      openProject(newProject('T'), null)
      expect(takeFigure(f, true)).toBe(true)
      expect(parseProject(JSON.parse(JSON.stringify(state().project)))).toEqual(state().project)
      expect(whySilent(state().project, -1), f.id).toEqual([])
      const off = f.pattern.notes.filter((n) => !inScale(n.pitch, f.key, f.scale)).length
      expect(off / f.pattern.notes.length, f.id).toBeLessThan(0.12)
    }
  })
  it('bring tempo and key into an empty song, and follow the song once it has notes', () => {
    const f = FIGURES.find((x) => x.id === 'acid')!
    takeFigure(f, true)
    expect([state().project.tempo, state().project.key, part().name]).toEqual([f.tempo, f.key, 'Wet cardboard'])
    undo()
    expect([state().project.tempo, part().patterns[0].notes.length, part().name]).toEqual([112, 0, 'Part A'])
    edit('', (p) => ({ ...p, key: 2, tempo: 90 }))
    addNote({ start: 0, pitch: 60 })
    const mine = part().patterns[0]
    takeFigure(f, false)
    // A to D is a fourth up, the shorter way round.
    expect([state().project.tempo, part().active, part().patterns[0], part().patterns[1].notes[0].pitch - f.pattern.notes[0].pitch, part().name]).toEqual([90, 1, mine, 5, 'Part A'])
    setFocus(2)
    takeFigure(FIGURES.find((x) => x.id === 'broken')!, true)
    expect(part().patterns[0].notes[0].pitch).toBe(60)
  })
  it('never replace notes: with eight full patterns nothing happens', () => {
    editPart('', (p) => ({ ...p, patterns: Array.from({ length: 8 }, () => ({ length: 16, lanes: [], notes: [{ id: 1, start: 0, length: 1, pitch: 60, velocity: 0.8, accent: false, probability: 1 }] })) }))
    const was = state().project
    expect(takeFigure(FIGURES[0], true)).toBe(false)
    expect(state().project).toBe(was)
    expect(state().notices.at(-1)?.text).toContain('All eight patterns')
  })
  it('can be heard without touching the project, and stopped', async () => {
    const was = state().project
    hearFigure(FIGURES[0])
    await new Promise((r) => setTimeout(r))
    expect(state().previewing).toBe('figure:acid')
    expect(wire.sent.some((m) => m.t === 'preview')).toBe(true)
    hearFigure(FIGURES[0])
    expect([state().previewing, state().project]).toEqual([null, was])
  })
})
describe('lessons', () => {
  /** What a player would do at each step, to show that every step can be done and is not done from the start. */
  const DO: Record<string, (Record<string, number> | string)[]> = {
    bass: [{ 'filter.cutoff': 500 }, { 'filter.env': 0.5 }, { 'env1.decay': 0.2 }, { 'mixer.sub': 0.5 }],
    bell: [{ 'oscA.fm': 0.3 }, { 'oscB.tune': 7 }, 'env2.out>oscB.fm', { 'oscB.fm': 0.2 }],
    motion: ['lfo1.out>filter.cv', '*0.25', { 'lfo1.rate': 0.25 }],
    kick: [{ 'env2.sustain': 0 }, 'env1.out>oscA.fm', { 'oscA.fm': 1 }, { 'env1.decay': 0.1 }],
    cloud: [{ 'mixer.sampler': 0, 'mixer.grains': 0.8 }, { 'grains.size': 0.3 }, { 'grains.density': 18 }, { 'grains.spray': 0.4 }, { 'reverb.on': 1 }],
  }
  it.each(LESSONS.map((l) => [l.id, l] as const))('%s: every step can be done, in order', (id, l) => {
    let params = cleanParams(l.params), cables: Cable[] = []
    const todo = [...DO[id]]
    for (const s of l.steps) {
      if (s.at && !s.at.endsWith('.cv') && s.view === 'shape') mustParam(s.at)
      if (!s.done) continue
      expect(s.done({ params, cables }), s.text).toBe(false)
      const act = todo.shift()!
      if (typeof act !== 'string') params = { ...params, ...act }
      else if (act.startsWith('*')) cables = cables.map((c) => ({ ...c, amount: Number(act.slice(1)) }))
      else { const [from, to] = act.split('>'); expect(checkConnection(from, to, cables).ok).toBe(true); cables = [...connect(cables, { id: 'x', from, to, amount: 1, color: 0 })] }
      expect(s.done({ params, cables }), s.text).toBe(true)
    }
    expect(todo).toEqual([])
  })
})
