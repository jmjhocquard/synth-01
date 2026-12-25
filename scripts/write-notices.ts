/** Writes public/third-party-notices.txt from the licence files of every package that ends up in the published app. Run with `pnpm notices`. */
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const own = JSON.parse(readFileSync(`${root}package.json`, 'utf8'))
const found = new Map<string, string>()
function visit(name: string, from: string) {
  let dir = from
  while (!existsSync(join(dir, 'node_modules', name, 'package.json'))) { if (dir === '/') throw new Error(`${name} is not installed`); dir = dirname(dir) }
  const at = realpathSync(join(dir, 'node_modules', name)), p = JSON.parse(readFileSync(join(at, 'package.json'), 'utf8'))
  if (found.has(p.name)) return
  const file = readdirSync(at).find((f) => /^licen[cs]e/i.test(f))
  // The Apache licence asks for this file to be passed on.
  const notice = readdirSync(at).find((f) => /^notice/i.test(f))
  if (!file) throw new Error(`${name} has no licence file`)
  found.set(p.name, `${p.name} ${p.version}\nLicence: ${p.license}\n${p.homepage ?? ''}\n\n${readFileSync(join(at, file), 'utf8').trim()}\n${notice ? `\nNOTICE\n\n${readFileSync(join(at, notice), 'utf8').trim()}\n` : ''}`)
  for (const d of Object.keys(p.dependencies ?? {})) visit(d, at)
}
// The fonts are build dependencies, but their files are published.
for (const d of [...Object.keys(own.dependencies), ...Object.keys(own.devDependencies).filter((d) => d.startsWith('@fontsource'))]) visit(d, root)
const line = `\n${'-'.repeat(78)}\n\n`
writeFileSync(`${root}public/third-party-notices.txt`, `SYNTH-01 is released under the MIT licence. It includes the following third-party work, each under its own licence.\n${line}${[...found.values()].join(line)}`)
console.log([...found.keys()].join(', '))
