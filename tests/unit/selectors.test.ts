import { globSync, readFileSync } from 'node:fs'
import { parseSync } from 'vite'
import { expect, it } from 'vitest'

/**
 * Code that looks for an element by a class nobody gives any more finds nothing and says nothing: the focus is lost, or the
 * page ends at a null. So every class and id named in a selector has to be given by something that is drawn.
 */
const FINDERS = /^(querySelector|querySelectorAll|closest|matches|landOn|refocus)$/
type Node = { type: string; start: number } & Record<string, unknown>
const isNode = (x: unknown): x is Node => !!x && typeof (x as Node).type === 'string'
const inside = (n: Node) => Object.values(n).flatMap((v) => (Array.isArray(v) ? v : [v])).filter(isNode)
/** Whole names, and the beginnings of those that end in a value (`at-${id}`). */
const given = new Set<string>(), begun = new Set<string>(), asked: { name: string; open: boolean; where: string }[] = []

/** The fixed pieces of every string in a part of the code, and whether a value follows at once. */
function pieces(n: Node): [text: string, open: boolean][] {
  if (n.type === 'Literal') return typeof n.value === 'string' ? [[n.value, false]] : []
  if (n.type === 'TemplateLiteral') return [...(n.quasis as { value: { cooked: string }; tail: boolean }[]).map((q): [string, boolean] => [q.value.cooked, !q.tail]), ...(n.expressions as Node[]).flatMap(pieces)]
  return inside(n).flatMap(pieces)
}
function give(n: Node) {
  for (const [text, open] of pieces(n)) for (const [i, w] of text.split(/\s+/).entries()) if (w) (open && i === text.split(/\s+/).length - 1 ? begun : given).add(w)
}
const last = (n: Node): string => (n.type === 'Identifier' ? (n.name as string) : isNode(n.property) ? last(n.property) : n.type === 'ChainExpression' ? last(n.expression as Node) : '')
function read(f: string) {
  const code = readFileSync(f, 'utf8')
  const walk = (n: Node) => {
    if (n.type === 'JSXAttribute' && isNode(n.value) && /^(className|class|id)$/.test((n.name as { name: string }).name)) give(n.value)
    if (n.type === 'AssignmentExpression' && /^(className|id)$/.test(last(n.left as Node))) give(n.right as Node)
    if (n.type === 'CallExpression') {
      const callee = n.callee as Node, name = last(callee), args = n.arguments as Node[]
      if (/^(add|toggle|replace)$/.test(name) && isNode(callee.object) && last(callee.object) === 'classList') args.forEach(give)
      if (FINDERS.test(name)) for (const a of args) for (const [text, open] of pieces(a)) {
        // What stands in square brackets may have a dot of its own: [data-port="out:lfo1.out"].
        const bare = text.replace(/\[[^\]]*(\]|$)/g, '')
        for (const m of bare.matchAll(/[.#](-?[_a-zA-Z][\w-]*)/g)) asked.push({ name: m[1], open: open && m.index + m[0].length === bare.length, where: `${f}:${code.slice(0, n.start).split('\n').length}` })
      }
    }
    inside(n).forEach(walk)
  }
  walk(parseSync(f, code).program as unknown as Node)
}
it('every class and id that the code looks for is given to something', () => {
  globSync('src/**/*.{ts,tsx}').forEach(read)
  // The page itself has one place for everything.
  for (const m of readFileSync('index.html', 'utf8').matchAll(/\b(?:id|class)="([^"]+)"/g)) for (const w of m[1].split(' ')) given.add(w)
  expect(asked.length).toBeGreaterThan(80)
  const there = (x: (typeof asked)[number]) => given.has(x.name) || [...begun].some((b) => x.name.startsWith(b)) || (x.open && [...given, ...begun].some((g) => g.startsWith(x.name)))
  expect([...new Set(asked.filter((x) => !there(x)).map((x) => `${x.where} ${x.name}`))]).toEqual([])
})
