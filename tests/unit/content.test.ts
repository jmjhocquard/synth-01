import { describe, expect, it } from 'vitest'
import { DEMOS } from '../../src/content/demos.ts'
import { CATEGORIES, PRESETS } from '../../src/content/presets.ts'
import { cleanCables } from '../../src/patch/rules.ts'
import { parseProject } from '../../src/project/schema.ts'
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
  it.each(DEMOS.map((d) => [d.id, d] as const))('%s survives a save and reload unchanged', (_, d) => {
    const p = d.build()
    expect(parseProject(JSON.parse(JSON.stringify(p)))).toEqual(p)
    for (const sc of p.scenes) sc.patterns.forEach((n, i) => { if (n >= 0) expect(p.parts[i].patterns[n]).toBeDefined() })
  })
})
