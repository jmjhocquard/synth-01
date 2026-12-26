import { describe, expect, it } from 'vitest'
import { DEMOS } from '../../src/content/demos.ts'
import { BANKS, CARD_IDS, CHARACTERS, GENRES, TECHNIQUES, technique } from '../../src/content/catalog.ts'
import { CATEGORIES, PRESETS } from '../../src/content/presets.ts'
import { cleanCables } from '../../src/patch/rules.ts'
import { parseProject, seated, toFile } from '../../src/project/schema.ts'
import { paramById } from '../../src/spec/instrument.ts'

describe('factory content', () => {
  it('has unique ids and names, and covers every category', () => {
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length)
    expect(new Set(PRESETS.map((p) => p.name)).size).toBe(PRESETS.length)
    for (const c of CATEGORIES) expect(PRESETS.filter((p) => p.category === c).length).toBeGreaterThanOrEqual(3)
  })
  it.each(PRESETS.map((p) => [p.name, p] as const))('%s uses only legal values and cables', (_, p) => {
    for (const [k, v] of Object.entries(p.params)) {
      const d = paramById.get(k)!
      expect(v).toBeGreaterThanOrEqual(d.min)
      expect(v).toBeLessThanOrEqual(d.max)
    }
    expect(cleanCables(p.cables)).toHaveLength(p.cables.length)
    expect(p.try.length).toBeGreaterThan(0)
    expect(p.tags.length).toBeGreaterThanOrEqual(3)
    // Only one cable fits an input, so a second one in the text would silently win.
    expect(new Set(p.cables.map((c) => c.to)).size).toBe(p.cables.length)
  })
  it('keeps the places that MIDI program changes count, so new sounds come last', () => {
    // The order of 2.2.1. A sound that is added goes after these.
    const then = 'init cellar squelch girder reese floor copper elastic lowtalk corner traffic longneck steelcap vinylseat wasp trunk felt stage chapel clav toyshop eleventh reedbox market quill cassette motel kite sync whistle unison lamppost motorway bottleflute grinder hands smalltalk doorbell loadingbay rosin tinsoldier lantern nightbus kalimba fence steps fogchord saturday icicles muted bluehour pinched arpeggio arcade nightdrive gutter conveyor townclock relay ladder harbour choir strings pump windows lake murmur longtide station twosuns railing blanket thread cloud shards drone static attic shingle powerlines foundreel dust ice hull machineshop liftoff lastfloor toyray crossing answering hatch insects siren inhale kit boom hats snare tom concrete ride change warehouse clap rim openhat cowbell ricebox tray bulkhead'.split(' ')
    expect(PRESETS.slice(0, then.length).map((p) => p.id)).toEqual(then)
  })
  it('every sound has a place in the catalogue, and every bank, genre and word is used', () => {
    const known = <T,>(have: readonly T[], all: readonly T[]) => have.filter((x) => !all.includes(x))
    for (const p of PRESETS) {
      expect(BANKS.map((b) => b.id), p.id).toContain(p.card.bank)
      expect([...known(p.card.genres, GENRES), ...known(p.card.character, CHARACTERS)], p.id).toEqual([])
      expect(p.card.kind, p.id).not.toBe('')
      expect(technique(p).length, p.id).toBeGreaterThan(0)
    }
    expect(CARD_IDS.filter((id) => !PRESETS.some((p) => p.id === id))).toEqual([])
    for (const b of BANKS) expect(PRESETS.filter((p) => p.card.bank === b.id).length, b.name).toBeGreaterThanOrEqual(6)
    // A choice that finds one lonely sound is not worth a line in a list.
    expect(GENRES.filter((g) => PRESETS.filter((p) => p.card.genres.includes(g)).length < 2)).toEqual([])
    expect(CHARACTERS.filter((c) => PRESETS.filter((p) => p.card.character.includes(c)).length < 4)).toEqual([])
    expect(TECHNIQUES.filter((x) => !PRESETS.some((p) => technique(p).includes(x)))).toEqual([])
  })
  it.each(DEMOS.map((d) => [d.id, d] as const))('%s survives a save and reload unchanged', (_, d) => {
    const p = seated(d.build())
    expect(parseProject(JSON.parse(JSON.stringify(toFile(p))))).toEqual(p)
    for (const sc of p.scenes) sc.patterns.forEach((n, i) => { if (n >= 0) expect(p.parts[i].patterns[n]).toBeDefined() })
  })
})
