import { expect, it } from 'vitest'
import { type Which, renderJob } from '../../src/audio/render.ts'
import { DEMOS } from '../../src/content/demos.ts'
import { builtinSample } from '../../src/dsp/samples.ts'
import { type Project, newPart, newProject } from '../../src/project/schema.ts'
import { mustParam } from '../../src/spec/instrument.ts'
import { PLAIN, db } from './util.ts'
import { note, wire } from './rigs.ts'

const RATE = 24000
const run = (p: Project, solo: Which, open = true) => renderJob({ score: p, samples: p.parts.map((x) => builtinSample(x.params['sampler.sample'])), rate: RATE, loops: 1, solo, open, tail: 4 })
/** The loudest place where the files added up are not the mix, in dB. */
function gap(mix: { l: Float32Array; r: Float32Array }, files: { l: Float32Array; r: Float32Array }[]) {
  let worst = 0
  for (const side of ['l', 'r'] as const) for (let n = 0; n < Math.max(mix.l.length, ...files.map((f) => f.l.length)); n++) worst = Math.max(worst, Math.abs((mix[side][n] ?? 0) - files.reduce((s, f) => s + (f[side][n] ?? 0), 0)))
  return db(worst)
}
/** Eight unlike instruments: cables, free LFOs, noise, delay and reverb, one muted. */
const eight = () => {
  const p = newProject('Eight')
  p.parts = Array.from({ length: 8 }, (_, i) => {
    const more = { 'master.volume': 0.6, 'delay.on': i % 2, 'delay.mix': 0.3, 'delay.feedback': 0.5, 'reverb.on': i % 3 ? 1 : 0, 'reverb.mix': 0.3, 'chorus.on': i === 5 ? 1 : 0, 'mixer.noise': i === 4 ? 0.4 : 0, 'mixer.sampler': i === 6 ? 0.6 : 0 }
    for (const id in more) mustParam(id)
    return { ...newPart(i), level: 0.4 + i * 0.05, pan: i / 4 - 0.9, params: { ...newPart(i).params, ...PLAIN, ...more }, cables: wire(i === 3 ? 'lfo1.out>filter.cv*-0.4' : '') }
  })
  p.parts.forEach((x, i) => { x.patterns[0].notes = [note(i, 4, 48 + i * 3), note(8, 6, 60 + i)] })
  return p
}

it('one file for each instrument adds up to the mix before the limiter, within -80 dB', () => {
  // Each file ends once it is quieter than 3e-5, -90 dB; that is all that may be missing.
  for (const p of [eight(), { ...DEMOS[0].build(), mode: 'pattern' as const }]) {
    const mix = run(p, -1), files = p.parts.map((_, i) => run(p, i))
    expect(mix.l.reduce((a, x) => Math.max(a, Math.abs(x)), 0)).toBeGreaterThan(0.05)
    expect(gap(mix, files)).toBeLessThan(-80)
  }
})
it('chosen instruments in one file are those instruments, also when muted or when another is on solo', () => {
  const p = eight(), plain = run(p, [1, 4])
  expect(gap(plain, [run(p, 1), run(p, 4)])).toBeLessThan(-80)
  p.parts[1].mute = true
  p.parts[6].solo = true
  expect(run(p, [1, 4]).l).toEqual(plain.l)
})
it('a muted instrument is not in the mix, and says how far the limiter went', () => {
  const p = eight()
  p.parts[2].mute = true
  expect(gap(run(p, -1), [0, 1, 3, 4, 5, 6, 7].map((i) => run(p, i)))).toBeLessThan(-80)
  for (const x of p.parts) x.level = 1
  expect(run(p, -1, false).held).toBeLessThan(1)
  expect(run(p, -1).held).toBeGreaterThanOrEqual(0.999)
})
it('an echo that is still on its way is in the file of its instrument, however long the silence before it', () => {
  const p = newProject('Echo')
  // A short note late in the pattern with echoes 1.5 s apart, beside an instrument that rings for four seconds.
  const sounds: Record<string, number>[] = [{ 'delay.on': 1, 'delay.time': 1.5, 'delay.sync': 0, 'delay.feedback': 0.6, 'delay.mix': 0.5, 'env2.release': 0.02 }, { 'env2.release': 4 }]
  p.parts = sounds.map((more, i) => ({ ...newPart(i), params: { ...newPart(i).params, ...PLAIN, ...more }, patterns: [{ length: 16, lanes: [], notes: [note(i ? 0 : 14, 0.5, 60)] }] }))
  for (const id of ['delay.time', 'delay.sync', 'env2.release']) mustParam(id)
  const mix = run(p, -1), files = [run(p, 0), run(p, 1)]
  expect(files[0].l.length / RATE).toBeGreaterThan(5)
  expect(gap(mix, files)).toBeLessThan(-80)
})
it('a file still ends a fifth of a second after its last sound', () => {
  const p = newProject('Short')
  p.parts = [{ ...newPart(0), params: { ...newPart(0).params, ...PLAIN }, patterns: [{ length: 16, lanes: [], notes: [note(15.5, 0.5, 60)] }] }]
  const { l } = run(p, -1), end = l.findLastIndex((x) => Math.abs(x) >= 3e-5)
  expect((l.length - end) / RATE).toBeGreaterThan(0.1)
  expect((l.length - end) / RATE).toBeLessThan(0.25)
})
