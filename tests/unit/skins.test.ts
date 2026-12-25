import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { FINISH } from '../../src/three/skins.ts'
import { SKINS } from '../../src/ui/ui.ts'

const css = readFileSync(new URL('../../src/ui/skins.css', import.meta.url), 'utf8')
const read = (id: string) => {
  const at = css.indexOf(`[data-skin='${id}'] {`)
  return Object.fromEntries([...css.slice(at, css.indexOf('}', at)).matchAll(/--([\w-]+): (#[0-9a-f]+)/g)].map((m) => [m[1], m[2]]))
}
const rgb = (h: string) => (h.length === 4 ? [...h.slice(1)].map((c) => c + c) : h.slice(1).match(/../g)!).map((c) => Number.parseInt(c, 16))
const mix = (a: string, share: number, b: string) => `#${rgb(a).map((v, i) => Math.round(v * share + rgb(b)[i] * (1 - share)).toString(16).padStart(2, '0')).join('')}`
const light = (h: string) => rgb(h).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

/** Colours of the materials as they were modelled, from the file itself. */
const modelled = (() => {
  const b = readFileSync(new URL('../../public/models/synth01.glb', import.meta.url)), j = JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)))
  const hex = (v: number) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0')
  return Object.fromEntries(j.materials.map((m: { name: string; pbrMetallicRoughness: { baseColorFactor?: number[] } }) => [m.name, `#${(m.pbrMetallicRoughness.baseColorFactor ?? [0, 0, 0]).slice(0, 3).map(hex).join('')}`])) as Record<string, string>
})()
test.each(SKINS)('the instrument in $name can be read', ({ id }) => {
  const own = FINISH[id], c: Record<string, string> = { ...modelled, Case: modelled.Cream, CaseInk: modelled.PrintDark, Ink: modelled.PrintDark, ...own }
  // A name that no material has would change nothing and say nothing.
  expect(Object.keys(own).filter((k) => !(k in modelled) && !['Case', 'CaseInk', 'Ink'].includes(k))).toEqual([])
  const pairs = [['CaseInk', 'Case'], ['Ink', 'Cream'], ['Ink', 'CreamDark'], ['PrintLight', 'Graphite'], ['PrintLight', 'Charcoal']]
  expect(pairs.filter(([a, b]) => contrast(c[a], c[b]) < 4.5).map(([a, b]) => `${a} on ${b} ${contrast(c[a], c[b]).toFixed(2)}`)).toEqual([])
})
test.each(SKINS)('$name can be read', ({ id, head }) => {
  const c = read(id)
  expect(c.head, 'the browser bar follows the header').toBe(head)
  const stages = ['source', 'tone', 'motion', 'effects']
  const text: [string, string, string][] = [
    ...['surface', 'surface-2', 'raised'].flatMap((b): [string, string, string][] => [[`ink on ${b}`, c.ink, c[b]], [`ink-2 on ${b}`, c['ink-2'], c[b]]]),
    ...stages.flatMap((b): [string, string, string][] => [[`ink on ${b}`, c.ink, c[b]], [`ink-2 on ${b}`, mix(c.ink, 0.86, c[b]), c[b]]]),
    ['pressed', c.surface, c.ink], ['pressed, quiet', mix(c.surface, 0.74, c.ink), c.ink],
    ['main button', c['on-accent'], c.accent], ['playing', c['on-signal'], c.signal], ['playing in the header', c['on-signal'], c['head-signal']],
    ['header', c['on-head'], c.head], ['editor', c['on-frame'], c.frame], ['editor, quiet', mix(c['on-frame'], 0.74, c.frame), c.frame],
    ['alarm', c.alarm, c.surface], ['trace', c.trace, c.glass], ['second trace', c['trace-2'], c.glass],
  ]
  expect(text.filter(([, a, b]) => contrast(a, b) < 4.5).map(([n, a, b]) => `${n} ${contrast(a, b).toFixed(2)}`)).toEqual([])
  // Marks that carry meaning, against what lies next to them.
  const marks: [string, string, string][] = [
    ['focus', c.focus, c.surface], ['focus in the header', c['head-focus'], c.head], ['focus in an editor', mix(c.signal, 0.5, c['on-frame']), c.frame],
    ['notes', c.mod, c.frame], ['accents', c.signal, c.frame], ['field border', mix(c.surface, 0.45, c.ink), c.raised], ['dial', c.accent, c.surface],
    ...stages.map((b): [string, string, string] => [`focus on ${b}`, c.focus, c[b]]),
  ]
  expect(marks.filter(([, a, b]) => contrast(a, b) < 3).map(([n, a, b]) => `${n} ${contrast(a, b).toFixed(2)}`)).toEqual([])
})
