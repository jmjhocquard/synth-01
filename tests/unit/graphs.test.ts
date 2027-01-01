import { expect, it } from 'vitest'
import { Chorus, Phaser } from '../../src/dsp/fx.ts'
import { BLOCK, arpPlace } from '../../src/dsp/math.ts'
import type { Params } from '../../src/dsp/voice.ts'
import { PARAMS } from '../../src/spec/instrument.ts'
import * as draw from '../../src/ui/graphs.ts'

const defaults = () => Object.fromEntries(PARAMS.map((p) => [p.id, p.def]))
const points = (d: string) => d.slice(1).split('L').map((x) => x.split(' ').map(Number) as [number, number])
const given = (v: Record<string, number>) => { const a = Float64Array.from(PARAMS.map((p) => v[p.id])); return { a, b: a } as unknown as Params }

it('the notches drawn for the phaser are the notches it cuts', () => {
  const v = { ...defaults(), 'phaser.on': 1, 'phaser.depth': 0, 'phaser.feedback': 0.3, 'phaser.mix': 1 }, rate = 48000, n = 16384, fx = new Phaser(rate), out = new Float64Array(n)
  for (let at = 0; at < n; at += BLOCK) {
    const x = new Float32Array(BLOCK), y = [new Float32Array(BLOCK), new Float32Array(BLOCK)]
    if (!at) x[0] = 0.05
    fx.process(given(v), x, x, y[0], y[1]); out.set(y[0], at)
  }
  for (const [x, y] of points(draw.notches(v, 0)).filter((_, i) => i % 10 === 5)) {
    const w = (2 * Math.PI * 20 * 900 ** (x / 100)) / rate
    let re = 0, im = 0
    out.forEach((s, i) => { re += s * Math.cos(w * i); im -= s * Math.sin(w * i) })
    const db = 20 * Math.log10(Math.hypot(re, im) / 0.05)
    if (db > -25) expect(Math.abs((12 - y) / 0.9 - db), `${Math.round(20 * 900 ** (x / 100))} Hz`).toBeLessThan(0.4)
  }
})
it('the copies drawn for the chorus are as late as the ones it makes', () => {
  const v = { ...defaults(), 'chorus.on': 1, 'chorus.depth': 0, 'chorus.mix': 1 }, rate = 48000, fx = new Chorus(rate), heard: number[] = []
  for (let at = 0; at < 2048; at += BLOCK) {
    const x = new Float32Array(BLOCK), y = [new Float32Array(BLOCK), new Float32Array(BLOCK)]
    if (!at) x[0] = 1
    fx.process(given(v), x, x, y[0], y[1])
    for (const s of y) s.forEach((z, i) => { if (at + i > 48 && Math.abs(z) > 0.05) heard.push(((at + i) / rate) * 1000) })
  }
  const late = draw.copies(v).split('M').slice(1).map((d) => 8 + ((38 - Number(d.split('L')[0].split(' ')[1])) / 36) * 24)
  for (const ms of late) expect(Math.min(...heard.map((h) => Math.abs(h - ms)))).toBeLessThan(0.1)
})
it('the arpeggio is drawn in the order it plays', () => {
  const order = (mode: number, n = 7) => Array.from({ length: n }, (_, i) => arpPlace(mode, i, 3, 2, 1))
  expect(order(0)).toEqual([0, 1, 2, 3, 4, 5, 0]); expect(order(1)).toEqual([5, 4, 3, 2, 1, 0, 5]); expect(order(2, 11)).toEqual([0, 1, 2, 3, 4, 5, 4, 3, 2, 1, 0]); expect(order(5, 6)).toEqual([5, 4, 3, 2, 1, 0]); expect(order(6, 3)).toEqual([0, 3, 0])
  const v = { ...defaults(), 'arp.rate': 6, 'arp.octaves': 1 }
  expect(draw.arpeggio(v).match(/M/g)).toHaveLength(4)
  expect(draw.arpeggio({ ...v, 'arp.mode': 6 }).match(/M/g)).toHaveLength(12)
})
it('every picture stays on its glass at both ends of every control', () => {
  for (const end of ['min', 'max'] as const) {
    const v = Object.fromEntries(PARAMS.map((p) => [p.id, p[end]]))
    for (const [name, d] of Object.entries({ blend: draw.blend(v), touch: draw.touch(v), voices: draw.voices(v), arp: draw.arpeggio(v), notches: draw.notches(v, 0), copies: draw.copies(v), noise: draw.noise(v['noise.color']), scaled: draw.scaled(v['util.a']), rest: draw.rest(v) })) {
      expect(d, name).not.toMatch(/NaN|Infinity/)
      for (const [, x, y] of d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)) { expect(Number(x)).toBeGreaterThanOrEqual(0); expect(Number(x)).toBeLessThanOrEqual(100); expect(Number(y), name).toBeGreaterThanOrEqual(0); expect(Number(y), name).toBeLessThanOrEqual(40) }
    }
  }
})
