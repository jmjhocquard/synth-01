import { describe, expect, it } from 'vitest'
import { MOVEMENTS } from '../../src/content/movements.ts'
import { presetById } from '../../src/content/presets.ts'
import type { Pattern } from '../../src/dsp/score.ts'
import { cableId, connect } from '../../src/patch/rules.ts'
import { newProject } from '../../src/project/schema.ts'
import { played } from './figures.ts'
import { RATE, peak, rms } from './util.ts'

describe('movements', () => {
  const chord: Pattern = { length: 32, lanes: [], notes: [48, 60, 63, 67].map((pitch, i) => ({ id: i + 1, start: 0, length: 32, pitch, velocity: 0.8, accent: false, probability: 1 })) }
  /** Loudness, brightness and side against middle, bar by bar in sixteen slices. */
  const slices = ({ l, r }: { l: Float32Array; r: Float32Array }) => Array.from({ length: 16 }, (_, k) => {
    const n = Math.floor(l.length / 16), a = k * n, b = a + n, mid = new Float32Array(n), side = new Float32Array(n), edge = new Float32Array(n)
    for (let i = 0; i < n; i++) { mid[i] = l[a + i] + r[a + i]; side[i] = l[a + i] - r[a + i]; edge[i] = l[a + i] - (l[a + i - 1] ?? 0) }
    return { loud: rms(l, a, b), bright: rms(edge) / (rms(l, a, b) + 1e-9), wide: rms(side) / (rms(mid) + 1e-9) }
  })
  it.each(MOVEMENTS.map((m) => [m.id, m] as const))('%s is heard, and nothing clips', (_, m) => {
    const sound = 'eleventh', base = presetById.get(sound)!, still = played(sound, chord), was = slices(still)
    let plan = m.plan({ params: { ...newProject().parts[0].params, ...base.params }, cables: base.cables, pattern: chord, tempo: 112 })
    const now = played(sound, chord, {}, (p) => {
      const x = p.parts[0]
      plan = m.plan({ params: x.params, cables: x.cables, pattern: chord, tempo: p.tempo })
      Object.assign(x.params, plan.values)
      if (plan.lane) x.patterns = [{ ...chord, lanes: [plan.lane] }]
      if (plan.cable) x.cables = connect(x.cables, { ...plan.cable, id: cableId(), color: 0 })
    }), s = slices(now)
    expect(Math.max(peak(now.l), peak(now.r))).toBeLessThan(0.89)
    let far = 0
    for (let i = 0; i < now.l.length; i++) far += (now.l[i] - still.l[i]) ** 2 + (now.r[i] - still.r[i]) ** 2
    expect(Math.sqrt(far / now.l.length / 2) / rms(still.l), 'differs from the sound without it').toBeGreaterThan(0.1)
    const bright = s.map((x) => x.bright), wide = s.map((x, i) => x.wide - was[i].wide)
    if (m.id === 'open') expect(bright[14]).toBeGreaterThan(bright[1] * 1.5)
    if (m.id === 'close') expect(bright[1]).toBeGreaterThan(bright[14] * 1.5)
    if (m.id === 'swell') expect(bright[8]).toBeGreaterThan(Math.max(bright[1], bright[15]) * 1.3)
    if (m.id === 'width') expect(wide[8]).toBeGreaterThan(wide[1] + 0.05)
    if (m.id === 'drift') expect(Math.max(...wide)).toBeGreaterThan(0.1)
    if (m.id === 'gate') { const step = Math.round((15 / 112) * RATE), at = (k: number) => rms(now.l, Math.round((k + 0.4) * step), Math.round((k + 0.9) * step)); expect(at(4)).toBeLessThan(at(3) * 0.2) }
    if (m.id === 'tremolo') { const half = Math.round((15 / 112) * RATE), v = Array.from({ length: 16 }, (_, k) => rms(now.l, Math.round((k + 4.2) * half), Math.round((k + 4.8) * half))); expect(Math.max(...v) / Math.min(...v)).toBeGreaterThan(1.3) }
  }, 30000)
})
