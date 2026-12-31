import { describe, expect, it } from 'vitest'
import { ClockIn, ClockOut, steer } from '../../src/input/midi/clock.ts'

let seed = 3
const noise = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed / 0x7fffffff) * 2 - 1 }
/** Sends pulses at a tempo, each up to `jitter` ms early or late. Returns the time of the next one. */
const run = (c: ClockIn, bpm: number, pulses: number, from: number, jitter = 0) => { const gap = 2500 / bpm; for (let i = 0; i < pulses; i++) c.pulse(from + i * gap + noise() * jitter); return from + pulses * gap }

describe('a clock that comes in', () => {
  it.each([40, 97.3, 120, 174, 240])('reads %d beats a minute through 2 ms of jitter', (bpm) => {
    const c = new ClockIn()
    run(c, bpm, 96, 1000, 2)
    expect(Math.abs(c.tempo - bpm) / bpm).toBeLessThan(0.002)
    expect(c.state).toBe('locked')
  })
  it('needs a quarter of a beat before it says anything, and says when it is lost', () => {
    const c = new ClockIn()
    expect(c.state).toBe('none')
    let t = run(c, 120, 4, 0)
    expect([c.tempo, c.state]).toEqual([0, 'waiting'])
    t = run(c, 120, 20, t)
    expect(c.check(t + 100)).toBe('locked')
    expect(c.check(t + 600)).toBe('lost')
    expect(c.tempo).toBeCloseTo(120, 3)
    run(c, 90, 24, t + 5000)
    expect(c.state).toBe('locked')
    expect(c.tempo).toBeCloseTo(90, 3)
  })
  it('follows a change of tempo within half a beat', () => {
    const c = new ClockIn(), t = run(c, 120, 96, 0, 1)
    run(c, 150, 12, t, 1)
    expect(Math.abs(c.tempo - 150)).toBeLessThan(5)
  })
  it('counts from the first pulse after start, goes on after continue, and jumps to a place', () => {
    const c = new ClockIn()
    let t = run(c, 120, 30, 0)
    c.start()
    expect(c.running).toBe(true)
    const first = t
    t = run(c, 120, 25, t)
    expect(c.position(first + 500)).toBeCloseTo(4, 2)
    c.stop()
    expect(c.running).toBe(false)
    t = run(c, 120, 10, t)
    expect(c.position(t)).toBeCloseTo(4 + 1 / 6, 2)
    c.place(32); c.go()
    const again = t
    t = run(c, 120, 13, t)
    expect(c.position(again + 250)).toBeCloseTo(34, 2)
  })
  it('is where the other machine is when a silent cable speaks again', () => {
    const c = new ClockIn()
    c.start()
    let t = run(c, 120, 48, 0)
    t = run(c, 120, 12, t + 2000)
    expect(c.position(t)).toBeCloseTo(t / 125, 1)
  })
  it('keeps the tempo of a machine that has gone, and says that it has', () => {
    const c = new ClockIn()
    run(c, 140, 48, 0); c.lose()
    expect([c.state, Math.round(c.tempo), c.running]).toEqual(['lost', 140, false])
  })
  it('refuses tempos nobody plays, and times that stand still or run back', () => {
    const c = new ClockIn()
    for (let i = 0; i < 50; i++) c.pulse(i * 0.1)
    expect([c.tempo, c.state]).toEqual([0, 'waiting'])
    for (let i = 0; i < 50; i++) c.pulse(7)
    for (let i = 0; i < 50; i++) c.pulse(100 - i)
    expect(Number.isFinite(c.tempo) && Number.isFinite(c.position(5))).toBe(true)
  })
  it('steers a song that starts late to the beat, without ever going far from the tempo', () => {
    // 60 ms late, in a song at 120: sixteenths are 125 ms.
    let have = -0.48, most = 0
    for (let i = 0; i < 400; i++) { const s = steer(i * 0.02 * 8, have, 120); most = Math.max(most, Math.abs(s / 120 - 1)); have += (s / 15) * 0.02 }
    expect(Math.abs(have - 400 * 0.02 * 8)).toBeLessThan(0.01)
    expect(most).toBeLessThan(0.14)
    expect(steer(9, 0, 100)).toBeCloseTo(120, 6)
    expect(steer(0, 0.1, 100)).toBeCloseTo(97, 6)
  })
})
describe('a clock that goes out', () => {
  const play = (bpm: number, seconds: number, tick: number, from = 0, wrap = Infinity) => {
    const sent: { b: number[]; at: number }[] = [], o = new ClockOut((b, at) => sent.push({ b, at })), speed = bpm / 15000
    for (let t = 0; t < seconds * 1000; t += tick) o.tick(t, (from + t * speed) % wrap, speed, true)
    return { sent, o, speed }
  }
  it('sends start, then 24 even pulses for each beat, however unevenly it is called', () => {
    const { sent, o } = play(120, 4, 37)
    expect(sent[0].b).toEqual([0xfa])
    const p = sent.filter((x) => x.b[0] === 0xf8).map((x) => x.at)
    expect(p.filter((t) => t < 3999).length).toBe(192)
    expect(p[0]).toBeCloseTo(0, 6)
    p.forEach((t, i) => { if (i) expect(t - p[i - 1]).toBeCloseTo(500 / 24, 5) })
    o.tick(4000, 32, 0.008, false)
    expect(sent.at(-1)!.b).toEqual([0xfc])
    const n = sent.length
    o.tick(4020, 32, 0.008, false)
    expect(sent.length).toBe(n)
  })
  it('starts in the middle with a place and continue, on a sixteenth', () => {
    const { sent } = play(120, 1, 25, 17.5)
    expect(sent.slice(0, 2).map((x) => x.b)).toEqual([[0xf2, 18, 0], [0xfb]])
    expect(sent[2].at).toBeCloseTo(62.5, 6)
  })
  it('gives a plain Start and the pulses that were missed when the page hears of the song within its first sixteenth', () => {
    for (const from of [0.02, 0.4, 0.5, 0.99]) {
      const { sent } = play(120, 1, 25, from), p = sent.filter((x) => x.b[0] === 0xf8)
      expect(sent[0]).toEqual({ b: [0xfa], at: 0 })
      expect(sent.some((x) => x.b[0] === 0xf2)).toBe(false)
      // Whoever counts pulses is where the song is: pulse 24 on the second beat.
      expect(p[24].at, `from ${from}`).toBeCloseTo((4 - from) * 125, 5)
      p.forEach((x, i) => { if (i) expect(x.at).toBeGreaterThanOrEqual(p[i - 1].at) })
    }
  })
  it('never sends Stop before the Start or the pulses that are on their way, and a new start waits for it', () => {
    const { sent, o, speed } = play(120, 0.01, 25, 17.5)
    o.tick(12, 17.6, speed, false)
    const stop = sent.at(-1)!
    expect(stop.b).toEqual([0xfc])
    expect(Math.max(...sent.map((x) => x.at))).toBe(stop.at)
    o.tick(20, 0, speed, true)
    const again = sent.slice(sent.indexOf(stop) + 1), go = again.find((x) => x.b[0] === 0xfb)!
    expect(go.at).toBeGreaterThanOrEqual(stop.at)
    expect(again.filter((x) => x.b[0] === 0xf8).every((x) => x.at >= stop.at)).toBe(true)
  })
  it('goes on evenly when the song goes round', () => {
    const p = play(133, 6, 30, 0, 16).sent.filter((x) => x.b[0] === 0xf8).map((x) => x.at)
    p.forEach((t, i) => { if (i) expect(t - p[i - 1]).toBeCloseTo(2500 / 133, 4) })
  })
  it('after a sleep it goes on from now and does not send what was missed', () => {
    const { sent, o, speed } = play(120, 1, 25), n = sent.length
    o.tick(9000, 9000 * speed, speed, true)
    const late = sent.slice(n)
    expect(late.length).toBeLessThan(12)
    expect(late.every((x) => x.at >= 9000)).toBe(true)
  })
})
