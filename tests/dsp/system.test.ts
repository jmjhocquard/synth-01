import { describe, expect, it } from 'vitest'
import { Limiter } from '../../src/dsp/fx.ts'
import { compile } from '../../src/dsp/graph.ts'
import { BLOCK, Rng } from '../../src/dsp/math.ts'
import { CLICK as METRONOME } from '../../src/dsp/monitor.ts'
import { type Note, swung } from '../../src/dsp/score.ts'
import { type Cable, checkConnection, cleanCables, connect } from '../../src/patch/rules.ts'
import { MODULES, outputById } from '../../src/spec/instrument.ts'
import { PLAIN, RATE, db, freq, mag, peak, rig, rms, run, speakers } from './util.ts'

const cab = (from: string, to: string, amount = 1): Cable => ({ id: `${from}>${to}`, from, to, amount, color: 0 })
let nid = 1
const note = (start: number, pitch = 60, o: Partial<Note> = {}): Note => ({ id: nid++, start, length: 0.5, pitch, velocity: 1, accent: false, probability: 1, ...o })
const CLICK = { ...PLAIN, 'oscA.wave': 3, 'env2.decay': 0.02, 'env2.sustain': 0 }
/** Sample index of each onset. */
function onsets(x: Float32Array, gap = 1500): number[] {
  const out: number[] = []
  let quiet = gap
  for (let i = 0; i < x.length; i++) {
    if (Math.abs(x[i]) > 0.0005) { if (quiet >= gap) out.push(i); quiet = 0 } else quiet++
  }
  return out
}

describe('patch rules', () => {
  it('accepts sensible pairs and explains refusals', () => {
    expect(checkConnection('lfo1.out', 'filter.cv', [])).toEqual({ ok: true, feedback: false })
    expect(checkConnection('oscA.out', 'filter.cv', []).ok).toBe(true)
    for (const [a, b] of [['oscA.out', 'env1.gate'], ['control.gate', 'filter.in'], ['control.pitch', 'mixer.a'], ['oscA.out', 'oscB.pitch']]) {
      const v = checkConnection(a, b, [])
      expect(v.ok, `${a} > ${b}`).toBe(false)
      if (!v.ok) expect(v.reason.length).toBeGreaterThan(10)
    }
    expect(checkConnection('filter.in', 'mixer.a', []).ok).toBe(false)
  })
  it('flags feedback through internal connections and refuses gate loops', () => {
    expect(checkConnection('filter.out', 'mixer.noise', [])).toEqual({ ok: true, feedback: true })
    expect(checkConnection('reverb.out', 'filter.in', [])).toEqual({ ok: true, feedback: true })
    expect(checkConnection('env1.out', 'env1.gate', []).ok).toBe(false)
  })
  it('keeps one plug per input', () => {
    const a = connect([], cab('lfo1.out', 'filter.cv'))
    const b = connect(a, cab('lfo2.out', 'filter.cv'))
    expect(b).toHaveLength(1)
    expect(b[0].from).toBe('lfo2.out')
    expect(cleanCables([cab('nope.out', 'filter.cv'), cab('oscA.out', 'env1.gate'), cab('lfo1.out', 'vca.am')])).toHaveLength(1)
  })
  it('orders every module once, with sources first', () => {
    const g = compile([])
    expect(new Set(g.order).size).toBe(MODULES.length)
    const at = (id: string) => g.order.indexOf(MODULES.findIndex((m) => m.id === id))
    expect(at('control')).toBeLessThan(at('oscA'))
    expect(at('mixer')).toBeLessThan(at('filter'))
    expect(at('vca')).toBeLessThan(at('drive'))
    expect(at('reverb')).toBeLessThan(at('master'))
  })
})

describe('audio really follows the cables', () => {
  it('an LFO on the amplifier creates tremolo; pulling it stops', () => {
    const depth = (cables: Cable[]) => {
      const r = rig((p) => { p.parts[0].cables = cables }, { ...PLAIN, 'oscA.wave': 0, 'lfo1.rate': 5, 'lfo1.depth': 1 })
      r.parts[0].noteOn(84, 1, 0)
      const x = run(r, 1).l
      const e: number[] = []
      for (let i = 9600; i + 480 < x.length; i += 480) e.push(rms(x, i, i + 480))
      return Math.min(...e) / Math.max(...e)
    }
    expect(depth([cab('lfo1.out', 'vca.am', 0.9)])).toBeLessThan(0.2)
    expect(depth([])).toBeGreaterThan(0.95)
  })
  it('a cable overrides the internal connection', () => {
    const r = rig((p) => { p.parts[0].cables = [cab('oscB.out', 'mixer.a')] }, { ...PLAIN, 'oscB.octave': 3, 'oscB.fine': 0, 'oscB.position': 0 })
    r.parts[0].noteOn(60, 1, 0)
    expect(freq(run(r, 0.4).l, 4800)).toBeCloseTo(523.25, 0)
  })
  it('patches effects in a new order', () => {
    const r = rig((p) => { p.parts[0].cables = [cab('vca.out', 'reverb.in'), cab('reverb.out', 'drive.in'), cab('delay.out', 'master.in')] }, { ...PLAIN, 'reverb.on': 1, 'drive.on': 1 })
    r.parts[0].noteOn(60, 1, 0)
    expect(rms(run(r, 0.3).l)).toBeGreaterThan(0.01)
  })
  it('feedback loops stay bounded and die with the note', () => {
    const r = rig((p) => { p.parts[0].cables = [cab('filter.out', 'mixer.noise'), cab('delay.out', 'delay.in')] }, { ...PLAIN, 'mixer.noise': 1, 'mixer.a': 1, 'filter.cutoff': 900, 'filter.res': 0.8, 'filter.drive': 0.6 })
    r.parts[0].noteOn(48, 1, 0)
    const x = run(r, 2).l
    expect(x.every(Number.isFinite)).toBe(true)
    expect(peak(x)).toBeLessThanOrEqual(0.8911)
  })
  it('moving a plug mid-note does not click', () => {
    const jump = (x: Float32Array) => x.reduce((m, v, i) => (i ? Math.max(m, Math.abs(v - x[i - 1])) : 0), 0)
    const r = rig(undefined, { ...PLAIN, 'oscA.wave': 0 })
    r.parts[0].noteOn(48, 1, 0)
    run(r, 0.2)
    const steady = jump(run(r, 0.1).l)
    r.parts[0].setCables({ cables: [cab('oscB.out', 'mixer.a')] })
    r.parts[0].setParam(MODULES.find((m) => m.id === 'oscB')!.params.find((p) => p.key === 'position')!.index, 0)
    expect(jump(run(r, 0.1).l)).toBeLessThan(steady * 4)
  })
  it('taps show any jack', () => {
    const r = rig(undefined, PLAIN)
    r.probe = outputById.get('env2.out')!.index
    r.parts[0].noteOn(60, 1, 0)
    run(r, 0.1)
    expect(r.tap()![0]).toBeCloseTo(1, 2)
  })
})

describe('voices', () => {
  it('frees finished voices and steals when full', () => {
    const r = rig(undefined, PLAIN)
    for (let n = 40; n < 60; n++) r.parts[0].noteOn(n, 1, 0)
    run(r, 0.05)
    expect(r.parts[0].voiceCount).toBe(8)
    r.parts[0].releaseAll()
    run(r, 0.3)
    expect(r.parts[0].voiceCount).toBe(0)
    expect(rms(run(r, 0.1).l)).toBeLessThan(1e-5)
  })
  it('mono returns to the held note; legato does not retrigger', () => {
    const r = rig(undefined, { ...PLAIN, 'oscA.wave': 0, 'control.mode': 1 })
    r.parts[0].noteOn(60, 1, 0)
    run(r, 0.1)
    r.parts[0].noteOn(72, 1, 0)
    expect(freq(run(r, 0.2).l, 2000)).toBeCloseTo(523.25, 0)
    r.parts[0].noteOff(72, 0)
    expect(freq(run(r, 0.2).l, 2000)).toBeCloseTo(261.63, 0)
    expect(r.parts[0].voiceCount).toBe(1)
  })
  it('glides, bends and stacks', () => {
    const r = rig(undefined, { ...PLAIN, 'oscA.wave': 0, 'control.mode': 0, 'control.glide': 0.6 })
    r.parts[0].noteOn(48, 1, 0)
    run(r, 0.2)
    r.parts[0].noteOn(60, 1, 0)
    const mid = freq(run(r, 0.1).l)
    expect(mid).toBeGreaterThan(135)
    expect(mid).toBeLessThan(255)
    run(r, 2)
    r.parts[0].bend = 1
    expect(freq(run(r, 0.3).l, 2000)).toBeCloseTo(261.63 * 2 ** (2 / 12), 0)
    const u = rig(undefined, { ...PLAIN, 'control.mode': 3 })
    u.parts[0].noteOn(60, 1, 0)
    run(u, 0.05)
    expect(u.parts[0].voiceCount).toBe(4)
  })
  it('panic is immediate', () => {
    const r = rig(undefined, { ...PLAIN, 'reverb.on': 1, 'delay.on': 1 })
    r.parts[0].noteOn(60, 1, 0)
    run(r, 0.5)
    r.panic()
    run(r, 0.01)
    expect(rms(run(r, 0.2).l)).toBeLessThan(1e-6)
  })
})

describe('sequencer', () => {
  const seq = (notes: Note[], o: (p: Parameters<NonNullable<Parameters<typeof rig>[0]>>[0]) => void = () => {}) =>
    rig((p) => { p.tempo = 120; p.parts[0].patterns = [{ length: 16, notes, lanes: [] }]; o(p) }, CLICK)
  it('is sample accurate', () => {
    const r = seq([0, 4, 7, 8, 12.5].map((s) => note(s)))
    r.play(0)
    const at = onsets(run(r, 2.1).l)
    const base = at[0]
    expect(at.slice(0, 5).map((a) => a - base)).toEqual([0, 24000, 42000, 48000, 75000].map((x) => expect.closeTo(x, -0.9)))
    expect(at[5] - base).toBeGreaterThan(95995)
    expect(at[5] - base).toBeLessThan(96005)
  })
  it('swings the off-beats only', () => {
    expect([0, 1, 2, 3].map((s) => swung(s, 0.5))).toEqual([0, 1, 2, 3])
    expect(swung(1, 2 / 3)).toBeCloseTo(4 / 3)
    expect(swung(2, 2 / 3)).toBe(2)
    const r = seq([0, 1].map((s) => note(s)), (p) => { p.swing = 0.75 })
    r.play(0)
    const at = onsets(run(r, 0.4).l)
    expect(Math.abs(at[1] - at[0] - 9000)).toBeLessThan(6)
  })
  it('probability repeats exactly for the same seed and varies between loops', () => {
    const hits = (seed: number) => {
      const r = seq(Array.from({ length: 16 }, (_, i) => ({ ...note(i), id: i + 1, probability: 0.5 })), (p) => { p.seed = seed })
      r.play(0)
      return onsets(run(r, 8).l).length
    }
    const a = hits(5)
    expect(hits(5)).toBe(a)
    expect(a).toBeGreaterThan(18)
    expect(a).toBeLessThan(46)
  })
  it('automation follows its lane and lets go afterwards', () => {
    const r = seq([], (p) => { p.parts[0].patterns[0].lanes = [{ param: 'filter.cutoff', smooth: false, values: [0, null, 1, ...Array(13).fill(null)] }] })
    const ix = MODULES.find((m) => m.id === 'filter')!.params[0].index
    r.play(0)
    run(r, 0.115)
    expect(r.parts[0].value(ix)).toBeLessThan(30)
    run(r, 0.24)
    expect(r.parts[0].value(ix)).toBeGreaterThan(17000)
    run(r, 0.2)
    expect(r.parts[0].value(ix)).toBeCloseTo(18000, -1)
    r.stop()
  })
  it('plays scenes in order and stops at the end', () => {
    const r = rig((p) => {
      p.tempo = 120; p.mode = 'song'; p.loopSong = false
      p.parts[0].patterns = [{ length: 16, notes: [note(0, 60)], lanes: [] }, { length: 16, notes: [note(0, 72), note(8, 72)], lanes: [] }]
      p.scenes = [{ steps: 16, patterns: [0, -1, -1, -1] }, { steps: 16, patterns: [1, -1, -1, -1] }, { steps: 8, patterns: [-1, -1, -1, -1] }]
    }, CLICK)
    r.play(0)
    const at = onsets(run(r, 6).l)
    expect(at.map((a) => Math.round((a - at[0]) / 6000))).toEqual([0, 16, 24])
    expect(r.ended).toBe(true)
    expect(r.playing).toBe(false)
  })
  it('Play from a place past the end of the song starts it over', () => {
    const r = rig((p) => {
      p.tempo = 120; p.mode = 'song'; p.loopSong = false
      p.parts[0].patterns = [{ length: 16, notes: [note(0, 60)], lanes: [] }]
      p.scenes = [{ steps: 16, patterns: [0, -1, -1, -1] }]
    })
    r.play(40)
    run(r, 0.3)
    expect(r.playing).toBe(true)
    expect(r.pos).toBeLessThan(16)
    expect(r.parts[0].voiceCount).toBeGreaterThan(0)
  })
  it('stop releases sequenced notes and leaves live ones', () => {
    const r = seq([note(0, 60, { length: 16 })], (p) => { Object.assign(p.parts[0].params, PLAIN) })
    r.play(0)
    r.parts[0].noteOn(67, 1, 0)
    run(r, 0.2)
    r.stop()
    run(r, 0.3)
    expect(r.parts[0].voiceCount).toBe(1)
  })
  it('clicks once per beat, counting in and playing', () => {
    const r = seq([])
    r.metronome.settings = { ...METRONOME, on: true }
    r.play(0, 16)
    const at = onsets(speakers(r, 4.3), 6000)
    expect(at.length).toBe(9)
    for (let i = 1; i < at.length; i++) expect(Math.abs(at[i] - at[i - 1] - 24000)).toBeLessThan(40)
  })
  it('counts in before the first step', () => {
    const r = seq([note(0)])
    r.play(0, 16)
    run(r, 1.9)
    expect(r.pos).toBe(0)
    run(r, 0.3)
    expect(r.pos).toBeGreaterThan(0)
  })
})

describe('arpeggiator', () => {
  const order = (mode: number, octaves = 1) => {
    const r = rig((p) => { p.tempo = 120 }, { ...PLAIN, 'oscA.wave': 0, 'arp.on': 1, 'arp.mode': mode, 'arp.octaves': octaves, 'arp.rate': 6, 'arp.gate': 0.9 })
    run(r, 0.001)
    while (r.clock % 4 < 3.99) r.render()
    for (const n of [67, 60, 64]) r.parts[0].noteOn(n, 1, 0)
    const out: number[] = []
    for (let i = 0; i < 7; i++) {
      const x = run(r, 0.5).l
      out.push(Math.round(69 + 12 * Math.log2(freq(x, 6000, 18000) / 440)))
    }
    return out
  }
  it('plays each order', () => {
    expect(order(0)).toEqual([60, 64, 67, 60, 64, 67, 60])
    expect(order(1)).toEqual([67, 64, 60, 67, 64, 60, 67])
    expect(order(2)).toEqual([60, 64, 67, 64, 60, 64, 67])
    expect(order(3)).toEqual([67, 60, 64, 67, 60, 64, 67])
    expect(order(0, 2)).toEqual([60, 64, 67, 72, 76, 79, 60])
  })
  it('stops when keys are lifted', () => {
    const r = rig(undefined, { ...PLAIN, 'arp.on': 1 })
    run(r, 0.001)
    r.parts[0].noteOn(60, 1, 0)
    run(r, 0.5)
    r.parts[0].noteOff(60, 0)
    run(r, 0.4)
    expect(r.parts[0].voiceCount).toBe(0)
  })
})

describe('effects and output', () => {
  it('the limiter never exceeds its ceiling and leaves quiet audio alone', () => {
    const lim = new Limiter(RATE), rng = new Rng(4)
    let top = 0
    for (let b = 0; b < 3000; b++) {
      const l = new Float32Array(BLOCK), r = new Float32Array(BLOCK), g = rng.next() < 0.1 ? 40 * rng.next() : rng.next()
      for (let i = 0; i < BLOCK; i++) { l[i] = rng.bi() * g; r[i] = rng.bi() * g }
      if (b === 1500) l[3] = Number.NaN
      lim.process(l, r, BLOCK)
      for (let i = 0; i < BLOCK; i++) top = Math.max(top, Math.abs(l[i]), Math.abs(r[i]))
    }
    expect(top).toBeLessThanOrEqual(0.8911)
    const q = new Limiter(RATE), x = new Float32Array(BLOCK * 8), y = new Float32Array(BLOCK * 8)
    for (let i = 0; i < x.length; i++) x[i] = y[i] = 0.5 * Math.sin(i * 0.1)
    q.process(x, y, x.length)
    for (let i = Limiter.LOOKAHEAD; i < x.length; i++) expect(x[i]).toBeCloseTo(0.5 * Math.sin((i - Limiter.LOOKAHEAD) * 0.1), 5)
  })
  it('synced delay repeats on the beat', () => {
    const r = rig((p) => { p.tempo = 120; p.parts[0].patterns = [{ length: 64, notes: [note(0)], lanes: [] }] }, { ...CLICK, 'delay.on': 1, 'delay.sync': 1, 'delay.time': 0.01 * 150 ** (6 / 9), 'delay.feedback': 0.6, 'delay.mix': 0.8 })
    r.play(0)
    const { l, r: rr } = run(r, 1.9)
    const mono = l.map((v, i) => v + rr[i])
    const at = onsets(mono, 5000)
    expect(at.length).toBeGreaterThanOrEqual(3)
    expect(Math.abs(at[1] - at[0] - 24000)).toBeLessThan(40)
    expect(Math.abs(at[2] - at[1] - 24000)).toBeLessThan(40)
  })
  it('reverb decays at the rate it promises', async () => {
    const { Reverb } = await import('../../src/dsp/fx.ts')
    for (const size of [0.3, 0.6]) {
      const r = rig(undefined, { ...PLAIN, 'oscA.wave': 2, 'reverb.on': 1, 'reverb.size': size, 'reverb.damp': 0, 'reverb.mix': 1, 'reverb.pre': 0 })
      r.parts[0].noteOn(60, 1, 0)
      run(r, 0.4)
      r.parts[0].noteOff(60, 0)
      const rt = Reverb.decay(size)
      const x = run(r, rt).l
      const w = Math.round(rt * 0.1 * RATE), a = Math.round(rt * 0.15 * RATE), b = Math.round(rt * 0.65 * RATE)
      const drop = db(rms(x, a, a + w)) - db(rms(x, b, b + w))
      expect(drop).toBeGreaterThan(22)
      expect(drop).toBeLessThan(40)
    }
  })
  it('drive adds harmonics with little aliasing', () => {
    const r = rig(undefined, { ...PLAIN, 'oscA.wave': 0, 'drive.on': 1, 'drive.amount': 0.9, 'drive.tone': 1 })
    r.parts[0].noteOn(93, 1, 0)
    const x = run(r, 0.6).l, f = 1760, a = mag(x, f, 9600)
    expect(db(mag(x, 3 * f, 9600) / a)).toBeGreaterThan(-22)
    expect(db(mag(x, 48000 - 15 * 3 * 440 - 440, 9600) / a)).toBeLessThan(-45)
  })
  it('drive folds far less back in a new project, and sounds as it did in one from before 2.4', () => {
    // C6 at a middle setting. Harmonics from the 23rd on fold back between the real ones.
    const f = 440 * 2 ** ((84 - 69) / 12), folded = (fine: boolean) => {
      const r = rig((p) => { p.fine = fine }, { ...PLAIN, 'drive.on': 1, 'drive.amount': 0.6, 'drive.tone': 1, 'drive.mix': 1 })
      r.parts[0].noteOn(84, 1, 0)
      const x = run(r, 0.6).l, a = mag(x, f, 9600)
      let worst = 0
      for (let h = 24; h < 60; h++) { const at = Math.abs(((h * f + 24000) % 48000) - 24000); if (at < 18000 && Math.abs(at / f - Math.round(at / f)) > 0.05) worst = Math.max(worst, mag(x, at, 9600)) }
      return db(worst / a)
    }
    expect(folded(false)).toBeGreaterThan(-50)
    expect(folded(true)).toBeLessThan(-58)
  })
  it('chorus and phaser move, and stay near unity', () => {
    for (const fx of ['chorus', 'phaser']) {
      const level = [0, 1].map((on) => {
        const r = rig(undefined, { ...PLAIN, [`${fx}.on`]: on, [`${fx}.rate`]: 2 })
        r.parts[0].noteOn(48, 1, 0)
        return rms(run(r, 1).l, 9600)
      })
      expect(Math.abs(db(level[1] / level[0]))).toBeLessThan(4)
      expect(level[1]).not.toBeCloseTo(level[0], 5)
    }
  })
  it('renders bit-identically twice', () => {
    const go = () => {
      const r = rig((p) => { p.parts[0].patterns = [{ length: 16, notes: [note(0, 50, { id: 9 }), note(3, 62, { id: 10, probability: 0.6 })], lanes: [] }] }, { 'mixer.noise': 0.4, 'reverb.on': 1, 'phaser.on': 1, 'lfo2.shape': 4 })
      r.play(0)
      return run(r, 1).l
    }
    expect(go()).toEqual(go())
  })
  it('a sleeping part still lets its last echo through', () => {
    const r = rig((p) => { p.tempo = 60 }, { ...CLICK, 'delay.on': 1, 'delay.sync': 1, 'delay.time': 0.01 * 150 ** (8 / 9), 'delay.mix': 1 })
    r.parts[0].noteOn(60, 1, 0)
    run(r, 1.8)
    expect(peak(run(r, 0.5).l)).toBeGreaterThan(0.01)
  })
})
