import 'fake-indexeddb/auto'
import type { Cable } from '../../src/patch/rules.ts'
import { describe, expect, it, vi } from 'vitest'

const wire = vi.hoisted(() => ({ sent: [] as Record<string, unknown>[] }))
vi.mock('../../src/audio/host.ts', () => ({ FIREFOX: false, host: { state: 'running', tele: new Float32Array(300), position: () => 0, configure() {}, sample: async () => null, onTele: () => () => {}, start: async () => true, heard: async () => true, send: (m: Record<string, unknown>) => void wire.sent.push(m) } }))
const { DEMOS, songFacts } = await import('../../src/content/demos.ts')
const { LESSONS } = await import('../../src/content/lessons.ts')
const { cleanParams } = await import('../../src/project/schema.ts')
const { inScale } = await import('../../src/music/theory.ts')
const { mustParam } = await import('../../src/spec/instrument.ts')
const { checkConnection, connect } = await import('../../src/patch/rules.ts')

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
      expect(d.listen.length, d.id).toBeGreaterThan(30)
    }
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
