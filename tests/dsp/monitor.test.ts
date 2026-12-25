/** The metronome, the preview of a sound and the mute button: heard by the player, absent from recordings and exports. */
import { describe, expect, it } from 'vitest'
import { phraseFor } from '../../src/content/phrases.ts'
import { PRESETS, presetById } from '../../src/content/presets.ts'
import { CLICK, CLICKS, type ClickSettings, PREVIEW, type PreviewJob } from '../../src/dsp/monitor.ts'
import type { Rack } from '../../src/dsp/rack.ts'
import { builtinSample } from '../../src/dsp/samples.ts'
import { METERS, type MeterId } from '../../src/dsp/score.ts'
import { RATE, peak, rig, run, speakers } from './util.ts'

const SILENT = 1e-5, BEAT = 0.5
/** 120 beats a minute, so a beat lasts half a second. */
const clicking = (o: Partial<ClickSettings> = {}, meter: MeterId = '4/4') => {
  const r = rig((p) => { p.tempo = 120; p.meter = meter })
  r.metronome.settings = { ...CLICK, on: true, ...o }
  return r
}
/** Time and height of every click. */
const clicks = (x: Float32Array, gap = 0.03) => {
  const out: { at: number; top: number }[] = []
  let quiet = Infinity
  for (let i = 0; i < x.length; i++) {
    const v = Math.abs(x[i])
    if (v > 2e-3) { if (quiet >= gap * RATE) out.push({ at: i / RATE, top: 0 }); quiet = 0; out.at(-1)!.top = Math.max(out.at(-1)!.top, v) } else quiet++
  }
  return out
}

describe('metronome', () => {
  it('is off at the start', () => {
    const r = rig()
    r.play(0)
    expect(peak(speakers(r, 2))).toBeLessThan(SILENT)
  })
  it('never reaches what is recorded and exported', () => {
    const r = clicking()
    r.play(0, 16)
    let music = 0, heard = 0
    for (let i = 0; i < 4000; i++) { r.render(); music = Math.max(music, peak(r.L), peak(r.R)); heard = Math.max(heard, peak(r.outL)) }
    expect(heard).toBeGreaterThan(0.05)
    expect(music).toBeLessThan(SILENT)
  })
  it.each(Object.keys(METERS) as MeterId[])('marks the first beat of each bar in %s, and nothing else as strongly', (meter) => {
    const r = clicking({ accent: 1 }, meter), { bar, beat } = METERS[meter]
    r.play(0)
    const c = clicks(speakers(r, (bar * 3 * BEAT) / 4 - 0.05))
    expect(c.length).toBe((bar / beat) * 3)
    c.forEach((x, i) => {
      expect(x.at - c[0].at).toBeCloseTo((i * beat * BEAT) / 4, 2)
      if (i % (bar / beat)) expect(x.top).toBeLessThan(c[0].top * 0.8)
      else expect(x.top).toBeGreaterThan(c[0].top * 0.9)
    })
  })
  it.each(CLICKS.map((name, i) => [name, i] as const))('%s is heard, short and without a jump at its end', (_, sound) => {
    const r = clicking({ sound })
    r.play(0)
    const x = speakers(r, 0.45)
    expect(peak(x)).toBeGreaterThan(0.04)
    expect(peak(x)).toBeLessThan(0.6)
    expect(peak(x.subarray(Math.round(0.35 * RATE)))).toBeLessThan(1e-4)
  })
  it('divides the beat', () => {
    for (const divide of [1, 2, 3, 4]) {
      const r = clicking({ divide })
      r.play(0)
      expect(clicks(speakers(r, 2 * BEAT - 0.02)).length, `${divide}`).toBe(2 * divide)
    }
  })
  it('stays with the notes of the song, also after changes of tempo', () => {
    const r = rig((p) => {
      p.tempo = 100
      Object.assign(p.parts[0].params, { 'env2.attack': 0.001, 'filter.cutoff': 18000 })
      p.parts[0].patterns[0].notes = [0, 4, 8, 12].map((start, i) => ({ id: i + 1, start, length: 0.3, pitch: 72, velocity: 1, accent: false, probability: 1 }))
    })
    r.metronome.settings = { ...CLICK, on: true }
    r.play(0)
    let last = r.pos, beats = 0
    const music: number[] = [], ticks: number[] = []
    let quietM = Infinity, quietT = Infinity
    for (let k = 0; k < 9000; k++) {
      if (k % 700 === 350) r.setArrangement({ ...r.score, tempo: 90 + ((k * 7) % 80) })
      r.render()
      if (Math.floor(r.pos / 4) !== Math.floor(last / 4)) beats++
      last = r.pos
      for (let i = 0; i < 32; i++) {
        const m = Math.abs(r.L[i]), t = Math.abs(r.outL[i] - r.L[i])
        if (m > 1e-2) { if (quietM > 4000) music.push(k * 32 + i); quietM = 0 } else quietM++
        if (t > 5e-3) { if (quietT > 4000) ticks.push(k * 32 + i); quietT = 0 } else quietT++
      }
    }
    expect(ticks.length).toBeGreaterThan(beats)
    expect(music.length).toBe(ticks.length)
    ticks.forEach((t, i) => { expect(Math.abs(t - music[i])).toBeLessThan(0.004 * RATE) })
  })
  it.each([['Stop', (r: Rack) => r.stop()], ['Panic', (r: Rack) => r.panic()], ['switching it off', (r: Rack) => { r.metronome.hush(); r.metronome.settings = CLICK }]] as const)('%s during a click ends it within ten milliseconds', (_, end) => {
    const r = clicking({ sound: 4 })
    r.play(0)
    expect(peak(speakers(r, 0.008))).toBeGreaterThan(0.02)
    end(r)
    const x = speakers(r, 2)
    expect(peak(x.subarray(Math.round(0.01 * RATE)))).toBeLessThan(1e-3)
    expect(peak(x.subarray(Math.round(0.03 * RATE)))).toBeLessThan(SILENT)
  })
  it('counts in for a whole bar of the meter, and Stop ends the count', () => {
    const r = clicking({}, '3/4')
    r.metronome.settings = CLICK
    r.play(0, METERS['3/4'].bar)
    const c = clicks(speakers(r, 3 * BEAT + 0.4))
    expect(c.length).toBe(3)
    r.play(0, 12)
    speakers(r, 0.7)
    r.stop()
    speakers(r, 0.05)
    expect(peak(speakers(r, 3))).toBeLessThan(SILENT)
    expect(r.playing).toBe(false)
  })
  it('follows another meter and subdivision chosen while it runs, without a missing or doubled beat', () => {
    const r = clicking({ accent: 1 })
    r.play(0)
    const a = clicks(speakers(r, 2.25))
    r.setArrangement({ ...r.score, meter: '3/4' })
    r.metronome.settings = { ...r.metronome.settings, divide: 2 }
    const b = clicks(speakers(r, 2.5)).map((c) => ({ ...c, at: c.at + 2.25 }))
    const grid = [...a, ...b].map((c) => Math.round(c.at / 0.25))
    expect(grid).toEqual([0, 2, 4, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18])
    // Bars of three now begin on beats 6 and 9 of the song.
    const top = (k: number) => [...a, ...b].find((c) => Math.round(c.at / 0.25) === k)!.top
    expect(top(12)).toBeGreaterThan(top(10) * 1.2)
    expect(top(18)).toBeGreaterThan(top(16) * 1.2)
  })
  it('keeps the beat where a song begins again', () => {
    const r = rig((p) => { p.tempo = 120; p.mode = 'song'; p.loopSong = true; p.scenes = [{ steps: 16, patterns: [0, 0, 0, 0] }] })
    r.metronome.settings = { ...CLICK, on: true }
    r.play(0)
    expect(clicks(speakers(r, 5.75)).map((c) => Math.round(c.at / 0.05) / 10)).toEqual(Array.from({ length: 12 }, (_, i) => i))
  })
  it('takes any hurried change of its settings without a second click on a beat', () => {
    const r = clicking()
    r.play(0)
    const out: number[] = []
    for (let k = 0; k < 6000; k++) {
      if (k % 5 === 0) r.metronome.settings = { ...r.metronome.settings, sound: k % 6, accent: (k % 10) / 10, level: 0.6 }
      r.render()
      out.push(...r.outL)
    }
    expect(clicks(Float32Array.from(out)).length).toBe(8)
  })
})

const job = (id: string, n = 1, o: Partial<PreviewJob> = {}): PreviewJob => {
  const p = presetById.get(id)!
  return { id: n, params: p.params, cables: p.cables, level: 0.7, sample: p.params['mixer.sampler'] > 0 || p.params['mixer.grains'] > 0, ...phraseFor(p), ...o }
}
const start = (r: Rack, j: PreviewJob) => {
  r.preview.start(j)
  if (j.sample) r.preview.setSample(j.id, builtinSample(j.params['sampler.sample']))
}
const LONGEST = PREVIEW.phrase + PREVIEW.ring + PREVIEW.fade + 0.2

describe('preview', () => {
  it('leaves the part being played exactly as it was', () => {
    const a = rig(), b = rig()
    start(b, job('harbour'))
    for (const r of [a, b]) r.liveOn(0, 48, 0.8)
    const x = run(a, 2), y = run(b, 2)
    expect(y.l).toEqual(x.l)
    expect(y.r).toEqual(x.r)
  })
  it('a new one replaces the last, however fast they follow each other', () => {
    const r = rig()
    PRESETS.slice(0, 40).forEach((p, i) => { start(r, job(p.id, i + 1)); for (let k = 0; k < (i * 7) % 90; k++) r.render() })
    expect(r.preview.id).toBe(40)
    expect(r.preview.part.voiceCount).toBeLessThanOrEqual(8)
    speakers(r, LONGEST)
    expect(r.preview.id).toBe(0)
    expect(peak(speakers(r, 5))).toBeLessThan(SILENT)
  })
  it('one message that comes too late, for an older preview, changes nothing', () => {
    const r = rig(), old = job('cloud', 1)
    r.preview.start(old)
    start(r, job('cellar', 2))
    r.preview.setSample(1, builtinSample(1))
    r.preview.start(old)
    expect(r.preview.id).toBe(2)
  })
  it('sounds the same each time', () => {
    const level = (x: Float32Array) => 20 * Math.log10(Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length))
    for (const id of ['shingle', 'attic', 'powerlines']) {
      const r = rig(), all: number[] = []
      for (let i = 1; i <= 4; i++) { start(r, job(id, i)); all.push(level(speakers(r, 0.7))); speakers(r, 0.37 * i); r.preview.drop(); speakers(r, 0.2) }
      expect(Math.max(...all) - Math.min(...all), id).toBeLessThan(1.5)
    }
  })
  it('never plays the sample of an earlier preview', () => {
    const r = rig(), sampler = { ...job('cloud', 1) }
    start(r, sampler)
    speakers(r, 1)
    r.preview.start({ ...sampler, id: 2, sample: false })
    speakers(r, 0.05)
    expect(peak(speakers(r, 1.5))).toBeLessThan(0.002)
  })
  it('a sample that never comes ends the wait instead of playing much later', () => {
    const r = rig()
    r.preview.start(job('cloud'))
    expect(peak(speakers(r, PREVIEW.patience + 0.1))).toBeLessThan(SILENT)
    expect(r.preview.id).toBe(0)
    r.preview.setSample(1, builtinSample(1))
    expect(peak(speakers(r, 2))).toBeLessThan(SILENT)
  })
  it.each([['stopped', (r: Rack) => r.preview.stop()], ['cut by Panic', (r: Rack) => r.panic()]] as const)('%s, it is gone within a tenth of a second and without a click', (_, end) => {
    const r = rig()
    start(r, job('longtide'))
    const x = speakers(r, 3)
    end(r)
    const y = speakers(r, 0.12)
    let usual = 0, step = Math.abs(y[0] - x[x.length - 1])
    for (let i = x.length - RATE; i < x.length; i++) usual = Math.max(usual, Math.abs(x[i] - x[i - 1]))
    for (let i = 1; i < y.length; i++) step = Math.max(step, Math.abs(y[i] - y[i - 1]))
    expect(step).toBeLessThan(usual * 1.5 + 0.002)
    expect(peak(y.subarray(Math.round(0.1 * RATE)))).toBeLessThan(1e-4)
    expect(peak(speakers(r, 6))).toBeLessThan(SILENT)
  })
  it('sounds beside a running song and metronome without stopping either', () => {
    const r = clicking()
    r.play(0)
    start(r, job('kite'))
    speakers(r, 3)
    expect(r.playing).toBe(true)
    speakers(r, LONGEST)
    expect(clicks(speakers(r, 1.9)).length).toBeGreaterThanOrEqual(3)
  })
})

it('mute silences the speakers and leaves the song, the recording and the patch alone', () => {
  const r = rig()
  r.liveOn(0, 48, 0.8)
  run(r, 0.3)
  r.muted = true
  speakers(r, 0.08)
  let heard = 0, music = 0
  for (let i = 0; i < 500; i++) { r.render(); heard = Math.max(heard, peak(r.outL)); music = Math.max(music, peak(r.L)) }
  expect(heard).toBeLessThan(SILENT)
  expect(music).toBeGreaterThan(0.02)
  r.muted = false
  speakers(r, 0.05)
  expect(peak(speakers(r, 0.2))).toBeGreaterThan(0.02)
})
