import { describe, expect, it } from 'vitest'
import { SILENT, whySilent } from '../../src/audio/audible.ts'
import { renderJob } from '../../src/audio/render.ts'
import { DEMOS } from '../../src/content/demos.ts'
import { PRESETS } from '../../src/content/presets.ts'
import { USER_SAMPLE } from '../../src/dsp/samples.ts'
import type { Project } from '../../src/project/schema.ts'
import { type Zone, wholeZone } from '../../src/sampling/zone.ts'
import { wire } from '../dsp/rigs.ts'
import { set, sine, sound } from '../dsp/zoned.ts'
import { four } from '../four.ts'

const one = (edit: (p: Project) => void = () => {}) => {
  const p = four()
  p.parts[0].patterns[0].notes = [{ id: 1, start: 0, length: 2, pitch: 60, velocity: 0.8, accent: false, probability: 1 }]
  edit(p)
  return p
}
const level = (p: Project, solo = -1) => { const { l, r } = renderJob({ score: p, samples: [null, null, null, null], rate: 22050, loops: 1, solo, tail: 0.2 }); return l.reduce((m, v, i) => Math.max(m, Math.abs(v), Math.abs(r[i])), 0) }

/** Every way a player can end up with silence, and the words that explain it. The engine has to agree in each case. */
const CASES: [string, (p: Project) => void, RegExp][] = [
  ['an empty project', (p) => { p.parts[0].patterns[0].notes = [] }, /no notes/],
  ['notes behind the end of a shortened pattern', (p) => { p.parts[0].patterns[0].length = 4; p.parts[0].patterns[0].notes[0].start = 8 }, /no notes/],
  ['notes that never get their chance', (p) => { p.parts[0].patterns[0].notes[0].probability = 0 }, /chance/],
  ['the song volume at zero', (p) => { p.volume = 0 }, /song volume/],
  ['a muted part', (p) => { p.parts[0].mute = true }, /muted/],
  ['another part on solo', (p) => { p.parts[1].solo = true }, /another instrument is on solo/],
  ['the mixer level at zero', (p) => { p.parts[0].level = 0 }, /level in the mixer/],
  ['the output knob at zero', (p) => { p.parts[0].params['master.volume'] = 0 }, /output volume/],
  ['the amplifier at zero', (p) => { p.parts[0].params['vca.level'] = 0 }, /amplifier/],
  ['all sources down', (p) => { p.parts[0].params['mixer.a'] = 0 }, /channel of its mixer/],
  ['a cable turned down to zero', (p) => { p.parts[0].cables = wire('oscB.out>filter.in*0') }, /cable/],
  ['an audio file that is not here', (p) => { Object.assign(p.parts[0].params, { 'mixer.a': 0, 'mixer.sampler': 1, 'sampler.sample': USER_SAMPLE }) }, /audio file/],
  ['a song without scenes', (p) => { p.mode = 'song' }, /no scenes/],
  ['a song that rests', (p) => { p.mode = 'song'; p.scenes = [{ steps: 16, patterns: [-1, -1, -1, -1] }] }, /no notes/],
]
describe('silent exports of recordings', () => {
  const s = sound(sine(24000, 220)), key = 'a'.repeat(64)
  const kit = (more: Partial<Zone> = {}, edit: (p: Project) => void = () => {}) => one((p) => {
    Object.assign(p.parts[0].params, { 'mixer.a': 0, 'mixer.sampler': 1, 'sampler.sample': USER_SAMPLE })
    p.parts[0].sampling = { pick: 'turn', zones: [wholeZone({ key, name: 'Rain', frames: 24000 }, more)] }
    edit(p)
  })
  const render = (p: Project, here = true) => {
    const { zones, pick } = p.parts[0].sampling!, { l } = renderJob({ score: p, samples: [set(here ? [s] : [], zones.map(({ key: _k, name: _n, ...z }) => ({ ...z, sound: 0 })), pick), null, null, null], rate: 22050, loops: 1, solo: -1, tail: 0.2 })
    return l.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  }
  it.each<[string, Project, boolean, RegExp | null]>([
    ['one that is here sounds', kit(), true, null],
    ['one that is not here', kit(), false, /recording it plays is not stored here/],
    ['on other keys than the notes', kit({ lo: 36, hi: 40 }), true, /none of its recordings lies on the notes/],
    ['for harder strokes than there are', kit({ force: [0.95, 1] }), true, /none of its recordings lies on the notes/],
    ['reached by an accent', kit({ force: [0.95, 1] }, (p) => { p.parts[0].patterns[0].notes[0].accent = true }), true, null],
    ['reached by the arpeggio only', kit({ lo: 72, hi: 72 }, (p) => { Object.assign(p.parts[0].params, { 'arp.on': 1, 'arp.octaves': 2 }) }), true, null],
  ])('%s', (_, p, here, words) => {
    const why = whySilent(p, -1, () => false, () => here).join(' ')
    if (words) { expect(why).toMatch(words); expect(render(p, here)).toBeLessThan(SILENT) } else { expect(why).toBe(''); expect(render(p, here)).toBeGreaterThan(0.01) }
  })
  it('names a missing recording when only that one lies on the notes', () => {
    const p = kit({ lo: 60, hi: 60 }), z = p.parts[0].sampling!.zones[0]
    p.parts[0].sampling!.zones.push({ ...z, id: 1, key: 'b'.repeat(64), lo: 40, hi: 40 })
    expect(whySilent(p, -1, () => true, (k) => k !== key).join()).toMatch(/recordings for the notes it plays are not stored/)
  })
})
describe('silent exports', () => {
  it.each(CASES)('%s is explained, and really is silent', (_, edit, words) => {
    const p = one(edit), why = whySilent(p, -1, () => false)
    expect(why.join(' ')).toMatch(words)
    if (p.mode !== 'song' || p.scenes.length) expect(level(p)).toBeLessThan(SILENT)
  })
  it('says nothing about a project that sounds', () => {
    expect(whySilent(one(), -1)).toEqual([])
    expect(level(one())).toBeGreaterThan(0.01)
  })
  it('one part alone ignores mute and solo, as the export does', () => {
    const p = one((x) => { x.parts[0].mute = true; x.parts[1].solo = true })
    expect(whySilent(p, 0)).toEqual([])
    expect(level(p, 0)).toBeGreaterThan(0.01)
    expect(whySilent(p, 1).join()).toMatch(/Instrument B: it has no notes/)
  })
  it('finds the way through unusual patches', () => {
    expect(whySilent(one((p) => { p.parts[0].params['mixer.a'] = 0; p.parts[0].cables = wire('oscB.out>vca.in') }), -1)).toEqual([])
    expect(whySilent(one((p) => { p.parts[0].params['mixer.b'] = 1; p.parts[0].params['mixer.a'] = 1; p.parts[0].cables = wire('oscA.out>mixer.a*0') }), -1)).toEqual([])
  })
  it('knows that automation can raise a level that stands at zero', () => {
    for (const id of ['mixer.a', 'vca.level', 'master.volume']) {
      const p = one((x) => { x.parts[0].params[id] = 0; x.parts[0].patterns[0].lanes = [{ param: id, values: Array(16).fill(0.8), smooth: false }] })
      expect(whySilent(p, -1), id).toEqual([])
      expect(level(p), id).toBeGreaterThan(0.01)
    }
    expect(whySilent(one((x) => { x.parts[0].params['mixer.a'] = 0; x.parts[0].patterns[0].lanes = [{ param: 'mixer.a', values: [0, null], smooth: false }] }), -1)).toHaveLength(4)
  })
  it('does not call a filter that whistles by itself silent', () => {
    expect(whySilent(one((x) => { x.parts[0].params['mixer.a'] = 0; x.parts[0].params['filter.res'] = 1 }), -1)).toEqual([])
  })
  it('never holds back a shipped sound or song', () => {
    for (const s of PRESETS) expect(whySilent(one((p) => { Object.assign(p.parts[0], { params: { ...s.params }, cables: s.cables }) }), -1), s.id).toEqual([])
    for (const d of DEMOS) expect(whySilent(d.build(), -1), d.id).toEqual([])
  })
})
