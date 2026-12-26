import { globSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

/** All style sheets end up on one page. A class that two of them shape on its own changes places its author never looked at. These two go on where styles.css ends. */
const PARTS = /\/(skins|tracks)\.css$/
it('a class is shaped on its own in one style sheet only', () => {
  const owners = new Map<string, Set<string>>(), files = globSync('src/ui/**/*.css')
  for (const f of files) {
    const css = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const [, head] of css.matchAll(/([^{}]+)\{/g)) for (const one of head.split(/,(?![^()]*\))/)) {
      const bare = /^\s*\.([\w-]+)(?:::?[\w-]+)?\s*$/.exec(one)?.[1]
      if (bare) owners.set(bare, (owners.get(bare) ?? new Set()).add(f.replace(PARTS, '/styles.css')))
    }
  }
  expect(files.length).toBeGreaterThan(5)
  expect([...owners].filter(([, f]) => f.size > 1).map(([name, f]) => `.${name} in ${[...f].join(' and ')}`)).toEqual([])
})
