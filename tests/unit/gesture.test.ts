import { describe, expect, it } from 'vitest'
import { PARAMS } from '../../src/spec/instrument.ts'
import { formatValue, fromNorm, isStepped, nudge } from '../../src/spec/values.ts'
import { Turn, turned } from '../../src/ui/gesture.ts'
import { setMacro, state, undo } from '../../src/state/store.ts'
import { span } from '../../src/ui/Keys.tsx'
import { OCTAVES } from '../../src/input/keyboard.ts'

/** Moves a hand along these points and says where the control ends, or null while it was only a press. */
const go = (t: Turn, points: [number, number][], fine = false) => points.reduce<number | null>((last, [x, y]) => t.to(x, y, fine) ?? last, null)
const line = (dx: number, dy: number, n = 20): [number, number][] => Array.from({ length: n }, (_, i) => [100 + (dx * (i + 1)) / n, 100 + (dy * (i + 1)) / n])

describe('a hand turning a control', () => {
  it('a finger that trembles where it landed changes nothing', () => {
    const t = new Turn(1, 100, 100, 0.55, 'touch')
    expect(go(t, [[102, 99], [98, 103], [101, 104], [100, 100]])).toBeNull()
    expect(t.moved).toBe(false)
  })
  it('the movement that decides it is a drag is not added to the value', () => {
    const t = new Turn(1, 100, 100, 0.55, 'touch')
    expect(t.to(100, 80)).toBeNull()
    expect(t.to(100, 79)).toBeCloseTo(0.55 + 1 / 230)
  })
  it('up and right turn it up, down and left turn it down, by the same amount', () => {
    for (const [dx, dy, sign] of [[0, -100, 1], [100, 0, 1], [0, 100, -1], [-100, 0, -1]]) {
      const n = go(new Turn(1, 100, 100, 0.5, 'touch'), line(dx, dy))!
      expect(Math.sign(n - 0.5), `${dx},${dy}`).toBe(sign)
      expect(Math.abs(n - 0.5)).toBeGreaterThan(0.3)
    }
  })
  it('a slanted movement follows the direction it mostly goes in, and never works against itself', () => {
    // Up and to the left, or down and to the right: added together these would cancel out.
    expect(go(new Turn(1, 100, 100, 0.5, 'touch'), line(-70, -90))).toBeGreaterThan(0.75)
    expect(go(new Turn(1, 100, 100, 0.5, 'touch'), line(70, 90))).toBeLessThan(0.25)
  })
  it('a hand that changes direction is followed, without a jump', () => {
    const t = new Turn(1, 100, 100, 0.3, 'touch')
    let last = go(t, line(0, -60))!, step = 0
    const up = last
    for (let i = 1; i <= 30; i++) { const n = t.to(100 + i * 4, 40)!; step = Math.max(step, Math.abs(n - last)); last = n }
    expect(last).toBeGreaterThan(up + 0.25)
    expect(step).toBeLessThan(0.03)
  })
  it('fine is six times slower, and stays between the ends', () => {
    const rough = go(new Turn(1, 100, 100, 0.5), line(0, -60))! - 0.5, fine = go(new Turn(1, 100, 100, 0.5), line(0, -60), true)! - 0.5
    expect(rough / fine).toBeCloseTo(6)
    expect(go(new Turn(1, 100, 100, 0.5), line(0, -900))).toBe(1)
    expect(go(new Turn(1, 100, 100, 0.5), line(0, 900))).toBe(0)
  })
  it('coming back from beyond an end answers at once', () => {
    const t = new Turn(1, 100, 100, 0.9, 'touch')
    go(t, line(0, -300))
    expect(t.to(100, -190)).toBeLessThan(1)
  })
  it('in a circle, the control turns by the angle the hand goes round, wherever it took hold', () => {
    const round = (from: number, by: number, r = 40): [number, number][] => Array.from({ length: 40 }, (_, i) => { const a = ((from + (by * i) / 39) * Math.PI) / 180; return [100 + r * Math.cos(a), 100 + r * Math.sin(a)] })
    const turn = (from: number, by: number, n: number, fine = false) => { const p = round(from, by); return go(new Turn(1, ...p[0], n, 'mouse', 0, { x: 100, y: 100 }), p, fine)! }
    // Also across the line where the angle starts again.
    for (const from of [0, 90, 150, 270]) {
      expect(turn(from, 90, 0.2), `from ${from}`).toBeCloseTo(0.2 + (90 / 300) * (38 / 39), 1)
      expect(turn(from, -90, 0.8), `from ${from}`).toBeCloseTo(0.8 - (90 / 300) * (38 / 39), 1)
    }
    expect(turn(0, 90, 0.5, true) - 0.5).toBeLessThan(0.06)
    expect(turn(0, 350, 0.5)).toBe(1)
  })
  it('in a circle, a hand crossing the middle never makes it leap', () => {
    const t = new Turn(1, 60, 100, 0.5, 'mouse', 0, { x: 100, y: 100 })
    let last = 0.5
    for (let x = 61; x <= 140; x++) { const n = t.to(x, 101) ?? last; expect(Math.abs(n - last)).toBeLessThan(0.12); last = n }
  })
  it('a switch of few positions needs a shorter way', () => {
    expect(go(new Turn(1, 100, 100, 0, 'touch', 4), line(0, -80))!).toBeGreaterThan(go(new Turn(1, 100, 100, 0, 'touch'), line(0, -80))! * 1.5)
  })
})

describe('the buttons with a plus and a minus', () => {
  it.each(PARAMS.map((p) => [p.id, p] as const))('%s: every press can be read and stays in range', (_, p) => {
    for (const n of [0, 0.02, 0.2, 0.5, 0.77, 1]) for (const by of [1, -1] as const) {
      const v = isStepped(p) ? Math.round(fromNorm(p, n)) : fromNorm(p, n), to = nudge(p, v, by)
      expect(to).toBeGreaterThanOrEqual(p.min)
      expect(to).toBeLessThanOrEqual(p.max)
      const end = by > 0 ? p.max : p.min
      if (Math.abs(v - end) < 1e-9) { expect(to).toBeCloseTo(end); continue }
      expect(Math.sign(to - v), `${v} by ${by}`).toBe(by)
      if (to !== end) expect(formatValue(p, to), `${v} by ${by}`).not.toBe(formatValue(p, v))
    }
  })
})

describe('the keys on the screen', () => {
  const sizes = [320, 390, 750, 768, 1024, 1440, 2560]
  it('are wide enough for a finger, and never fewer than an octave', () => {
    for (const w of sizes) {
      const { from, count } = span(w, 0, true), whites = Array.from({ length: count }, (_, i) => (from + i) % 12).filter((n) => [0, 2, 4, 5, 7, 9, 11].includes(n)).length
      expect(whites).toBeGreaterThanOrEqual(7)
      expect(w / whites, `${w}`).toBeGreaterThanOrEqual(40)
    }
  })
  it('reach the whole range with the octave buttons', () => {
    for (const w of sizes) {
      const seen = new Set<number>()
      for (let o = OCTAVES.min; o <= OCTAVES.max; o++) { const { from, count } = span(w, o, true); expect(from % 12).toBe(0); expect(from + count).toBeLessThanOrEqual(128); for (let i = 0; i < count; i++) seen.add(from + i) }
      for (let n = 0; n <= 127; n++) expect(seen.has(n), `${n} at ${w}`).toBe(true)
    }
  })
})

it('setting a macro to where it stands adds nothing to undo', () => {
  setMacro(0, 0.8)
  const steps = state().past.length, was = state().project
  setMacro(0, 0.8)
  expect(state().past.length).toBe(steps)
  expect(state().project).toBe(was)
  undo()
})

describe('a wheel turning a control', () => {
  const by = (deltaX: number, deltaY: number, shiftKey = false, deltaMode = 0) => turned({ deltaX, deltaY, shiftKey, deltaMode } as WheelEvent)
  it('goes the same way with and without Shift, which makes browsers send it sideways', () => {
    expect([by(0, -100), by(-100, 0, true), by(0, -100, true)]).toEqual([100, 100, 100])
    expect([by(0, 100), by(100, 0, true)]).toEqual([-100, -100])
  })
  it('to the right on a trackpad is up, and lines count as pixels', () => {
    expect(by(40, 3)).toBe(40)
    expect(by(0, -3, false, 1)).toBe(90)
  })
})
