/** Writes public/third-party-notices.txt from the licence files of every package that ends up in the published app. Run with `pnpm notices`. */
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const own = JSON.parse(readFileSync(`${root}package.json`, 'utf8'))
const found = new Map<string, string>()
/** What a package has built into it and says so in a folder of its own: the encoders are other people's work, under other licences. */
const within = (at: string): string => {
  const dir = join(at, 'licenses')
  if (!existsSync(dir)) return ''
  return readdirSync(dir).sort().map((name) => {
    const about = INSIDE[name]
    if (!about) throw new Error(`${name} is built into ${at}. Say in INSIDE what it is and where its source is.`)
    return `\nCONTAINS ${about}\n\n${readdirSync(join(dir, name)).sort().map((f) => readFileSync(join(dir, name, f), 'utf8').trim()).join('\n\n')}\n`
  }).join('')
}
const INSIDE: Record<string, string> = {
  lame: 'LAME 3.100, an MP3 encoder, compiled to WebAssembly\nLicence: LGPL-2.0-or-later\nhttps://lame.sourceforge.io/\nIts source is at https://sourceforge.net/projects/lame/files/lame/. How it was compiled, and how to put another version in its place, is in the README of\n@mediabunny/mp3-encoder. SYNTH-01 is open source, so it can be built again with that version: https://github.com/jmjhocquard/synth-01',
  libflac: 'libFLAC, compiled to WebAssembly\nLicence: BSD-3-Clause\nhttps://xiph.org/flac/',
}
function visit(name: string, from: string) {
  let dir = from
  while (!existsSync(join(dir, 'node_modules', name, 'package.json'))) { if (dir === '/') throw new Error(`${name} is not installed`); dir = dirname(dir) }
  const at = realpathSync(join(dir, 'node_modules', name)), p = JSON.parse(readFileSync(join(at, 'package.json'), 'utf8'))
  if (found.has(p.name)) return
  const file = readdirSync(at).find((f) => /^licen[cs]e/i.test(f))
  // The Apache licence asks for this file to be passed on.
  const notice = readdirSync(at).find((f) => /^notice/i.test(f))
  if (!file) throw new Error(`${name} has no licence file`)
  found.set(p.name, `${p.name} ${p.version}\nLicence: ${p.license}\n${p.homepage ?? ''}\n\n${readFileSync(join(at, file), 'utf8').trim()}\n${notice ? `\nNOTICE\n\n${readFileSync(join(at, notice), 'utf8').trim()}\n` : ''}${within(at)}`)
  for (const d of Object.keys(p.dependencies ?? {})) visit(d, at)
}
// The fonts are build dependencies, but their files are published.
for (const d of [...Object.keys(own.dependencies), ...Object.keys(own.devDependencies).filter((d) => d.startsWith('@fontsource'))]) visit(d, root)
// These two were cut down to the characters the interface uses. Neither has a reserved font name, so they keep theirs.
for (const [name, file] of [['Mattone', 'mattone'], ['Ronzino', 'ronzino']]) found.set(name, `${name}, by Collletttivo\nLicence: OFL-1.1\nhttps://www.collletttivo.it/typefaces/${file}\nChanged for SYNTH-01: fewer characters, WOFF2 only.\n\n${readFileSync(`${root}src/ui/fonts/${file}-OFL.txt`, 'utf8').trim()}\n`)
const line = `\n${'-'.repeat(78)}\n\n`
writeFileSync(`${root}public/third-party-notices.txt`, `SYNTH-01\nCopyright (c) 2026 jmjhocquard\nSource code: MIT licence, https://github.com/jmjhocquard/synth-01/blob/main/LICENSE\nOriginal 3D model, textures, pictures, sounds and songs: Creative Commons Attribution 4.0 (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/\n\nIt includes the following third-party work, each under its own licence.\n${line}${[...found.values()].join(line)}`)
console.log([...found.keys()].join(', '))
