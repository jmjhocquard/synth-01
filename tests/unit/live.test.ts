import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PRESETS, presetById } from '../../src/content/presets.ts'
import { SNAPS, between, macrosFor, reached, variation } from '../../src/music/live.ts'
import { checkConnection, cleanCables } from '../../src/patch/rules.ts'
import { newProject, parsePatch, parseProject, patchJson } from '../../src/project/schema.ts'
import { MODULES, PARAMS, mustParam } from '../../src/spec/instrument.ts'
import { sanitize, toNorm } from '../../src/spec/values.ts'
import { keepSnap, recall } from '../../src/state/engine.ts'
import { editMacro, loadPatch, openProject, part, partMacros, setMacro, setParam, setSpot, state, undo } from '../../src/state/store.ts'

const load = (id: string) => loadPatch(presetById.get(id)!)
beforeEach(() => { vi.useRealTimers(); openProject(newProject('T'), null); load('nightbus') })

describe('macros', () => {
  it('change nothing at zero, for every sound, and something audible at the top', () => {
    for (const p of PRESETS) for (const m of macrosFor(p.params)) {
      for (const [id, v] of Object.entries(reached(m, 0))) expect(v, `${p.id} ${m.name} ${id}`).toBeCloseTo(p.params[id], id === 'reverb.mix' ? -1 : 2)
      expect(Object.entries(reached(m, 1)).some(([id, v]) => Math.abs(v - p.params[id]) > 1e-3), `${p.id} ${m.name}`).toBe(true)
    }
  })
  it('move all they reach in one step of Undo, and stay what they were', () => {
    const was = part().params
    for (let i = 1; i <= 20; i++) setMacro(0, i / 20)
    expect(part().params['filter.cutoff']).toBeGreaterThan(was['filter.cutoff'])
    const m = part().macros![0]
    setMacro(0, 0)
    expect(part().macros![0].to).toEqual(m.to)
    expect(part().params['filter.cutoff']).toBeCloseTo(was['filter.cutoff'], 1)
    undo()
    expect(part().params).toEqual(was)
    expect(part().macros).toBeUndefined()
  })
  it('can be renamed, reach further and turn the other way, and go with the sound into its file and back', () => {
    editMacro(2, { name: 'Dive', to: [{ param: 'lfo1.rate', from: 0.9, to: 0.1 }, { param: 'arp.on', from: 0, to: 1 }] })
    setMacro(2, 0.25)
    expect(toNorm(mustParam('lfo1.rate'), part().params['lfo1.rate'])).toBeCloseTo(0.7, 2)
    expect(part().params['arp.on']).toBe(0)
    setMacro(2, 1)
    expect(part().params['arp.on']).toBe(1)
    const p = part(), back = parsePatch(JSON.parse(patchJson({ name: 'X', params: p.params, cables: p.cables, macros: p.macros })))
    expect(back.macros).toEqual(p.macros)
    expect(parseProject(JSON.parse(JSON.stringify(state().project)))).toEqual(state().project)
    load('cellar')
    expect(part().macros).toBeUndefined()
    expect(partMacros(part())).toHaveLength(4)
  })
  it('a pad moves a control and a macro at once', () => {
    setSpot([['macro:3', 0.5], ['oscA.width', 0.25]], 'xy')
    expect(part().macros![3].value).toBe(0.5)
    expect(part().params['reverb.on']).toBe(1)
    expect(toNorm(mustParam('oscA.width'), part().params['oscA.width'])).toBeCloseTo(0.25, 2)
  })
})
describe('snapshots', () => {
  it('bring back knobs, cables and name at once, as one step', () => {
    const a = part()
    keepSnap()
    load('squelch')
    setParam('filter.res', 0.9)
    recall(0, 0)
    expect(part().params).toEqual(a.params)
    expect(part().name).toBe(a.name)
    expect(part().cables.map((c) => [c.from, c.to, c.amount])).toEqual(a.cables.map((c) => [c.from, c.to, c.amount]))
    undo()
    expect(part().params['filter.res']).toBe(0.9)
  })
  it('are limited in number, and a new one can take the place of an old one', () => {
    for (let i = 0; i < SNAPS + 2; i++) keepSnap()
    expect(part().snaps).toHaveLength(SNAPS)
    setParam('filter.res', 0.33)
    keepSnap(2)
    expect(part().snaps![2]).toMatchObject({ name: 'Snapshot 3' })
    expect(part().snaps![2].params['filter.res']).toBe(0.33)
  })
  it('arrive over time, exactly, and a hand on a knob ends the journey', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
    const a = part()
    keepSnap()
    load('squelch')
    const b = part()
    recall(0, 4)
    const ms = (4 * 60000) / state().project.tempo
    vi.advanceTimersByTime(ms / 2)
    const mid = part().params['filter.cutoff'], lo = Math.min(a.params['filter.cutoff'], b.params['filter.cutoff']), hi = Math.max(a.params['filter.cutoff'], b.params['filter.cutoff'])
    expect(mid).toBeGreaterThan(lo)
    expect(mid).toBeLessThan(hi)
    vi.advanceTimersByTime(ms)
    expect(part().params).toEqual(a.params)
    expect(part().name).toBe(a.name)
    undo()
    expect(part().params).toEqual(b.params)
    recall(0, 4)
    vi.advanceTimersByTime(ms / 2)
    setParam('filter.res', 0.77)
    const held = part().params
    vi.advanceTimersByTime(ms * 2)
    expect(part().params).toBe(held)
    recall(0, 4)
    openProject(newProject('Other'), null)
    vi.advanceTimersByTime(ms * 2)
    expect(part().name).toBe('Part A')
  })
  it('on the way every state is one the engine can play', () => {
    for (let i = 0; i + 1 < PRESETS.length; i++) for (const t of [0, 0.2, 0.5, 0.8, 1]) {
      const x = between(PRESETS[i], PRESETS[i + 1], t)
      for (const p of PARAMS) expect(sanitize(p, x.params[p.id]), p.id).toBeCloseTo(x.params[p.id], 6)
      expect(new Set(x.cables.map((c) => c.to)).size).toBe(x.cables.length)
      expect(cleanCables(x.cables)).toHaveLength(x.cables.length)
      for (const c of x.cables) expect(checkConnection(c.from, c.to, x.cables.filter((o) => o !== c)).ok).toBe(true)
    }
  })
})
describe('variations of a sound', () => {
  const all = MODULES.map((m) => m.id)
  it('are the same for the same number, stay in range, and leave loudness and tuning alone', () => {
    for (const p of PRESETS.slice(0, 30)) for (let seed = 1; seed < 8; seed++) {
      const v = variation(p.params, 1, seed, all)
      expect(v).toEqual(variation(p.params, 1, seed, all))
      expect(v).not.toEqual(p.params)
      for (const d of PARAMS) {
        expect(sanitize(d, v[d.id])).toBeCloseTo(v[d.id], 6)
        if (/^(master|mixer)\.|\.(tune|fine|octave|on)$/.test(d.id)) expect(v[d.id], d.id).toBe(p.params[d.id])
      }
      expect(toNorm(mustParam('filter.res'), v['filter.res'])).toBeLessThanOrEqual(Math.max(0.7, p.params['filter.res']) + 1e-6)
    }
  })
  it('change only the modules asked for, and next to nothing for a small amount', () => {
    const p = PRESETS[0].params, v = variation(p, 1, 3, ['filter'])
    expect(Object.keys(v).filter((k) => v[k] !== p[k]).every((k) => k.startsWith('filter.'))).toBe(true)
    const small = variation(p, 0.05, 3, all)
    for (const d of PARAMS) if (!d.options) expect(Math.abs(toNorm(d, small[d.id]) - toNorm(d, p[d.id]))).toBeLessThan(0.04)
  })
})
describe('files from before 2.1', () => {
  it('keep the arpeggio order their automation asked for', () => {
    const old = JSON.parse(JSON.stringify(newProject('Old')))
    delete old.made
    old.parts[0].patterns[0].lanes = [{ param: 'arp.mode', smooth: false, values: [0, 0.25, 0.5, 0.75, 1, null] }]
    const p = parseProject(old), d = mustParam('arp.mode')
    expect(p.parts[0].patterns[0].lanes[0].values.map((v) => (v === null ? null : d.options![Math.round(v * d.max)]))).toEqual(['Up', 'Down', 'Up-down', 'Played', 'Random', null])
    expect(parseProject(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })
})
it('a pad that points at something unknown opens with the usual two controls', () => {
  const p = JSON.parse(JSON.stringify(newProject('P')))
  p.parts[0].xy = ['nope', 'filter.res']
  p.parts[1].xy = ['macro:3', 'filter.res']
  const q = parseProject(p)
  expect([q.parts[0].xy, q.parts[1].xy]).toEqual([undefined, ['macro:3', 'filter.res']])
})
