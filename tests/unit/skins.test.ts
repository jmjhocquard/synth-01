import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { FINISH } from '../../src/three/skins.ts'
import { FINISHES, type Finish, SIGNALS } from '../../src/spec/finish.ts'
import { finishCss } from '../../scripts/write-tokens.ts'
import { SPLIT } from '../../src/three/surface.ts'
import { SKINS } from '../../src/ui/ui.ts'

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
  const own = FINISH[id], c: Record<string, string> = { ...modelled, ...own }, lights = ['BlueLight', 'GreenLight']
  // A name that no material has would change nothing and say nothing. Some are told apart in the browser from one in the file, and two colours are for the renders.
  expect(Object.keys(own).filter((k) => !(k in modelled) && !SPLIT.some(([name, from]) => name === k && from in modelled) && !lights.includes(k))).toEqual([])
  const pairs = [['InkShell', 'Shell'], ['Ink', 'Plate'], ['InkLight', 'Graphite'], ['InkLight', 'Dark'], ['InkKey', 'KeyWhite']]
  expect(pairs.filter(([a, b]) => contrast(c[a], c[b]) < 4.5).map(([a, b]) => `${a} on ${b} ${contrast(c[a], c[b]).toFixed(2)}`)).toEqual([])
})
test('the style sheet has the colours of the specification', () => {
  expect(readFileSync(new URL('../../src/ui/styles/finish.css', import.meta.url), 'utf8')).toBe(finishCss())
})
test.each(SKINS)('$name can be read', ({ id, head }) => {
  const f: Finish = FINISHES[id], s = f.dark ? SIGNALS.onDark : SIGNALS, glass = '#0b0c0d', night = '#17191a'
  expect(f.shell, 'the browser bar follows the top plate').toBe(head)
  // The mixtures are those of styles/tokens.css.
  const face = mix(f.graphite, 0.84, '#ffffff'), on = f.dark ? '#0f1011' : f.graphite, quiet = mix(f.onDark, 0.76, f.graphite)
  const text: [string, string, string][] = [
    ...(['plate', 'raised'] as const).flatMap((b): [string, string, string][] => [[`ink on ${b}`, f.ink, f[b]], [`quiet ink on ${b}`, f.ink2, f[b]]]),
    ['lettering on the shell', f.onShell, f.shell], ['graphite plate', f.onDark, f.graphite], ['graphite plate, quiet', quiet, f.graphite], ['key on graphite', f.onDark, face], ['chosen key', f.onDark, on],
    ['glass', f.onDark, glass], ['glass, quiet', '#aeb4b0', glass], ['yellow key', night, SIGNALS.yellow], ['red key', '#ffffff', SIGNALS.red], ['error', f.dark ? SIGNALS.onDark.red : '#991b0c', f.plate], ['error on graphite', SIGNALS.onDark.red, f.graphite],
  ]
  expect(text.filter(([, a, b]) => contrast(a, b) < 4.5).map(([n, a, b]) => `${n} ${contrast(a, b).toFixed(2)}`)).toEqual([])
  // Marks that carry meaning, against what lies next to them.
  const marks: [string, string, string][] = [
    ['lamp of a chosen key', SIGNALS.yellow, on], ['record', s.red, f.raised], ['scale of a knob', f.ink2, f.plate], ['value of a knob', f.ink, f.plate], ['edge of a key', mix(f.plate, 0.45, f.ink), f.plate], ['notes of the scale', SIGNALS.green, '#f1f2ef'],
    ...Object.entries(SIGNALS.onDark).flatMap(([n, c]): [string, string, string][] => [[`${n} on glass`, c, glass], [`${n} on graphite`, c, f.graphite]]),
  ]
  expect(marks.filter(([, a, b]) => contrast(a, b) < 3).map(([n, a, b]) => `${n} ${contrast(a, b).toFixed(2)}`)).toEqual([])
})
