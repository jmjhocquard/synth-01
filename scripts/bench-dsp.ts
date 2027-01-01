/**
 * How long the engine takes for each quantum the browser asks for, measured in Node without a page.
 *   node scripts/bench-dsp.ts [other engine's src folder] [--only=name,name] [--rate=48000] [--seconds=3] [--json=file] [--heap]
 * With another engine both play the same scene side by side, a few milliseconds of one and then of the other, so that a change in the load of the
 * machine meets both; `vs` sets each stretch against the one beside it. The checksum tells whether they made the same sound, sample for sample.
 * Times are of the sound engine alone: no messages, no telemetry, no output device. With --heap it counts garbage instead of time.
 */
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { Session } from 'node:inspector/promises'
import { cpus, loadavg } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Note } from '../src/dsp/score.ts'
import type { Cable } from '../src/patch/rules.ts'
import type { Project } from '../src/project/schema.ts'

const arg = (k: string) => process.argv.find((x) => x.startsWith(`--${k}=`))?.slice(k.length + 3)
const other = process.argv.slice(2).find((x) => !x.startsWith('--'))
const RATE = Number(arg('rate') ?? 48000), SECONDS = Number(arg('seconds') ?? 3), QUANTUM = 128

type Engine = typeof import('../src/dsp/rack.ts') & typeof import('../src/dsp/samples.ts') & typeof import('../src/content/presets.ts') & typeof import('../src/content/demos.ts') & typeof import('../src/project/schema.ts') & typeof import('../src/dsp/tables.ts') & typeof import('../src/dsp/copies.ts')
async function load(src: string): Promise<Engine> {
  const at = (f: string) => import(pathToFileURL(resolve(src, f)).href)
  const all = await Promise.all(['dsp/rack.ts', 'dsp/samples.ts', 'content/presets.ts', 'content/demos.ts', 'project/schema.ts', 'dsp/tables.ts', 'dsp/copies.ts'].map(at))
  const e = Object.assign({}, ...all) as Engine
  e.warmTables()
  return e
}
const wire = (s: string): Cable[] => s.split(' ').filter(Boolean).map((w, i) => { const [from, to] = w.split('>'); return { id: `${i}`, from, to, amount: 0.6, color: 0 } })

interface Scene { parts: number; voices: number; params?: Record<string, number>; preset?: string; cables?: string; edit?: (p: Project) => void; zones?: boolean }
const FX = { 'drive.on': 1, 'phaser.on': 1, 'chorus.on': 1, 'delay.on': 1, 'reverb.on': 1 }
const DENSE = { 'mixer.a': 0.7, 'mixer.b': 0.6, 'mixer.sub': 0.5, 'mixer.noise': 0.2, 'oscA.fm': 0.4, 'oscA.pwm': 0.5, 'oscB.scan': 0.5, 'filter.res': 0.5, 'filter.env': 0.5 }
const SCENES: Record<string, Scene | string> = {
  'plain 1x1': { parts: 1, voices: 1 }, 'plain 1x8': { parts: 1, voices: 8 }, 'plain 4x4': { parts: 4, voices: 4 }, 'plain 8x8': { parts: 8, voices: 8 },
  'wavetable 1x8': { parts: 1, voices: 8, params: { 'mixer.a': 0, 'mixer.b': 0.8, 'oscB.scan': 0.7 } },
  'fm 1x8': { parts: 1, voices: 8, params: { 'oscA.wave': 0, 'oscA.fm': 0.8 } },
  'sync 1x8': { parts: 1, voices: 8, params: { 'mixer.a': 0.3, 'mixer.b': 0.8, 'oscB.sync': 1, 'oscB.tune': 7 } },
  'sampler 1x8': { parts: 1, voices: 8, params: { 'mixer.a': 0, 'mixer.sampler': 0.8, 'sampler.mode': 1 } },
  'zones 1x8': { parts: 1, voices: 8, zones: true, params: { 'mixer.a': 0, 'mixer.sampler': 0.8, 'sampler.sample': 5 } },
  'grains 1x8': { parts: 1, voices: 8, params: { 'mixer.a': 0, 'mixer.grains': 0.8, 'grains.density': 40, 'grains.size': 0.3 } },
  'effects 1x8': { parts: 1, voices: 8, params: FX },
  'feedback 1x8': { parts: 1, voices: 8, params: { 'oscA.fm': 0.3 }, cables: 'filter.out>oscA.fm env2.out>oscB.scan lfo1.out>filter.cv' },
  'dense 4x8': { parts: 4, voices: 8, params: { ...DENSE, ...FX }, cables: 'lfo1.out>filter.cv lfo2.out>oscA.pwm env1.out>oscB.scan' },
  'dense 8x8': { parts: 8, voices: 8, params: { ...DENSE, ...FX }, cables: 'lfo1.out>filter.cv lfo2.out>oscA.pwm env1.out>oscB.scan' },
  'arp 4x4': { parts: 4, voices: 4, params: { 'arp.on': 1, 'arp.rate': 0, 'arp.octaves': 4 } },
  'automation 4x4': { parts: 4, voices: 4, edit: (p) => { for (const x of p.parts) x.patterns[0].lanes = ['filter.cutoff', 'filter.res', 'oscA.fm', 'reverb.mix'].map((param) => ({ param, smooth: true, values: Array.from({ length: 16 }, (_, k) => (k % 5) / 4) })) } },
  'silent 8': { parts: 8, voices: 0, params: FX },
  'song lanterns': 'lanterns', 'song nightbus': 'nightbus', 'song thaw': 'thaw',
}
function scoreOf(e: Engine, s: Scene | string): Project {
  if (typeof s === 'string') return e.DEMOS.find((d) => d.id === s)!.build()
  const p = e.newProject('bench')
  p.tempo = 120
  p.parts = Array.from({ length: s.parts }, (_, i) => {
    const x = e.newPart(i)
    Object.assign(x.params, { 'env2.release': 0.4, 'vca.spread': 0.5 }, s.params)
    x.cables = wire(s.cables ?? '')
    const notes: Note[] = Array.from({ length: s.voices }, (_, v) => ({ id: v + 1, start: 0, length: 15.5, pitch: 40 + i + v * 5, velocity: 0.8, accent: false, probability: 1 }))
    // Struck again each beat as well, so that starting and stealing voices is part of what is measured.
    x.patterns = [{ length: 16, lanes: [], notes: [...notes, ...(s.voices > 1 ? [4, 8, 12].map((start, k) => ({ id: 100 + k, start, length: 1, pitch: 72 + k, velocity: 0.7, accent: false, probability: 1 })) : [])] }]
    x.level = 0.4
    return x
  })
  s.edit?.(p)
  return p
}
function rackOf(e: Engine, s: Scene | string) {
  const p = scoreOf(e, s), r = new e.Rack(RATE, p, 8)
  p.parts.forEach((x, i) => {
    if (!(x.params['mixer.sampler'] > 0 || x.params['mixer.grains'] > 0)) return
    if (typeof s !== 'string' && s.zones) zones(e, r, i)
    else r.setSample(x.slot ?? i, e.builtinSample(x.params['sampler.sample']), true)
  })
  r.play(0)
  return r
}
/** Four zones across the keys, all of one built-in recording, looped. */
function zones(e: Engine, r: InstanceType<Engine['Rack']>, i: number) {
  const s = e.builtinSample(0)!, to = s.data.length
  const zone = { sound: 1, from: 0, to, root: 60, tune: 0, gain: 0, pan: 0, fadeIn: 0, fadeOut: 0, reverse: false, whole: false, loop: { from: to >> 2, to: (to >> 2) * 3, fade: 0.02, way: 'round' as const } }
  r.setSample(i, { pick: 'turn', sounds: [{ id: 1, rate: s.rate, levels: e.copies(s.data) }], zones: [[0, 47], [48, 59], [60, 71], [72, 127]].map(([lo, hi], k) => ({ ...zone, id: k + 1, lo, hi })) }, true)
}

const pick = (sorted: Float64Array, p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]
/** One engine playing one scene, timed quantum by quantum. */
class Run {
  readonly times: number[] = []
  /** Time of each stretch, to be set against the other engine's stretch beside it. */
  readonly spans: number[] = []
  private hash = createHash('sha1')
  private rack: InstanceType<Engine['Rack']>
  constructor(e: Engine, s: Scene | string) { this.rack = rackOf(e, s) }
  go(quanta: number, counts: boolean) {
    const r = this.rack, out = new Float32Array(quanta * QUANTUM), blocks = QUANTUM / 32
    let span = 0
    for (let i = 0; i < quanta; i++) {
      const t = performance.now()
      for (let b = 0; b < blocks; b++) { r.render(true); out.set(r.outL, i * QUANTUM + b * 32) }
      const ms = performance.now() - t
      span += ms
      if (counts) this.times.push(ms)
    }
    if (counts) this.spans.push(span)
    for (const x of out) if (!Number.isFinite(x)) throw new Error('not a number in the sound')
    this.hash.update(new Uint8Array(out.buffer))
  }
  sound() { return this.hash.digest('hex').slice(0, 10) }
}
/** Where the engine makes garbage once it is compiled, by function, collected or not. */
async function garbage(e: Engine, s: Scene | string) {
  const r = rackOf(e, s), n = 6000, session = new Session(), by = new Map<string, number>()
  for (let i = 0; i < 60000; i++) r.render(true)
  session.connect()
  await session.post('HeapProfiler.startSampling', { samplingInterval: 2048, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true })
  for (let i = 0; i < n; i++) r.render(true)
  type Node = { callFrame: { functionName: string; url: string; lineNumber: number }; selfSize: number; children: Node[] }
  const walk = ({ callFrame: f, selfSize, children }: Node) => { const k = `${f.functionName || '?'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`; by.set(k, (by.get(k) ?? 0) + selfSize); children.forEach(walk) }
  walk((await session.post('HeapProfiler.stopSampling')).profile.head as Node)
  session.disconnect()
  const all = [...by.values()].reduce((a, b) => a + b, 0), each = (x: number) => ((x / n) * (QUANTUM / 32)).toFixed(0)
  return `${each(all).padStart(7)}  ${[...by].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${each(v)}`).join(', ')}`
}

const engines: [string, Engine][] = [['now', await load(resolve(import.meta.dirname, '../src'))], ...(other ? [['other', await load(other)] as [string, Engine]] : [])]
const budget = (QUANTUM / RATE) * 1000, only = arg('only')?.split(','), rows: object[] = [], heap = process.argv.includes('--heap')
console.log(`${cpus()[0].model}, Node ${process.version}, ${RATE} Hz, ${QUANTUM} frames = ${budget.toFixed(3)} ms, load ${loadavg()[0].toFixed(1)}`)
console.log(heap ? 'Bytes of garbage in each quantum after 40 seconds of sound, and who made them.' : `Percent of the time a quantum lasts. vs: time beside the other engine, median of the stretches and their middle half.\n${'scene'.padEnd(16)}engine    p50    p95    p99    max  sound       vs`)
for (const [name, scene] of Object.entries(SCENES)) {
  if (only && !only.some((o) => name.startsWith(o))) continue
  if (heap) { for (const [id, e] of engines) console.log(name.padEnd(16) + id.padEnd(6) + (await garbage(e, scene))); continue }
  // The first seconds of a scene are spent compiling it, with pauses of 10 ms that say nothing about the engine: they do not count.
  const runs = engines.map(([, e]) => new Run(e, scene)), stretch = 24
  for (const r of runs) for (let i = 0; i < (3 * RATE) / QUANTUM / stretch; i++) r.go(stretch, false)
  for (let i = 0; i < (SECONDS * RATE) / QUANTUM / stretch; i++) for (const r of i % 2 ? [...runs].reverse() : runs) r.go(stretch, true)
  runs.forEach((r, k) => {
    const all = Float64Array.from(r.times).sort(), pct = (p: number) => (100 * pick(all, p)) / budget
    const against = k || runs.length < 2 ? null : Float64Array.from(r.spans, (x, i) => x / runs[1].spans[i]).sort()
    const row = { scene: name, engine: engines[k][0], p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: pct(1), sound: r.sound(), ...(against ? { vs: [0.5, 0.25, 0.75].map((p) => pick(against, p)) } : {}), load: loadavg()[0] }
    rows.push(row)
    console.log(`${name.padEnd(16)}${row.engine.padEnd(6)}${[row.p50, row.p95, row.p99, row.max].map((x) => x.toFixed(1).padStart(7)).join('')}  ${row.sound}${row.vs ? `  ${row.vs[0].toFixed(2)} (${row.vs[1].toFixed(2)} to ${row.vs[2].toFixed(2)})` : ''}`)
  })
}
console.log(`load at the end ${loadavg()[0].toFixed(1)}`)
if (arg('json')) writeFileSync(arg('json')!, JSON.stringify({ rate: RATE, quantum: QUANTUM, cpu: cpus()[0].model, node: process.version, rows }, null, 1))
