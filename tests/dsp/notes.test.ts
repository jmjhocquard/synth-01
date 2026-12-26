/** One test or more for every finding of the sound review, plus the failures found while fixing them. See docs/REVIEWS.md. */
import { describe, expect, it } from 'vitest'
import { jobSeconds, renderJob } from '../../src/audio/render.ts'
import { DEMOS } from '../../src/content/demos.ts'
import { BLOCK } from '../../src/dsp/math.ts'
import { Rack } from '../../src/dsp/rack.ts'
import { type Project, newProject } from '../../src/project/schema.ts'
import { LEGATO, MONO, POLY, UNISON, note, pattern, rig, run, set, song } from './rigs.ts'
import { PLAIN, RATE, peak } from './util.ts'

describe('no voice is ever left behind', () => {
  it.each([MONO, LEGATO, POLY, UNISON])('mode %i: a tap that starts and ends at once is heard and then ends', (mode) => {
    const r = rig({ 'control.mode': mode })
    for (let i = 0; i < 6; i++) {
      r.liveOn(0, 60, 0.8)
      r.liveOff(0, 60)
      expect(peak(run(r, 0.05).l)).toBeGreaterThan(0.02)
      run(r, 1)
      expect(peak(run(r, 0.1).l)).toBeLessThan(1e-4)
      expect(r.parts[0].voiceCount).toBe(0)
    }
    // Repeated faster than the shortest note: each press starts anew, and the last one ends.
    for (let i = 0; i < 40; i++) { r.liveOn(0, 60, 0.8); r.liveOff(0, 60); r.render() }
    run(r, 1)
    expect(r.parts[0].voiceCount).toBe(0)
    r.liveOn(0, 60, 0.8); r.liveOff(0, 60); r.liveOn(0, 60, 0.8)
    expect(peak(run(r, 0.5).l.slice(-4800))).toBeGreaterThan(0.02)
    r.panic()
    run(r, 0.5)
    expect(r.parts[0].voiceCount).toBe(0)
  })
  // Finding 1.
  it.each([MONO, LEGATO, POLY, UNISON])('mode %i: two keys lifted together after an overlap', (mode) => {
    for (const order of [[60, 62], [62, 60]]) {
      const r = rig({ 'control.mode': mode }), p = r.parts[0]
      p.noteOn(60, 0.8, 0); run(r, 0.1)
      p.noteOn(62, 0.8, 0); run(r, 0.1)
      for (const n of order) p.noteOff(n, 0)
      run(r, 1)
      expect(peak(run(r, 0.2).l)).toBeLessThan(1e-4)
      expect(p.voiceCount).toBe(0)
    }
  })
  it.each([MONO, LEGATO, POLY, UNISON])('mode %i: two sequenced notes that end on the same step', (mode) => {
    for (const flip of [false, true]) {
      const notes = [note(0, 8, 48), note(4, 4, 55)]
      const r = rig({ 'control.mode': mode }, '', pattern(32, flip ? notes.reverse() : notes))
      r.play(0)
      run(r, 1.5)
      expect(peak(run(r, 1).l)).toBeLessThan(1e-4)
    }
  })
  it.each([MONO, LEGATO, POLY, UNISON])('mode %i: random fast playing, then all keys up', (mode) => {
    let seed = 7
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const r = rig({ 'control.mode': mode }), p = r.parts[0], down = new Set<number>()
    for (let i = 0; i < 3000; i++) {
      // Several events per block, at random places in it, as fast playing over MIDI delivers them.
      for (let k = 0; k < 4; k++) {
        const n = 40 + Math.floor(rnd() * 24), off = Math.floor(rnd() * BLOCK)
        if (down.has(n)) { p.noteOff(n, 0, off); down.delete(n) } else { p.noteOn(n, 0.2 + rnd() * 0.8, 0, off); down.add(n) }
      }
      r.render()
    }
    for (const n of down) p.noteOff(n, 0)
    run(r, 0.5)
    expect(p.voiceCount).toBe(0)
    p.noteOn(60, 0.8, 0)
    expect(peak(run(r, 0.1).l)).toBeGreaterThan(0.05)
  })
  it('more events in one block than the queue holds still end silent', () => {
    for (const mode of [MONO, UNISON]) {
      const r = rig({ 'control.mode': mode }), p = r.parts[0]
      for (let k = 0; k < 40; k++) { p.noteOn(60, 0.8, 0); p.noteOff(60, 0) }
      run(r, 0.5)
      expect(p.voiceCount).toBe(0)
      for (let k = 0; k < 40; k++) { p.noteOff(60, 0); p.noteOn(60, 0.8, 0) }
      expect(peak(run(r, 0.1).l)).toBeGreaterThan(0.05)
    }
  })
  it('a repeated note restarts its envelope even when it is lifted and struck on one sample', () => {
    const r = rig({ 'control.mode': MONO, 'env2.sustain': 0, 'env2.decay': 0.05 }), p = r.parts[0]
    p.noteOn(60, 0.8, 0); run(r, 0.3)
    p.noteOff(60, 0); p.noteOn(60, 0.8, 0)
    expect(peak(run(r, 0.05).l)).toBeGreaterThan(0.05)
  })
  // Finding 4.
  it.each([[POLY, MONO], [POLY, LEGATO], [POLY, UNISON], [UNISON, MONO], [UNISON, POLY], [MONO, POLY], [LEGATO, UNISON]])('changing voices from %i to %i with keys held', (a, b) => {
    const r = rig({ 'control.mode': a }), p = r.parts[0]
    for (const n of [60, 64, 67]) p.noteOn(n, 0.8, 0)
    run(r, 0.2)
    set(r, 'control.mode', b)
    run(r, 0.2)
    expect(p.voiceCount).toBe([1, 1, 3, 4][b])
    for (const n of [60, 64, 67]) { p.noteOff(n, 0); run(r, 0.02) }
    run(r, 0.5)
    expect(p.voiceCount).toBe(0)
  })
  it('a voice gated shut by an LFO during its release comes back', () => {
    const r = rig({ 'env2.release': 4, 'lfo1.shape': 3, 'lfo1.rate': 1, 'lfo1.depth': 1 }, 'lfo1.out>vca.am'), p = r.parts[0]
    p.noteOn(60, 0.8, 0); run(r, 0.1); p.noteOff(60, 0)
    run(r, 1.05)
    expect(peak(run(r, 0.3).l)).toBeGreaterThan(0.005)
  })
})

describe('the transport never drops or adds an event', () => {
  // Finding 2.
  const counted = (r: Rack) => {
    const got: number[] = [], p = r.parts[0], on = p.noteOn.bind(p)
    p.noteOn = (n, ...rest) => { got.push(n); on(n, ...rest) }
    return got
  }
  it.each([40, 73.7, 97.3, 120, 123, 174, 240])('%d BPM: every pass of a loop plays its first and last step', (tempo) => {
    for (const steps of [16, 12, 7]) {
      const r = rig({}, '', song(steps, [note(0, 0.5, 60), note(steps - 1, 0.5, 72)], tempo)), got = counted(r)
      const passes = 60
      r.parts.forEach((p) => { p.render = () => {} })
      r.play(0)
      const n = Math.ceil((((passes - 0.02) * steps * 15) / tempo) * RATE / BLOCK)
      for (let i = 0; i < n; i++) r.render()
      expect([got.filter((x) => x === 60).length, got.filter((x) => x === 72).length], `${steps} steps`).toEqual([passes, passes])
    }
  })
  it('the loop point does not drift from exact time', () => {
    const tempo = 123, r = rig({}, '', song(16, [note(0, 0.5, 60)], tempo)), at: number[] = [], p = r.parts[0]
    let block = 0
    p.noteOn = (_n, _v, _s, off = 0) => { at.push(block * BLOCK + off) }
    r.play(0)
    for (; block < 200 * 1500; block++) r.render()
    expect(at.length).toBeGreaterThan(90)
    at.forEach((x, i) => { expect(Math.abs(x - (i * 16 * 15 * RATE) / tempo)).toBeLessThan(1.5) })
  })
  /** When each note starts, in samples, while the engine runs for some steps at 120 BPM (6000 samples a step). */
  const strikes = (notes: ReturnType<typeof note>[], steps: number, edit: (p: Project) => void = () => {}) => {
    const r = rig({}, '', (p) => { pattern(16, notes)(p); edit(p) }), at: number[] = [], p = r.parts[0]
    let block = 0
    p.noteOn = (_n, _v, _s, off = 0) => { at.push(block * BLOCK + off) }
    r.play(0)
    for (; block * BLOCK < steps * 6000 - 64; block++) r.render()
    return at
  }
  it('repeats divide the space a note fills, evenly and on time', () => {
    const at = strikes([{ ...note(0, 0.9, 60), repeat: 4 }, { ...note(4, 2, 62), repeat: 3 }, note(8, 1, 64)], 16)
    expect(at).toHaveLength(8)
    ;[0, 1500, 3000, 4500, 24000, 28000, 32000, 48000].forEach((x, i) => { expect(Math.abs(at[i] - x)).toBeLessThan(1.5) })
  })
  it('swing moves the strikes with the beat, never past the next step', () => {
    const at = strikes([{ ...note(0, 1, 60), repeat: 2 }, { ...note(1, 1, 62), repeat: 2 }, note(2, 1, 64)], 4, (p) => { p.swing = 0.75 })
    ;[0, 4500, 9000, 10500, 12000].forEach((x, i) => { expect(Math.abs(at[i] - x)).toBeLessThan(1.5) })
  })
  it('a repeated note plays all its strikes or none, and none past the end of the pattern', () => {
    // Two strikes lie in the last step. The other two would sound in the next pass.
    expect(strikes([{ ...note(15, 2, 60), repeat: 4 }], 64)).toHaveLength(8)
    const some = strikes(Array.from({ length: 16 }, (_, i) => ({ ...note(i, 1, 60), repeat: 2, probability: 0.5 })), 64)
    expect(some.length % 2).toBe(0)
    expect(some.length).toBeGreaterThan(30)
    expect(some.length).toBeLessThan(98)
  })
  it('a note held over the end of the song stops on time in the next pass', () => {
    const r = rig({}, '', song(16, [note(14, 4, 60)], 123))
    r.play(0)
    run(r, (18.5 * 15) / 123)
    expect(peak(run(r, 0.5).l)).toBeLessThan(1e-4)
  })
  // One test for each song, so that a busy machine has a minute for each and not for all.
  it.each(DEMOS.map((d) => [d.id, d] as const))('the shipped song %s fires the same notes on every pass', (_, d) => {
    const p = d.build(), total = p.scenes.reduce((n, s) => n + s.steps, 0), r = new Rack(RATE, { ...p, loopSong: true }), laps: number[] = [0, 0, 0]
    let pass = 0, last = 0
    for (const q of r.parts) { q.render = () => {}; q.noteOn = () => { laps[pass]++ } }
    r.play(0)
    for (let blocks = 0; pass < 3; blocks++) {
      if (blocks > 1e6) throw new Error(`${d.id} never came round`)
      // Counted by the position at the end of the block: the note on beat one belongs to the new pass.
      const inc = (p.tempo / 15 / RATE) * BLOCK
      // The same margin as in the engine: a block may end exactly on the last step.
      if (last + inc >= total - 1e-9) {
        const before = laps[pass]
        r.render()
        const extra = laps[pass] - before
        laps[pass] = before
        if (++pass < 3) laps[pass] += extra
      } else r.render()
      last = r.pos
    }
    expect(laps[1], d.id).toBe(laps[2])
    expect(laps[1], d.id).toBeGreaterThan(20)
    const starts = p.parts.filter((x) => { const i = p.scenes[0].patterns[p.parts.indexOf(x)]; return i >= 0 && x.patterns[i]?.notes.some((n) => n.start === 0) }).length
    expect(starts, d.id).toBeGreaterThan(0)
  })
  it('an arpeggio held through the loop point keeps its note lengths', () => {
    const r = rig({ 'arp.on': 1, 'arp.rate': 4, 'arp.gate': 0.5 }, '', song(7, [], 123)), p = r.parts[0]
    p.noteOn(60, 0.8, 0)
    r.play(0)
    const x = run(r, 4).l
    // Never sounding for longer than the half-gate allows, with room for release.
    let on = 0, longest = 0
    for (let i = 0; i + 96 < x.length; i += 96) { on = peak(x.slice(i, i + 96)) > 0.01 ? on + 1 : 0; longest = Math.max(longest, on) }
    expect((longest * 96) / RATE).toBeLessThan((15 / 123) * 2 * 0.5 + 0.02)
  })
  // Finding 3.
  it.each([[120, 44100], [123, 44100], [97.3, 44100], [140, 48000], [123, 48000], [120, 48000]])('an export at %d BPM and %i Hz ends without an extra note', (tempo, rate) => {
    for (const arp of [0, 1]) {
      const p = newProject()
      Object.assign(p.parts[0].params, PLAIN, { 'env2.release': arp ? 0.02 : 0.3, 'arp.on': arp, 'arp.gate': 0.5 })
      for (const x of p.parts) x.cables = []
      pattern(16, arp ? [note(0, 16, 60)] : [note(0, 1, 60)], tempo)(p)
      const job = { score: p, samples: [null, null, null, null], rate, loops: 2, solo: -1, tail: 5 }
      const x = renderJob(job), body = Math.round(jobSeconds(job) * rate)
      expect(peak(x.l)).toBeGreaterThan(0.05)
      expect(peak(x.l.slice(body)), `arp ${arp}`).toBeLessThan(1e-3)
      expect(x.l.length).toBeLessThan(body + rate)
    }
  })
})
