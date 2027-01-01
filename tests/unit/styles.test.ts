import { globSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

/** All style sheets end up on one page. A class that two of them shape on its own changes places its author never looked at. Only what gives colours and what fits small screens may name it again. */
const PARTS = /\/(tokens|narrow)\.css$/
it('a class is shaped on its own in one style sheet only', () => {
  const owners = new Map<string, Set<string>>(), files = globSync('src/ui/**/*.css')
  for (const f of files) {
    if (PARTS.test(f)) continue
    const css = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const [, head] of css.matchAll(/([^{}]+)\{/g)) for (const one of head.split(/,(?![^()]*\))/)) {
      const bare = /^\s*\.([\w-]+)(?:::?[\w-]+)?\s*$/.exec(one)?.[1]
      if (bare) owners.set(bare, (owners.get(bare) ?? new Set()).add(f))
    }
  }
  expect(files.length).toBeGreaterThan(5)
  expect([...owners].filter(([, f]) => f.size > 1).map(([name, f]) => `.${name} in ${[...f].join(' and ')}`)).toEqual([])
})
it('every value a sheet or a drawing asks for by name is given somewhere', () => {
  const read = (glob: string) => globSync(glob).map((f) => [f, readFileSync(f, 'utf8')] as const), css = read('src/ui/**/*.css'), code = read('src/**/*.{ts,tsx}')
  const given = new Set([...css.flatMap(([, t]) => [...t.matchAll(/(--[\w-]+)\s*:/g)]), ...code.flatMap(([, t]) => [...t.matchAll(/['"`](--[\w-]+)['"`]\s*(?:\]\s*)?[:,]/g)])].map((m) => m[1]))
  const asked = [...css.flatMap(([f, t]) => [...t.matchAll(/var\((--[\w-]+)\)/g)].map((m) => [m[1], f])), ...code.flatMap(([f, t]) => [...t.matchAll(/(?:var\((--[\w-]+)\)|(?:getPropertyValue|ink|color)\('(--[\w-]+)'\))/g)].map((m) => [m[1] ?? m[2], f]))]
  expect(asked.length).toBeGreaterThan(500)
  expect([...new Set(asked.filter(([v]) => !given.has(v)).map(([v, f]) => `${v} in ${f}`))]).toEqual([])
})
/** Space that is not a step of the scale has to say what it measures. Hairlines (1px) and sums with a measured part (calc) speak for themselves. */
const MEASURED: Record<string, string> = {
  'controls.css margin-top -9.5px': 'half a cap of a level, to stand on its line',
  'controls.css margin-top -2.5px': 'half a groove of a level, to stand on its line',
  'live.css margin -11px': 'half the point of the pad',
  'live.css padding 3px': 'the rim of the pad',
}
it('space comes from the scale, in the studio and on the tour', () => {
  const files = [...globSync('src/ui/styles/*.css'), 'site/src/styles/site.css'], found = new Set<string>()
  let seen = 0
  for (const f of files) for (const [, name, value] of readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(?<![-\w])((?:margin|padding)(?:-[a-z-]+)?|(?:row-|column-)?gap)\s*:\s*([^;}]*)/g)) {
    seen++
    let bare = value
    for (let was = ''; was !== bare;) { was = bare; bare = bare.replace(/[a-z-]*\([^()]*\)/g, '') }
    for (const [size] of bare.matchAll(/(?<![\w.-])-?\d*\.?\d+(?:px|r?em)\b/g)) if (Math.abs(Number.parseFloat(size)) > 1) found.add(`${f.split('/').pop()} ${name} ${size}`)
  }
  expect(seen).toBeGreaterThan(500)
  expect([...found].filter((x) => !MEASURED[x])).toEqual([])
  expect(Object.keys(MEASURED).filter((x) => !found.has(x))).toEqual([])
})
/** WebKit lays a grid inside a grid out several times, and every further one multiplies that: eight deep, adding one element to the editor took seconds. What only stacks its parts there is a flex column. */
it('the editor of recordings stacks in flex columns, not in grids of one column', () => {
  const css = readFileSync('src/ui/styles/editor.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const found = [...css.matchAll(/([^{};]+)\{([^{}]*)\}/g)].filter(([, , body]) => /display:\s*grid/.test(body) && /grid-template-columns:\s*minmax\(0, 1fr\)\s*(?:;|$)/.test(body)).map(([, head]) => head.trim())
  expect(found).toEqual([])
})
