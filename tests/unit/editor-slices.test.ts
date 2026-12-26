import { describe, expect, it } from 'vitest'
import { nearZero, nextZero, peaksOf, reach } from '../../src/sampling/peaks.ts'
import { addCut, beginnings, cutAt, dropCut, equalParts, firstKey, guessSteps, moveCut, onKeys, phraseOf, tempoParts } from '../../src/sampling/slices.ts'
import { WAYS, type WayId, goWay, swap, wayOf, whyNot, withMore } from '../../src/sampling/ways.ts'
import { LEAST, MAX_ZONES, type Sampling, type Zone, cleanSampling, wholeZone } from '../../src/sampling/zone.ts'
import { clampLook, clock, around, frameAt, pinch, reveal, xOf, zoomAt } from '../../src/ui/editor/view.ts'

const R = 48000, key = (n: number) => n.toString(16).padStart(64, '0')
let seed = 1
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
/** Drums at these times: kicks and snares in turn, some softer. */
const drums = (at: readonly number[], seconds: number, loud: (i: number) => number = () => 1) => Float32Array.from({ length: seconds * R }, (_, i) => at.reduce((v, t, k) => {
  const u = i / R - t
  return u < 0 || u > 0.5 ? v : v + loud(k) * (k % 2 ? noise() * Math.exp(-u * 40) * 0.5 : Math.sin(2 * Math.PI * (50 + 90 * Math.exp(-u * 40)) * u) * Math.exp(-u * 14) * 0.8 + noise() * Math.exp(-u * 900) * 0.3)
}, 0))
const loop = (n = 4000, more: Partial<Zone> = {}): Zone => wholeZone({ key: key(1), name: 'Loop', frames: n }, more)

describe('the picture of a recording', () => {
  const d = Float32Array.from({ length: 300001 }, noise), p = peaksOf(d)
  it('gives the same lowest and highest values as reading every sample, for any stretch', () => {
    for (let k = 0; k < 400; k++) {
      const a = Math.floor(Math.random() * d.length), b = Math.min(d.length, a + 1 + Math.floor(Math.random() ** 3 * d.length)), s = d.subarray(a, b)
      expect(reach(d, p, a, b)).toEqual([s.reduce((m, v) => Math.min(m, v)), s.reduce((m, v) => Math.max(m, v))])
    }
    expect(reach(new Float32Array(0), peaksOf(new Float32Array(0)), 0, 10)).toEqual([0, 0])
  })
  it('keeps what is under the pointer there while it is zoomed, and never leaves the recording', () => {
    let l = around(0, 480000, 800, 480000)
    expect([xOf(l, 0), xOf(l, 480000)]).toEqual([0, 800])
    const under = frameAt(l, 300, 480000)
    for (let i = 0; i < 12; i++) l = zoomAt(l, 1.7, 300, 800, 480000)
    expect(Math.abs(xOf(l, under) - 300)).toBeLessThan(0.6)
    for (let i = 0; i < 40; i++) l = zoomAt(l, 2, 300, 800, 480000)
    // A single frame is 24 pixels wide then, and no wider.
    expect(1 / l.per).toBeCloseTo(24)
    for (let i = 0; i < 60; i++) l = zoomAt(l, 0.5, 700, 800, 480000)
    expect(l).toEqual({ from: 0, per: 600 })
    expect(clampLook({ from: 470000, per: 100 }, 800, 480000).from).toBe(400000)
  })
  it('follows two fingers: what each held stays under it', () => {
    const l = { from: 100000, per: 100 }, to = pinch(l, { mid: 300, apart: 100 }, { mid: 340, apart: 200 }, 800, 480000)
    expect(to.per).toBe(50)
    for (const [was, now] of [[250, 240], [350, 440]]) expect(l.from + was * l.per).toBeCloseTo(to.from + now * to.per)
    expect(xOf(reveal(l, 400000, 800, 480000), 400000)).toBeCloseTo(720)
    expect(reveal(l, 120000, 800, 480000)).toBe(l)
    expect([clock(1.25), clock(61.5, 1), clock(125, 0)]).toEqual(['1.250 s', '1:01.5', '2:05'])
  })
  it('finds the zero crossing beside a place, and the next one along', () => {
    const s = Float32Array.from({ length: 4800 }, (_, i) => Math.sin((2 * Math.PI * (i + 0.5)) / 100))
    expect(nearZero(s, 260, 100)).toBe(250)
    expect(nearZero(s, 225, 10)).toBe(225)
    expect(nextZero(s, 250, 1, 1, 480)).toBe(300)
    expect(nextZero(s, 250, -1, 1, 480)).toBe(200)
    expect(nextZero(s, 10, -1, 1, 480)).toBe(0)
  })
})

describe('beginnings of sounds', () => {
  const at = [0, 0.25, 0.5, 0.625, 0.75, 1, 1.25, 1.5], d = drums(at, 2)
  it('are found to a millisecond, one for each drum', () => {
    const found = beginnings(d, R, 0, d.length, 0.5)
    expect(found).toHaveLength(8)
    for (const [i, f] of found.entries()) expect(Math.abs(f / R - at[i]), `drum ${i}`).toBeLessThan(0.001)
  })
  it('come with sensitivity: soft ones only when it is high, and never fewer when it grows', () => {
    const soft = drums(at, 2, (i) => (i === 3 || i === 5 ? 0.03 : 1)), counts = [0, 0.25, 0.5, 0.75, 1].map((s) => beginnings(soft, R, 0, soft.length, s).length)
    expect([...counts].sort((a, b) => a - b)).toEqual(counts)
    expect(counts[0]).toBeLessThan(counts[4])
    expect(counts[4]).toBeGreaterThanOrEqual(8)
  })
  it('are not made up: silence, a steady tone and steady noise have one', () => {
    for (const f of [() => 0, (i: number) => 0.5 * Math.sin(i * 0.02), () => noise() * 0.3]) expect(beginnings(Float32Array.from({ length: R }, (_, i) => f(i)), R, 0, R, 0.5)).toEqual([0])
  })
  it('stay inside the stretch, begin with it, and are never more than fit', () => {
    const found = beginnings(d, R, 20000, 60000, 0.5)
    expect(found[0]).toBe(20000)
    expect(found.every((f) => f >= 20000 && f < 60000)).toBe(true)
    expect(beginnings(d, R, 0, d.length, 0.5, 4)).toHaveLength(4)
  })
})

describe('slices', () => {
  it('are equal parts without a gap, also when the numbers do not divide, and at most 128', () => {
    expect(equalParts(100, 1101, 4)).toEqual([100, 350, 601, 851])
    expect(equalParts(0, 1e6, 500)).toHaveLength(MAX_ZONES)
    expect(equalParts(0, 40, 16)).toHaveLength(2)
  })
  it('follow the tempo, and a crumb at the end is no slice', () => {
    // Four sixteenths at 120 are half a second.
    expect(tempoParts(0, 2 * R, R, 120, 4)).toEqual({ at: [0, 24000, 48000, 72000], more: false })
    expect(tempoParts(0, 2 * R + 2000, R, 120, 4).at).toHaveLength(4)
    expect(tempoParts(0, 600 * R, R, 120, 1)).toMatchObject({ more: true })
  })
  it('get keys from C2 upward, or from lower down when there are too many', () => {
    const few = cutAt(equalParts(0, 4000, 4), 4000, loop()), all = cutAt(equalParts(0, 1e6, 128), 1e6, loop(1e6))
    expect(few.map((z) => [z.from, z.to, z.lo, z.hi, z.root, z.name, z.whole])).toEqual([[0, 1000, 36, 36, 36, 'Slice 1', true], [1000, 2000, 37, 37, 37, 'Slice 2', true], [2000, 3000, 38, 38, 38, 'Slice 3', true], [3000, 4000, 39, 39, 39, 'Slice 4', true]])
    expect([firstKey(92), firstKey(93), firstKey(128), all[0].lo, all[127].hi]).toEqual([36, 35, 0, 0, 127])
    expect(new Set(all.map((z) => z.id)).size).toBe(128)
    expect(cleanSampling({ pick: 'turn', zones: all })).toBeTruthy()
  })
  it('keep what was set on them when others are cut anew', () => {
    const a = cutAt([0, 1000, 2000], 4000, loop()).map((z, i) => (i === 1 ? { ...z, gain: -6, name: 'Snare' } : z)), b = cutAt([0, 500, 1000, 3000], 4000, loop(), a)
    expect(b.map((z) => [z.from, z.gain, z.name, z.lo])).toEqual([[0, 0, 'Slice 1', 36], [500, 0, 'Slice 2', 37], [1000, -6, 'Snare', 38], [3000, 0, 'Slice 4', 39]])
    expect(new Set(b.map((z) => z.id)).size).toBe(4)
  })
  it('are added, moved and deleted by their beginnings, without gaps', () => {
    let z = cutAt([0, 1000, 2000], 4000, loop())
    z = addCut(z, key(1), 1500)!
    expect(z.map((x) => [x.from, x.to, x.lo])).toEqual([[0, 1000, 36], [1000, 1500, 37], [1500, 2000, 38], [2000, 4000, 39]])
    z = moveCut(z, z[2].id, 1700)
    expect(z.map((x) => [x.from, x.to])).toEqual([[0, 1000], [1000, 1700], [1700, 2000], [2000, 4000]])
    // Pushed over its neighbours it stops at them.
    expect(moveCut(z, z[2].id, 9999)[2]).toMatchObject({ from: 2000 - LEAST, to: 2000 })
    expect(moveCut(z, z[2].id, -50)[1]).toMatchObject({ from: 1000, to: 1000 + LEAST })
    z = dropCut(z, z[2].id)
    expect(z.map((x) => [x.from, x.to, x.lo])).toEqual([[0, 1000, 36], [1000, 2000, 37], [2000, 4000, 38]])
    expect(dropCut(z, z[0].id).map((x) => x.from)).toEqual([1000, 2000])
    expect(dropCut([z[0]], z[0].id)).toHaveLength(1)
    expect([addCut(z, key(1), 5), addCut(z, key(2), 500), addCut(z, key(1), 9000)]).toEqual([null, null, null])
  })
  it('leave keys of the player\'s own alone', () => {
    const z = cutAt([0, 1000], 4000, loop()).map((x, i) => ({ ...x, lo: 60 + i * 5, hi: 60 + i * 5 }))
    expect(addCut(z, key(1), 500)!.map((x) => x.lo)).toEqual([60, 60, 65])
  })
  it('written as a phrase stand where they stood in the loop, whatever its tempo was', () => {
    const z = cutAt([0, 1000, 2500], 4000, loop()), p = phraseOf(z, 16)
    expect(p.map((n) => [n.start, n.length, n.pitch])).toEqual([[0, 4, 36], [4, 6, 37], [10, 6, 38]])
    expect(p.every((n) => n.start < 16 && n.length >= 0.05)).toBe(true)
  })
  it('guess the length of a loop from the tempo of the project', () => {
    // Two bars recorded at 90, in a song at 100; one bar at 120; three quarters of a second at 80.
    expect([guessSteps(16 / 3, 100), guessSteps(2, 120), guessSteps(0.75, 80), guessSteps(8, 125)]).toEqual([32, 16, 4, 64])
    // Two bars at 120 in a song at 92, not one and a half at 90. Where one and a half fit exactly, they are meant.
    expect([guessSteps(4, 92), guessSteps(4, 90), guessSteps(1, 92)]).toEqual([32, 24, 8])
  })
})

describe('ways to play', () => {
  const slices = (z: Zone) => cutAt(equalParts(z.from, z.to, 4), z.to, z), three = (): Sampling => ({ pick: 'turn', zones: onKeys([1, 2, 3].map((n) => wholeZone({ key: key(n), name: `S${n}`, frames: 5000 }, { id: n, whole: true }))) })
  it('are what they are called after they were chosen, from one recording and from several', () => {
    const one: Sampling = { pick: 'turn', zones: [loop(9000)] }
    for (const from of [one, three(), goWay(one, 'slices', 0, slices), goWay(three(), 'chance', 1, slices)]) for (const { id } of WAYS) {
      const start = id === 'side' ? { ...from, zones: from.zones.map((z, i) => ({ ...z, root: 40 + i * 9 })) } : from
      if (whyNot(start, id)) continue
      const to = goWay(start, id, start.zones[0].id, slices)
      expect(wayOf(to), `${wayOf(from)} to ${id}`).toBe(id)
      expect(cleanSampling(to)).toEqual(to)
    }
  })
  it('say why they cannot be chosen', () => {
    const one: Sampling = { pick: 'turn', zones: [loop()] }
    expect([whyNot(one, 'kit'), whyNot(one, 'side')].every(Boolean)).toBe(true)
    expect(whyNot({ ...three(), zones: three().zones.map((z) => ({ ...z, root: 60 })) }, 'side')).toMatch(/root/)
    for (const id of ['keys', 'shot', 'loop', 'slices', 'turn', 'chance'] satisfies WayId[]) expect(whyNot(one, id)).toBe('')
  })
  it('a kit and slices play to their ends, so a loop does not come along', () => {
    const looped = { ...three(), zones: three().zones.map((z) => ({ ...z, loop: { from: z.from, to: z.to, fade: 0.02, way: 'round' as const } })) }
    for (const way of ['kit', 'slices'] as const) for (const z of goWay(looped, way, looped.zones[0].id, slices).zones) expect([z.whole, z.loop]).toEqual([true, undefined])
  })
  it('put slices back together when one sound is wanted again', () => {
    const cut = goWay({ pick: 'turn', zones: [loop(8000)] }, 'slices', 0, slices)
    expect(goWay(cut, 'keys', cut.zones[2].id, slices).zones).toEqual([expect.objectContaining({ from: 0, to: 8000, lo: 0, hi: 127, root: 60, whole: false })])
  })
  it('side by side leave no key without a sound and give none to two', () => {
    const { zones } = goWay({ ...three(), zones: three().zones.map((z, i) => ({ ...z, root: [72, 36, 55][i] })) }, 'side', 1, slices)
    for (let n = 0; n < 128; n++) expect(zones.filter((z) => n >= z.lo && n <= z.hi), `key ${n}`).toHaveLength(1)
    expect(zones.every((z) => z.root >= z.lo && z.root <= z.hi)).toBe(true)
  })
  it('take one more recording the way the others are played', () => {
    const more = { key: key(9), name: 'More', frames: 700 }, one: Sampling = { pick: 'turn', zones: [loop(900)] }
    expect(withMore(one, more)!.to.zones.map((z) => [z.name, z.lo, z.hi, z.whole])).toEqual([['Loop', 36, 36, true], ['More', 37, 37, true]])
    for (const id of ['kit', 'turn', 'chance', 'side'] as const) { const s = { ...three(), zones: three().zones.map((z, i) => ({ ...z, root: 40 + i * 9 })) }, r = withMore(goWay(s, id, 1, slices), more)!; expect([wayOf(r.to), r.to.zones.length, r.to.zones.at(-1)!.id]).toEqual([id, 4, r.id]) }
    const own: Sampling = { pick: 'turn', zones: [loop(900, { lo: 30, hi: 40 })] }
    expect(withMore(own, more)!.to.zones.map((z) => [z.lo, z.hi])).toEqual([[30, 40], [41, 41]])
    expect(withMore({ pick: 'turn', zones: cutAt(equalParts(0, 1e6, 128), 1e6, loop(1e6)) }, more)).toBeNull()
    expect(swap(loop(900, { lo: 30, gain: -3, loop: { from: 1, to: 90, fade: 0, way: 'round' } }), more)).toEqual({ ...loop(700, { lo: 30, gain: -3 }), key: key(9), name: 'More' })
  })
  it('of the player\'s own have no name', () => {
    const s = three()
    expect(wayOf({ ...s, zones: s.zones.map((z, i) => ({ ...z, lo: i * 10, hi: i * 10 + 3 })) })).toBeNull()
    expect(wayOf({ pick: 'turn', zones: [loop(4000, { lo: 40 })] })).toBeNull()
  })
})
