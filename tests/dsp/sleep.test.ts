import { describe, expect, it } from 'vitest'
import { BLOCK } from '../../src/dsp/math.ts'
import { Rack } from '../../src/dsp/rack.ts'
import { builtinSample } from '../../src/dsp/samples.ts'
import { MAX_PARTS } from '../../src/dsp/score.ts'
import { type Project, newPart, newProject, parseProject } from '../../src/project/schema.ts'
import { mustParam } from '../../src/spec/instrument.ts'
import before from './before-2.3.json'
import songs from './songs-2.2.json'
import { PLAIN, db } from './util.ts'
import { note, wire } from './rigs.ts'

const RATE = 24000
const project = (parts: number, params: Record<string, number>, cables = '', edit: (p: Project) => void = () => {}) => {
  const p = newProject()
  p.parts = Array.from({ length: parts }, (_, i) => ({ ...newPart(i), params: { ...newPart(i).params, ...PLAIN, ...params }, cables: wire(cables) }))
  edit(p)
  return p
}
/** The loudest difference between a rack that sleeps and one that never does, through the same events, in dB; and the share of blocks slept. */
function apart(p: Project, act: (both: (f: (r: Rack) => void) => void, go: (seconds: number) => void) => void) {
  const a = new Rack(RATE, structuredClone(p)), b = new Rack(RATE, structuredClone(p))
  for (const x of b.parts) x.sleeps = false
  let worst = 0, slept = 0, blocks = 0, loud = 0
  act((f) => { f(a); f(b) }, (seconds) => {
    for (let n = 0; n < (seconds * RATE) / BLOCK; n++) {
      a.render(true)
      b.render(true)
      blocks++
      if (a.parts[0].asleep) slept++
      for (let i = 0; i < BLOCK; i++) { worst = Math.max(worst, Math.abs(a.L[i] - b.L[i]), Math.abs(a.R[i] - b.R[i])); loud = Math.max(loud, Math.abs(b.L[i])) }
    }
  })
  expect(loud).toBeGreaterThan(0.01)
  return { off: db(worst), slept: slept / blocks }
}
const set = (r: Rack, id: string, v: number) => r.parts[0].setParam(mustParam(id).index, v)
/** Short notes with rests of odd lengths between them. */
const phrase = (both: (f: (r: Rack) => void) => void, go: (seconds: number) => void) => {
  for (const [n, rest] of [[60, 1.3], [48, 2.71], [67, 0.9], [55, 5.03], [72, 0.4]]) {
    both((r) => r.liveOn(0, n, 0.8))
    go(0.11)
    both((r) => r.liveOff(0, n))
    go(rest)
  }
}

describe('a part with nothing to say', () => {
  it.each<[string, Record<string, number>, string]>([
    ['no effects', {}, ''],
    ['short echoes', { 'delay.on': 1, 'delay.sync': 0, 'delay.time': 0.13, 'delay.feedback': 0.3, 'delay.mix': 0.6 }, ''],
    ['a small room', { 'reverb.on': 1, 'reverb.size': 0, 'reverb.mix': 0.6 }, ''],
    ['chorus and phaser, which turn by themselves', { 'chorus.on': 1, 'chorus.rate': 1.7, 'phaser.on': 1, 'phaser.rate': 0.31, 'phaser.feedback': 0.4 }, ''],
    ['drive', { 'drive.on': 1, 'drive.amount': 0.6 }, ''],
    ['a free LFO on the pitch', { 'lfo1.rate': 0.37, 'oscA.fm': 0 }, 'lfo1.out>oscA.pitch*0.2'],
    ['a square LFO on the filter', { 'lfo2.rate': 3.3, 'lfo2.shape': 3, 'filter.cutoff': 900 }, 'lfo2.out>filter.cv'],
    ['an LFO of chance', { 'lfo2.rate': 7, 'lfo2.shape': 4, 'filter.cutoff': 900 }, 'lfo2.out>filter.cv'],
    ['an LFO that moves the other', { 'lfo1.rate': 0.21, 'lfo2.rate': 2, 'filter.cutoff': 900 }, 'lfo1.out>lfo2.rate lfo2.out>filter.cv'],
    ['an LFO led into an effect', { 'reverb.on': 1, 'reverb.size': 0, 'lfo1.rate': 5 }, 'lfo1.out>chorus.in vca.out>reverb.in'],
    ['noise and drift', { 'mixer.noise': 0.5, 'noise.color': 1, 'control.mode': 3 }, ''],
    ['every effect at once', { 'drive.on': 1, 'phaser.on': 1, 'chorus.on': 1, 'delay.on': 1, 'delay.time': 0.09, 'delay.feedback': 0.2, 'delay.sync': 0, 'reverb.on': 1, 'reverb.size': 0 }, ''],
  ])('sounds as if it had stayed awake: %s', (_, params, cables) => {
    const { off, slept } = apart(project(1, params, cables), phrase)
    expect(off).toBeLessThan(-120)
    expect(slept).toBeGreaterThan(0.2)
  })
  it('wakes for a knob that is turned in silence, and for an echo time that reaches back further', () => {
    const { off } = apart(project(1, { 'delay.on': 1, 'delay.sync': 0, 'delay.time': 0.1, 'delay.feedback': 0, 'delay.mix': 0.8, 'drive.on': 1 }), (both, go) => {
      both((r) => r.liveOn(0, 60, 0.9)); go(0.3)
      both((r) => r.liveOff(0, 60)); go(0.7)
      both((r) => set(r, 'delay.time', 1.4)); go(2)
      both((r) => set(r, 'drive.amount', 0.9)); go(0.5)
      both((r) => set(r, 'phaser.on', 1)); go(0.5)
      phrase(both, go)
    })
    expect(off).toBeLessThan(-120)
  })
  it('keeps its place in the song, with automation and an arpeggio, and does not lose a step', () => {
    const p = project(1, { 'arp.on': 1, 'env2.release': 0.01, 'lfo1.rate': 0.9, 'filter.cutoff': 800 }, 'lfo1.out>filter.cv', (q) => {
      q.parts[0].patterns = [{ length: 32, notes: [note(0, 2, 48), note(0, 2, 55), note(17.3, 1, 60)], lanes: [{ param: 'filter.res', smooth: true, values: Array.from({ length: 64 }, (_, i) => (i % 5) / 6) }] }]
    })
    const { off, slept } = apart(p, (both, go) => { both((r) => r.play(0)); go(12); both((r) => r.stop()); go(3); both((r) => r.play(8)); go(4) })
    expect(off).toBeLessThan(-120)
    expect(slept).toBeGreaterThan(0.3)
  })
  it('never cuts a tail that can still be heard, and does not sleep while an echo is on its way', () => {
    const r = new Rack(RATE, project(1, { 'delay.on': 1, 'delay.sync': 0, 'delay.time': 1.5, 'delay.feedback': 0.5, 'delay.mix': 1 }))
    r.liveOn(0, 60, 0.9)
    for (let n = 0; n < 60; n++) r.render()
    r.liveOff(0, 60)
    for (let n = 0; n < (4 * RATE) / BLOCK; n++) { r.render(); expect(r.parts[0].asleep).toBe(false) }
  })
  it('sleeps from the first moment, and every idle part does', () => {
    const r = new Rack(RATE, project(8, {}), MAX_PARTS)
    for (let n = 0; n < 4; n++) r.render()
    expect(r.parts.map((x) => x.asleep)).toEqual(Array(8).fill(true))
  })
  it('stays awake where effects feed each other in a circle', () => {
    const r = new Rack(RATE, project(1, { 'delay.on': 1 }, 'reverb.out>chorus.in'))
    for (let n = 0; n < 40; n++) r.render()
    expect(r.parts[0].asleep).toBe(false)
  })
})

/** What 2.2.1 made of these songs, taken from its engine before anything in it was changed: two samples three times a second. */
describe('songs from before 2.3', () => {
  // Files as 2.2.1 wrote them, not the songs of today: those may be mixed anew, a player's own may not change.
  it.each(Object.entries(songs))('%s, opened from its file, sounds the same to the last place', (id, file) => {
    const p = parseProject(file), r = new Rack(RATE, p), take: number[] = []
    for (const [i, x] of p.parts.entries()) r.setSample(i, builtinSample(x.params['sampler.sample']), true)
    r.play(0)
    const go = (s: number) => { for (let n = 0; n < s * 750; n++) { r.render(); if (n % 250 === 249) take.push(r.L[7], r.R[23]) } }
    go(8)
    r.stop()
    go(11)
    r.play(16)
    go(4)
    const was = (before as Record<string, number[]>)[id]
    expect(take).toHaveLength(was.length)
    expect(Math.max(...take.map((x, i) => Math.abs(x - was[i])))).toBeLessThan(2e-7)
  })
})
