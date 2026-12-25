/** Renders every preset and demo, prints loudness, peak and brightness, and optionally writes WAVs. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { renderJob } from '../src/audio/render.ts'
import { encodeWav } from '../src/audio/wav.ts'
import { DEMOS } from '../src/content/demos.ts'
import { PRESETS } from '../src/content/presets.ts'
import { builtinSample } from '../src/dsp/samples.ts'
import { type Project, newProject } from '../src/project/schema.ts'
import { lufs } from './loudness.ts'

const RATE = 48000
const samples = (p: Project) => p.parts.map((x) => (x.params['mixer.sampler'] > 0 || x.params['mixer.grains'] > 0 ? builtinSample(x.params['sampler.sample']) : null))
/** Share of energy below 150 Hz, 150-2k, 2k-8k, above 8k. */
function balance(x: Float32Array): string {
  const edge = [150, 2000, 8000], bands = [0, 0, 0, 0]
  const lp = edge.map((f) => 1 - Math.exp((-2 * Math.PI * f) / RATE)), s = [0, 0, 0], q = [0, 0, 0]
  for (const v of x) {
    for (let k = 0; k < 3; k++) { s[k] += (v - s[k]) * lp[k]; q[k] += (s[k] - q[k]) * lp[k] }
    bands[0] += q[0] ** 2; bands[1] += (q[1] - q[0]) ** 2; bands[2] += (q[2] - q[1]) ** 2; bands[3] += (v - q[2]) ** 2
  }
  const t = bands.reduce((a, b) => a + b, 1e-12)
  return bands.map((b) => `${Math.round((100 * b) / t)}`.padStart(3)).join(' ')
}
const out = process.argv[2] === 'wav' ? 'renders/audio' : null
if (out) mkdirSync(out, { recursive: true })
const only = process.argv[3]
const trimsAt = new URL('../src/content/trims.json', import.meta.url), trims = JSON.parse(readFileSync(trimsAt, 'utf8')) as Record<string, number>
const measured: Record<string, number> = {}, peaks: Record<string, number> = {}
if (!only || only === 'presets' || only === 'trims') for (const p of PRESETS) {
  // `trims` levels the sounds that have no level yet; `trims all` goes over every one.
  if (only === 'trims' && process.argv[4] !== 'all' && p.id in trims) continue
  const proj = newProject()
  proj.tempo = 100
  Object.assign(proj.parts[0].params, p.params)
  proj.parts[0].cables = p.cables
  const chord = p.category !== 'Drums' && [2].includes(p.params['control.mode']) && !p.params['arp.on']
  const len = ['Pad', 'Texture', 'Effect'].includes(p.category) ? 24 : chord ? 10 : 5
  proj.parts[0].patterns = [{ length: 32, lanes: [], notes: p.try.map((n, i) => ({ id: i + 1, start: p.params['arp.on'] || chord ? 0 : (i * 6) % 30, length: p.params['arp.on'] ? 28 : len, pitch: n, velocity: 0.8, accent: false, probability: 1 })) }]
  const { l, r } = renderJob({ score: proj, samples: samples(proj), rate: RATE, loops: 1, solo: -1, tail: 2 })
  const pk = l.reduce((m, v, i) => Math.max(m, Math.abs(v), Math.abs(r[i])), 0)
  measured[p.id] = lufs([l, r])
  peaks[p.id] = pk
  console.log(p.id.padEnd(10), 'LUFS', lufs([l, r]).toFixed(1).padStart(6), 'peak', pk.toFixed(2), 'bands', balance(l), 'vol', p.params['master.volume'])
}
if (only === 'trims') {
  const goal = { Bass: -20, Keys: -20, Lead: -20, Pluck: -22, Arp: -21, Pad: -21, Texture: -22, Effect: -21, Drums: -19 }
  // Short sounds measure quieter than they feel, so none may peak above -4 dB to reach its category.
  const next = Object.fromEntries(PRESETS.map((p) => [p.id, !(p.id in measured) ? trims[p.id] : Math.round(((trims[p.id] ?? 0) + Math.min(goal[p.category] - measured[p.id], 20 * Math.log10(0.63 / peaks[p.id]))) * 10) / 10]))
  writeFileSync(trimsAt, `${JSON.stringify(next, null, 1)}\n`)
  console.log('trims written')
}
if (!only || (only !== 'presets' && only !== 'trims')) for (const d of DEMOS) {
  if (only && only !== 'demos' && only !== d.id) continue
  const p = d.build(), t = performance.now()
  const solos = process.argv[4] === 'stems' ? [-1, 0, 1, 2, 3] : [-1]
  for (const solo of solos) {
    const { l, r } = renderJob({ score: p, samples: samples(p), rate: RATE, loops: 1, solo, tail: 6 })
    const pk = l.reduce((m, v, i) => Math.max(m, Math.abs(v), Math.abs(r[i])), 0)
    console.log(d.id.padEnd(10), solo < 0 ? 'mix ' : `stem${solo}`, `${(l.length / RATE).toFixed(1)}s`, 'LUFS', lufs([l, r]).toFixed(1), 'peak', pk.toFixed(3), 'bands', balance(l), `${((performance.now() - t) / 1000).toFixed(1)}s cpu`)
    if (out && solo < 0) writeFileSync(`${out}/${d.id}.wav`, encodeWav([l, r], RATE, 16))
  }
}
