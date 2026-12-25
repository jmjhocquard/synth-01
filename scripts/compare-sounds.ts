/**
 * Finds sounds that are too much alike. Every preset plays its own notes and one common note; what comes out is reduced to
 * the strength of 20 bands of hearing at six moments, in decibels, and every pair is compared. Run with
 * `node scripts/compare-sounds.ts [n]` to list the n closest pairs. It measures; whether two sounds feel different is for ears.
 */
import { renderJob } from '../src/audio/render.ts'
import { PRESETS } from '../src/content/presets.ts'
import { builtinSample } from '../src/dsp/samples.ts'
import { newProject } from '../src/project/schema.ts'

const RATE = 32000, SIZE = 1024, BANDS = 20, MOMENTS = [0.02, 0.12, 0.4, 0.9, 1.7, 2.6]
const edge = Array.from({ length: BANDS + 1 }, (_, i) => Math.round((40 * (15000 / 40) ** (i / BANDS) * SIZE) / RATE))
/** Energy per band around one moment, by a plain Fourier sum over the bins that are needed. */
function bands(x: Float32Array, at: number): number[] {
  const from = Math.round(at * RATE), out = new Array<number>(BANDS).fill(1e-9)
  for (let b = 0; b < BANDS; b++) {
    const lo = Math.max(1, edge[b]), hi = Math.max(lo + 1, edge[b + 1]), step = Math.max(1, Math.floor((hi - lo) / 6))
    for (let k = lo; k < hi; k += step) {
      let re = 0, im = 0
      for (let i = 0; i < SIZE; i++) {
        const v = (x[from + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE)), a = (2 * Math.PI * k * i) / SIZE
        re += v * Math.cos(a); im += v * Math.sin(a)
      }
      out[b] += (re * re + im * im) * step
    }
  }
  return out
}
const prints = PRESETS.map((p) => {
  const all: number[] = []
  for (const notes of [p.try, [p.category === 'Bass' ? 36 : 60]]) {
    const proj = newProject()
    proj.tempo = 120
    Object.assign(proj.parts[0].params, p.params)
    proj.parts[0].cables = p.cables
    proj.parts[0].patterns = [{ length: 16, lanes: [], notes: notes.map((n, i) => ({ id: i + 1, start: 0, length: 12, pitch: n, velocity: 0.8, accent: false, probability: 1 })) }]
    const smp = proj.parts.map((x) => (x.params['mixer.sampler'] > 0 || x.params['mixer.grains'] > 0 ? builtinSample(x.params['sampler.sample']) : null))
    const { l, r } = renderJob({ score: proj, samples: smp, rate: RATE, loops: 1, solo: -1, tail: 1 })
    const mono = l.map((v, i) => (v + r[i]) / 2), e = MOMENTS.flatMap((t) => bands(mono, t)), top = Math.max(...e)
    all.push(...e.map((v) => Math.max(-48, 10 * Math.log10(v / top))))
  }
  return all
})
const pairs: [number, string][] = []
for (let a = 0; a < prints.length; a++) for (let b = a + 1; b < prints.length; b++) {
  const d = Math.sqrt(prints[a].reduce((s, v, i) => s + (v - prints[b][i]) ** 2, 0) / prints[a].length)
  pairs.push([d, `${PRESETS[a].id} (${PRESETS[a].category}) / ${PRESETS[b].id} (${PRESETS[b].category})`])
}
pairs.sort((x, y) => x[0] - y[0])
console.log(`${PRESETS.length} sounds, ${pairs.length} pairs, median difference ${pairs[pairs.length >> 1][0].toFixed(1)} dB. Closest:`)
for (const [d, name] of pairs.slice(0, Number(process.argv[2] ?? 15))) console.log(d.toFixed(1).padStart(6), name)
