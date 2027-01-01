/** Writes public/third-party-notices.txt from the licence files of every package that ends up in the published app. Run with `pnpm notices`. */
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const root = new URL('..', import.meta.url).pathname
const own = JSON.parse(readFileSync(`${root}package.json`, 'utf8'))
const found = new Map<string, string>()
const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`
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
for (const d of Object.keys(own.dependencies)) visit(d, root)
// A build of Hubot Sans with fewer characters and a plain zero. Its licence reserves the name, so ours has another.
found.set('Synth01 Text', `Synth01 Text, made from Hubot Sans by GitHub\nLicence: OFL-1.1\nhttps://github.com/github/hubot-sans\nChanged for SYNTH-01: fewer characters, a zero without a bar, another name (scripts/build-text-font.py).\n\n${readFileSync(`${root}src/ui/fonts/synth01-text-OFL.txt`, 'utf8').trim()}\n`)
// The strokes of the brushed plates come from a photograph. CC0 asks for no credit; it is given all the same.
found.set('Metal009', 'Metal009, a photographed map of brushed metal, by ambientCG.com\nLicence: CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/\nhttps://ambientcg.com/a/Metal009\nChanged for SYNTH-01: only the strokes are kept, as a small tile (src/ui/brush.png, scripts/write-brush.ts).\n')
// The page about the instrument moves with these two. Neither package contains its licence as a file.
const version = (name: string) => JSON.parse(readFileSync(`${root}node_modules/${name}/package.json`, 'utf8')).version
found.set('gsap', `gsap ${version('gsap')}, with ScrollTrigger, on the page about the instrument\nCopyright 2008-2026, GreenSock. All rights reserved.\nLicence: GSAP Standard "No Charge" Licence, https://gsap.com/standard-license\nIt is not part of the MIT licence of SYNTH-01. Whoever takes this page over uses GSAP under its own terms.\n`)
found.set('lenis', `lenis ${version('lenis')}, on the page about the instrument\nLicence: MIT\nhttps://github.com/darkroomengineering/lenis\n\nThe MIT License\n\nCopyright (c) 2024 darkroom.engineering\n\n${MIT}\n`)
const line = `\n${'-'.repeat(78)}\n\n`
writeFileSync(`${root}public/third-party-notices.txt`, `SYNTH-01\nCopyright (c) 2026 jmjhocquard\nSource code: MIT licence, https://github.com/jmjhocquard/synth-01/blob/main/LICENSE\nOriginal 3D model, textures, pictures, sounds and songs: Creative Commons Attribution 4.0 (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/\n\nIt includes the following third-party work, each under its own licence.\n${line}${[...found.values()].join(line)}`)
console.log([...found.keys()].join(', '))
