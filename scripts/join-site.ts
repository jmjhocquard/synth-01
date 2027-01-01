/** Puts the presentation beside the studio in `dist`, with relative addresses. Stops when a file would be overwritten. */
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'

const from = new URL('../dist-site/', import.meta.url).pathname, to = new URL('../dist/', import.meta.url).pathname, HERE = '/__here__'
const files = readdirSync(from, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => relative(from, join(f.parentPath, f.name)))
if (!files.includes('about.html')) throw new Error('The presentation has no about.html.')
for (const f of files) {
  if (existsSync(join(to, f))) throw new Error(`${f} is in both builds.`)
  if (/\.(html|css|js|svg|json)$/.test(f)) {
    const up = relative(dirname(f), '.') || '.', text = readFileSync(join(from, f), 'utf8')
    // A page that is shown in the place of any missing address cannot use relative ones. It knows where it is published.
    const here = f === '404.html' ? '/synth-01' : up === '.' ? '.' : up
    writeFileSync(join(from, f), text.replaceAll(`${HERE}/`, `${here}/`).replaceAll(HERE, here))
  }
}
const left = files.filter((f) => /\.(html|css|js)$/.test(f) && readFileSync(join(from, f), 'utf8').includes('__here__'))
if (left.length) throw new Error(`An address was not made relative in ${left.join(', ')}.`)
cpSync(from, to, { recursive: true })
rmSync(from, { recursive: true })
console.log(`${files.length} files of the presentation joined: ${files.filter((f) => f.endsWith('.html')).join(', ')}`)
