import { existsSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { FACTS } from '../../site/src/facts.ts'
import { PAGES, SCENES } from '../../site/src/story.ts'
import { MODULES } from '../../src/spec/instrument.ts'

const page = readFileSync('site/src/pages/about.astro', 'utf8')
it('the data sheet counts what is there instead of saying a number', () => {
  for (const [name, n] of Object.entries(FACTS)) {
    expect(n, name).toBeGreaterThan(0)
    if (name !== 'wired' && name !== 'filters') expect(page, name).toContain(`F.${name}`)
  }
})
it('every stop and every page of the studio has its picture, its words and modules that exist', () => {
  for (const n of ['hero', ...PAGES.map((p) => `phone-${p.id}`), ...SCENES.map((s) => s.id), ...PAGES.map((p) => `ui-${p.id}`)]) expect(['png', 'webp'].some((e) => existsSync(`site/src/pictures/${n}.${e}`)), n).toBe(true)
  for (const s of [...SCENES, ...PAGES]) expect(s.alt.length, s.id).toBeGreaterThan(30)
  const ids = new Set(MODULES.map((m) => m.id))
  // The way through the instrument names every module once.
  expect(SCENES.flatMap((s) => s.of ?? []).sort()).toEqual([...ids].sort())
})
