/**
 * Playing zones of recordings: what `src/sampling/zone.ts` describes, as the audio thread sees it. The sampler and the grains in here take the
 * place of those in voice.ts when an instrument has zones; without them nothing of this runs, and an instrument sounds as it did before 2.3.
 */
import { struck } from '../sampling/force.ts'
import type { Choice, Zone } from '../sampling/zone.ts'
import { mustParam } from '../spec/instrument.ts'
import { PAIRS, TAPS as HALVING } from './copies.ts'
import { BLOCK, MAX_VOICES, Rng, exp2, sin1 } from './math.ts'
import type { Buf, Params } from './voice.ts'

/** One recording in one channel. */
export interface Sound {
  /** Its number on the page. Zones name it by that. */
  id: number
  rate: number
  /** The recording, then copies at half the rate, a quarter and so on. See copies.ts. */
  levels: Float32Array[]
}
/** A zone without the texts: its recording is a number. */
export interface Played extends Omit<Zone, 'key' | 'name'> { sound: number }
export interface Zones { pick: Choice; zones: Played[] }
/** Zones together with their recordings, as an export job carries them. */
export interface ZoneSet extends Zones { sounds: Sound[] }

const SCALE = Float64Array.from({ length: 16 }, (_, k) => 2 ** -k)
/** As many frames of a copy hold something of what lies beyond the edge of a zone, on either side. */
const SKIN = PAIRS * 2
/**
 * The copies near the edges of a zone, made again as if there were nothing outside it. Each frame of a copy is a mean over its neighbourhood, so
 * without this a high note would sound of what lies next to its zone. The room comes with the message, and is filled when a note first needs it.
 */
class Skin {
  /** For each copy the first frames of the zone, then the last. */
  readonly strips: Float32Array
  /** First frame of the zone in each copy, and the one after its last. */
  readonly lo: Int32Array
  readonly hi: Int32Array
  private done = 0
  private snd: Sound
  private from: number
  private to: number
  constructor(snd: Sound, from: number, to: number) {
    this.snd = snd
    this.from = from
    this.to = to
    this.strips = new Float32Array((snd.levels.length - 1) * 2 * SKIN)
    this.lo = Int32Array.from(snd.levels, (_, k) => Math.ceil(from * SCALE[k]))
    this.hi = Int32Array.from(snd.levels, (d, k) => Math.min(d.length, Math.ceil(to * SCALE[k])))
  }
  fits(snd: Sound, from: number, to: number) { return this.snd === snd && this.from === from && this.to === to }
  /** Frame `i` of copy `k`, and nothing outside the zone. */
  tap(k: number, i: number): number {
    const lo = this.lo[k], hi = this.hi[k]
    if (i < lo || i >= hi) return 0
    if (k === 0) return this.snd.levels[0][i]
    const o = (k - 1) * 2 * SKIN
    return i < lo + SKIN ? this.strips[o + i - lo] : i >= hi - SKIN ? this.strips[o + 2 * SKIN - (hi - i)] : this.snd.levels[k][i]
  }
  need(k: number) {
    while (this.done < k) {
      const to = this.done + 1, o = this.done * 2 * SKIN, lo = this.lo[to], hi = this.hi[to], n = Math.min(SKIN, hi - lo)
      for (let i = 0; i < n; i++) { this.strips[o + i] = this.halved(to, lo + i); this.strips[o + 2 * SKIN - 1 - i] = this.halved(to, hi - 1 - i) }
      this.done = to
    }
  }
  private halved(k: number, i: number): number {
    const d = this.snd.levels[k - 1], at = 2 * i, edge = k > 1 ? SKIN : 0
    let y = this.tap(k - 1, at) * 0.5
    if (at - SKIN >= this.lo[k - 1] + edge && at + SKIN < this.hi[k - 1] - edge) { for (let p = 0, o = 1; p < PAIRS; p++, o += 2) y += (d[at - o] + d[at + o]) * HALVING[p]; return y }
    for (let p = 0, o = 1; p < PAIRS; p++, o += 2) y += (this.tap(k - 1, at - o) + this.tap(k - 1, at + o)) * HALVING[p]
    return y
  }
}
/** A zone that has found its recording. */
export interface Ready extends Played {
  snd: Sound
  amp: number
  /** When it was last chosen, for taking turns. */
  used: number
  /** Null for a whole recording, which has nothing around it. */
  skin: Skin | null
}
/** What has a single key to itself, a drum or a slice, stays as recorded. */
const tuned = (z: Played, concert: number) => (z.lo === z.hi ? 0 : concert)
/** Finds the recordings. A zone whose recording is not there, or has nothing where the zone points, is left out, and the others play. */
export function ready(z: Zones, sounds: ReadonlyMap<number, Sound>, before: readonly Ready[] = []): Ready[] {
  const old = new Map(before.map((x) => [x.id, x]))
  return z.zones.flatMap((x) => {
    const snd = sounds.get(x.sound), n = snd?.levels[0]?.length ?? 0
    if (!snd || !(snd.rate > 0) || x.from >= n || x.to <= x.from) return []
    const was = old.get(x.id), to = Math.min(x.to, n)
    const skin = x.from === 0 && to === n ? null : was?.skin?.fits(snd, x.from, to) ? was.skin : new Skin(snd, x.from, to)
    return [{ ...x, to, snd, amp: 10 ** (x.gain / 20), used: was?.used ?? 0, skin }]
  })
}
/** The same rule as `answering`, for one zone and without making a list. */
export const answers = (x: Pick<Zone, 'lo' | 'hi' | 'force'>, note: number, vel: number) => note >= x.lo && note <= x.hi && struck(x.force, vel)
/**
 * Chooses the zone for a note, once, when it starts. In turn means the one that has waited longest, so that zones on every key follow each other
 * in the order of the list whatever is played, and two on one key take turns also when other keys are struck in between.
 */
export class Chooser {
  private rng: Rng
  private count = 0
  constructor(seed: number) { this.rng = new Rng(seed * 4409 + 41) }
  /** Song start: the same choices as in an export. */
  reseed(seed: number, ...lists: (readonly Ready[] | null | undefined)[]) {
    this.rng.reseed(seed * 4409 + 41)
    this.count = 0
    for (const zones of lists) if (zones) for (const x of zones) x.used = 0
  }
  choose(zones: readonly Ready[], pick: Choice, note: number, vel: number): Ready | null {
    let n = 0, best: Ready | null = null
    for (const x of zones) if (answers(x, note, vel)) { n++; if (!best || x.used < best.used) best = x }
    if (pick === 'chance' && n > 1) {
      let k = Math.floor(this.rng.next() * n)
      for (const x of zones) if (answers(x, note, vel) && k-- === 0) { best = x; break }
    }
    if (best) best.used = ++this.count
    return best
  }
}

// ---- reading between the frames ---------------------------------------------------

/** Sixteen frames around the place, weighted by a windowed sinc. On a frame exactly, that frame comes out unchanged. */
const TAPS = 16, HALF = 8, FINE = 256
const [KERNEL, SLOPE] = (() => {
  const bessel = (x: number) => { let s = 1, t = 1; for (let k = 1; k < 40; k++) { t *= (x / (2 * k)) ** 2; s += t } return s }
  const beta = 6.5, h = new Float64Array((FINE + 1) * TAPS), s = new Float64Array(FINE * TAPS)
  for (let p = 0; p <= FINE; p++) {
    let sum = 0
    for (let t = 0; t < TAPS; t++) {
      const x = t - (HALF - 1) - p / FINE, w = x / HALF
      sum += h[p * TAPS + t] = (Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * (Math.abs(w) >= 1 ? 0 : bessel(beta * Math.sqrt(1 - w * w)) / bessel(beta))
    }
    for (let t = 0; t < TAPS; t++) h[p * TAPS + t] /= sum
  }
  for (let i = 0; i < s.length; i++) s[i] = h[i + TAPS] - h[i]
  return [h, s]
})()
/**
 * A copy serves until its top would fold back below two thirds of the highest frequency there is, 16 kHz at 48 kHz. The next one is taken then, and it
 * reaches up to just there. So nothing folds back into what can be heard well, and nothing below that goes missing.
 */
const REACH = 4 / 3
export const levelFor = (step: number, most: number) => { let k = 0; while (k < most && step * SCALE[k] > REACH) k++; return k }

// ---- the sampler ------------------------------------------------------------------

const P = (id: string) => mustParam(id).index
const S = { tune: P('sampler.tune'), mode: P('sampler.mode'), start: P('sampler.start'), len: P('sampler.length'), level: P('sampler.level') }
/** Shortest stretch and loop, in frames; as LEAST in zone.ts, which brings more than numbers with it. */
const LEAST = 16
/** Shortest fades, in seconds: a zone may begin and end anywhere in a wave. */
const SOFT_IN = 0.0005, SOFT_OUT = 0.0015
const ONCE = 0, ROUND = 1, FORTH = 2

/**
 * One voice's place in its zone. `u` counts frames in the direction of play, from 0 where the zone begins to sound to `N` where it ends, so that a
 * zone played backwards needs nothing of its own but the way from `u` to the frame.
 */
class Head {
  z: Ready | null = null
  on = false
  /** The zone chosen for this note has come to its end. */
  over = true
  /** A new note waits for its gate, so an end that is reached before it is the old one's. */
  waits = false
  /** Begin at this sample of the block without a new gate, or -1. */
  jump = -1
  u = 0
  dir = 1
  rev = false
  N = 0
  /** End of what plays, and the loop. */
  E = 0
  A = 0
  B = 0
  F = 0
  way = ONCE
  /** Near a turning point: 0, 1 at its end, 2 at its beginning. */
  turn = 0
  looped = false
  /** Its key is up and it has left the loop for the end of the zone. */
  left = false
  /** How far it has come up again after its beginning was moved past it, from 0 to 1. */
  rise = 1
  /** The step where a long loop without a fade begins again. */
  leap = 0
  /** How far from its edges a copy is read as it is. */
  bare = 0
  /** The loop joins frames that have nothing beyond them, so reading wraps round. */
  wraps = false
  /** How alike both sides of a crossfade are, from -1 to 1. */
  alikeA = 0
  alikeB = 0
  fadeIn = 0
  fadeOut = 0
  gone = 0
  step = 1
  /** The copy that is read, the most there may be, and the one that fades out. */
  k = 0
  most = 0
  k2 = 0
  mix = 0
  mode = 0
  st = 0
  len = 1
  gain = 1
  /** What the last sample was multiplied by. */
  mul = 0
  /** What is left of a jump, fading over 2 ms. */
  rest = 0
  last = 0
  gate = 0
  readonly lo = new Int32Array(SCALE.length)
  readonly hi = new Int32Array(SCALE.length)
}
const frameOf = (h: Head, u: number) => (h.rev ? h.z!.to - 1 - u : h.z!.from + u)

/** The recording at one frame of a copy, for places where the sixteen frames reach past the zone. */
function tap(h: Head, d: Buf, k: number, i: number): number {
  if (h.wraps) {
    const { z, rev, A, B } = h, a = Math.ceil((rev ? z!.to - B : z!.from + A) * SCALE[k]), b = Math.ceil((rev ? z!.to - A : z!.from + B) * SCALE[k]), n = b - a
    // Ahead the loop always goes on; behind only once it has been round.
    if (i >= b && (!rev || h.looped)) i = a + ((i - a) % n)
    else if (i < a && (rev || h.looped)) i = b - 1 - ((a - 1 - i) % n)
  }
  return h.bare && k ? h.z!.skin!.tap(k, i) : i >= h.lo[k] && i < h.hi[k] ? d[i] : 0
}
function at(h: Head, k: number, frame: number): number {
  const d = h.z!.snd.levels[k], x = frame * SCALE[k], i = Math.floor(x), f = x - i, bare = k && h.bare
  if (f === 0) return tap(h, d, k, i)
  const q = f * FINE, p = q | 0, g = q - p, o = p * TAPS, from = i - HALF + 1
  let y = 0
  if (from >= h.lo[k] + bare && i + HALF < h.hi[k] - bare && !h.wraps) for (let t = 0; t < TAPS; t++) y += d[from + t] * (KERNEL[o + t] + SLOPE[o + t] * g)
  else for (let t = 0; t < TAPS; t++) y += tap(h, d, k, from + t) * (KERNEL[o + t] + SLOPE[o + t] * g)
  return y
}
const read = (h: Head, u: number) => {
  const frame = frameOf(h, u), y = at(h, h.k, frame)
  return h.mix > 0 ? y + (at(h, h.k2, frame) - y) * h.mix : y
}
/** Both sides of a crossfade, `w` of the first, so that the level stays the same however much they have in common. */
const blend = (x: number, y: number, w: number, alike: number) => {
  const v = 1 - w
  return (x * w + y * v) / Math.sqrt(w * w + v * v + 2 * w * v * alike)
}
function value(h: Head): number {
  const { u, F } = h
  let y: number
  if (h.way === ROUND && F > 0 && u > h.B - F) y = blend(read(h, u), read(h, u - (h.B - h.A)), Math.max(0, (h.B - u) / F), h.alikeB)
  else if (h.turn) {
    // Around the turning point the way on fades into the way back.
    const point = h.turn === 1 ? h.B : h.A, w = Math.min(1, 0.5 + Math.abs(u - point) / F)
    y = w < 1 ? blend(read(h, u), read(h, 2 * point - u), w, h.turn === 1 ? h.alikeB : h.alikeA) : read(h, u)
  } else y = read(h, u)
  if (h.gone < h.fadeIn) y *= h.gone / h.fadeIn
  if (h.way === ONCE && h.E - u < h.fadeOut) y *= Math.max(0, (h.E - u) / h.fadeOut)
  return h.rise < 1 ? y * h.rise : y
}
/** How alike the recording is around two places, going the same way from both or in opposite ones. */
function alike(h: Head, a: number, b: number, n: number, way: 1 | -1): number {
  const d = h.z!.snd.levels[0], many = Math.min(256, Math.floor(n)), by = n / many
  let xy = 0, xx = 1e-12, yy = 1e-12
  for (let i = 0; i < many; i++) {
    const o = Math.round(i * by), x = d[Math.round(frameOf(h, a + o))] ?? 0, y = d[Math.round(frameOf(h, b + way * o))] ?? 0
    xy += x * y
    xx += x * x
    yy += y * y
  }
  // Opposite sides cancel whatever is done. Making up for that would only blow up what is left.
  return Math.max(-0.5, xy / Math.sqrt(xx * yy))
}
/** Works out what the zone and the knobs mean for this voice. `st` and `len` were taken when the note began. */
function lay(h: Head, rate: number) {
  const z = h.z!, { loop } = z, N = (h.N = z.to - z.from), r = z.snd.rate
  h.rev = z.reverse !== (h.mode === 3)
  const u0 = Math.min(N * h.st, Math.max(0, N - LEAST)), E = (h.E = Math.min(N, u0 + Math.max(LEAST, N * h.len)))
  h.way = h.mode === 1 ? ROUND : h.mode === 2 ? FORTH : loop && !h.left ? (loop.way === 'round' ? ROUND : FORTH) : ONCE
  h.turn = 0
  h.wraps = false
  h.F = h.leap = 0
  if (h.way) {
    let A = u0, B = E, F = Math.min((E - u0) / 4, 2048)
    if (loop) {
      const a = Math.max(0, loop.from - z.from), b = Math.min(N, loop.to - z.from)
      B = Math.min(E, h.rev ? N - a : b)
      A = h.rev ? N - b : a
      F = loop.fade * r
      // The knobs have left nothing of it: what they have left goes round instead.
      if (Math.max(A, u0) > B - LEAST) { A = u0; B = E }
    }
    if (B - A < 4) h.way = ONCE
    else if (h.way === ROUND) {
      // Without a fade of its own a loop still gets a very short one, where that changes nothing but a click.
      F = Math.min(A >= 64 && B - A >= 256 ? Math.max(F, 64) : F, B - A, B / 2)
      if (F < 4) F = 0
      // The fade reads what comes before the loop. Where there is too little of that, the whole loop moves on, and only where nothing comes after it either it gets shorter.
      const on = Math.max(0, Math.min(F - A, N - B))
      B += on
      A = Math.max(A + on, F)
      h.wraps = !F && (A < HALF || N - B < HALF)
    } else {
      F = Math.min(Math.max(F, 64), (B - A) / 2)
      A = Math.max(A, F / 2)
      B = Math.min(B, N - F / 2)
    }
    h.A = A
    h.B = B
    h.F = F
    if (h.way === ROUND && F) h.alikeB = alike(h, B - F, A - F, F, 1)
    else if (h.way === ROUND && B - A >= 2048) { const x = (u: number) => z.snd.levels[0][Math.round(frameOf(h, u))] ?? 0; h.leap = 2 * x(B - 1) - x(B - 2) - x(A) }
    if (h.way === FORTH) { h.alikeB = alike(h, B, B, F / 2, -1); h.alikeA = alike(h, A, A, F / 2, -1) }
  }
  // A loop without a fade goes on over its ends, where frames that stop there would make a dent.
  h.bare = z.skin && (h.way === ONCE || h.F) ? SKIN : 0
  const span = E - u0
  h.fadeIn = Math.max(z.fadeIn * r, Math.min(SOFT_IN * rate * h.step, span / 4))
  h.fadeOut = Math.max(z.fadeOut * r, Math.min(SOFT_OUT * rate * h.step, span / 4))
  const { levels } = z.snd, L = h.B - h.A
  h.most = levels.length - 1
  while (h.most > 0 && (N * SCALE[h.most] < LEAST || (h.wraps && L * SCALE[h.most] < 256 && (L * SCALE[h.most]) % 1))) h.most--
  for (let k = 0; k < levels.length; k++) { h.lo[k] = Math.ceil(z.from * SCALE[k]); h.hi[k] = Math.min(levels[k].length, Math.ceil(z.to * SCALE[k])) }
  return u0
}

export class ZoneSampler {
  /** Octaves for the tuning of the project. */
  concert = 0
  private heads = Array.from({ length: MAX_VOICES }, () => new Head())
  private restC: number
  private mixC: number
  private riseC: number
  private rate: number
  constructor(rate: number) {
    this.rate = rate
    this.restC = Math.exp(-1 / (0.002 * rate))
    this.mixC = 1 / (0.004 * rate)
    this.riseC = 1 / (0.002 * rate)
  }
  reset(v: number) {
    const h = this.heads[v]
    h.on = h.waits = false
    h.over = true
    h.gate = h.rest = h.last = h.mul = 0
    h.jump = -1
    h.z = null
  }
  /** A note is about to begin on this voice. `now`: at that sample of the block, although its gate stays up. */
  expect(v: number, some: boolean, now = -1) {
    const h = this.heads[v]
    h.waits = some
    h.over = !some
    h.jump = now
  }
  /** Whether the zone of the last note is through. */
  over(v: number) { return this.heads[v].over }
  /** The frame of the recording this voice is at, or -1. */
  frame(v: number) { const h = this.heads[v]; return h.on ? Math.round(Math.min(h.z!.to - 1, Math.max(h.z!.from, frameOf(h, h.u)))) : -1 }
  zone(v: number) { return this.heads[v].z }

  /** The zones have changed. A voice stays at the frame it was at, in the zone with the same number, and what that changes at once is smoothed over. */
  follow(zones: readonly Ready[]) {
    for (const h of this.heads) if (h.on) {
      const z = zones.find((x) => x.id === h.z!.id && x.snd === h.z!.snd)
      if (z) this.move(h, z, h.mode)
      else { h.rest += value(h) * h.mul; this.end(h) }
    }
  }
  private end(h: Head) {
    h.on = false
    // Or the recording would stay in memory for as long as this voice is not needed again.
    h.z = null
    if (!h.waits) h.over = true
  }
  private move(h: Head, z: Ready, mode: number) {
    const was = value(h), frame = frameOf(h, h.u), { way } = h
    h.z = z
    h.mode = mode
    const u0 = lay(h, this.rate)
    let u = h.rev ? z.to - 1 - frame : frame - z.from
    // The beginning has moved past the place. What starts there starts in the middle of a wave.
    if (u < Math.min(u0, h.way ? h.A : u0)) { u = u0; h.rise = 0 }
    if (h.way !== way) { h.dir = 1; h.looped = false }
    if (h.way === ROUND && u >= h.B) u = h.A + ((u - h.B) % (h.B - h.A))
    else if (h.way === FORTH) {
      if (u > h.B) { u = Math.max(h.A, 2 * h.B - u); h.dir = -1 }
      if (h.dir < 0 && u < h.A) { u = h.A; h.dir = 1 }
      h.turn = u > h.B - h.F / 2 ? 1 : h.dir < 0 && u < h.A + h.F / 2 ? 2 : 0
    }
    h.u = u
    this.copy(h)
    h.mix = 0
    // A loop may lie past the end that LENGTH gives, where it found the sound for its seam.
    if (h.way !== ONCE || u < h.E) h.rest += (was - value(h)) * h.mul
    else { h.rest += was * h.mul; this.end(h) }
  }
  private begin(h: Head, z: Ready | null, mode: number, st: number, len: number, step: number) {
    h.waits = false
    h.jump = -1
    h.z = z
    if (!z) { h.on = false; h.over = true; return }
    h.on = true
    h.over = false
    h.mode = mode
    h.st = Math.max(0, Math.min(0.99, st))
    h.len = len
    h.step = step
    h.dir = 1
    h.looped = h.left = false
    h.rise = 1
    h.mix = 0
    h.u = lay(h, this.rate)
    if (h.way === FORTH && h.u > h.B - h.F / 2) h.turn = 1
    h.gone = step
    this.copy(h)
    h.gain = z.amp
  }
  private copy(h: Head) {
    h.k = levelFor(h.step, h.most)
    h.z!.skin?.need(h.k)
  }
  /**
   * Lets a loop go once its key is up, so that a zone that plays to its end gets there. Not in the middle of a seam, but where a seam has just ended
   * or not begun: with fades as long as the loop there is nothing else between one seam and the next.
   */
  private leave(h: Head) {
    if (h.dir < 0) return
    const other = h.way === ROUND ? (h.u - h.B + h.F) / h.F : h.turn ? 0.5 - Math.abs(h.u - (h.turn === 1 ? h.B : h.A)) / h.F : 0
    if (other > h.step / h.F) return
    const was = value(h)
    h.way = ONCE
    h.wraps = false
    h.left = true
    h.E = Math.min(h.N, Math.max(h.E, h.u + SOFT_OUT * this.rate * h.step))
    h.fadeOut = Math.min(h.fadeOut, h.E - h.u)
    h.rest += (was - value(h)) * h.mul
  }
  private advance(h: Head) {
    const { step } = h
    h.gone += step
    if (h.rise < 1) h.rise = Math.min(1, h.rise + this.riseC)
    if (h.mix > 0) h.mix = Math.max(0, h.mix - this.mixC)
    if (h.way === FORTH) {
      const near = h.F / 2, { A, B } = h
      let u = h.u + step * h.dir
      if (h.dir > 0) {
        if (h.turn === 2 && u >= A + near) h.turn = 0
        if (!h.turn && u > B - near) h.turn = 1
        if (u >= B) { h.dir = -1; u = 2 * B - u; if (u < A) u = B - ((B - u) % (B - A)) }
      } else {
        if (h.turn === 1 && u <= B - near) h.turn = 0
        if (!h.turn && u < A + near) h.turn = 2
        // The rest is for notes so high that one step is longer than the loop.
        if (u <= A) { h.dir = 1; u = 2 * A - u; if (u > B) u = A + ((u - A) % (B - A)) }
      }
      h.u = u
    } else {
      h.u += step
      if (h.way === ROUND) { if (h.u >= h.B) { h.u = h.A + ((h.u - h.B) % (h.B - h.A)); h.looped = true; h.rest += h.leap * h.mul } }
      else if (h.u >= h.E) this.end(h)
    }
  }
  /** `z` is the zone chosen for the note of this voice, `up` that its key has been let go. */
  process(v: number, p: Params, z: Ready | null, pitch: Buf, gate: Buf, startCv: Buf, up: boolean, out: Buf) {
    const { a, b } = p, h = this.heads[v], mode = b[S.mode] | 0, tune = b[S.tune] / 12
    const l0 = a[S.level], dl = (b[S.level] - l0) / BLOCK
    if (h.on && h.mode !== mode) this.move(h, h.z!, mode)
    let pp = Number.NaN, lg = h.gate, g = h.gain, dg = h.on ? ((h.z!.amp - g) * 0.2) / BLOCK : 0
    for (let i = 0; i < BLOCK; i++) {
      let cut = false
      if ((gate[i] > 0.5 && lg <= 0.5) || (h.jump === i && lg > 0.5)) {
        cut = h.on
        this.begin(h, z, mode, b[S.start] + startCv[i], b[S.len], z ? this.stepOf(z, pitch[i], tune) : 1)
        g = h.gain
        dg = 0
        pp = pitch[i]
      }
      lg = gate[i]
      if (!h.on) {
        if (cut) h.rest = h.last
        out[i] = h.last = h.rest
        h.rest *= this.restC
        continue
      }
      if (pitch[i] !== pp) {
        pp = pitch[i]
        h.step = this.stepOf(h.z!, pp, tune)
        // Some room on both sides, so that vibrato does not go back and forth between two copies.
        const r = h.step * SCALE[h.k]
        if (!h.mix && ((r > 1.42 && h.k < h.most) || (r < 0.62 && h.k > 0))) { h.k2 = h.k; this.copy(h); h.mix = 1 }
      }
      if (up && h.way && h.z!.whole) this.leave(h)
      const mul = (l0 + dl * i) * (g + dg * i), y = value(h) * mul
      h.mul = mul
      if (cut) h.rest = h.last - y
      out[i] = h.last = y + h.rest
      h.rest *= this.restC
      this.advance(h)
    }
    h.jump = -1
    h.gain = g + dg * BLOCK
    if (h.on && Math.abs(h.gain - h.z!.amp) < 1e-5) h.gain = h.z!.amp
    if (Math.abs(h.rest) < 1e-7) h.rest = 0
    h.gate = lg
  }
  private stepOf(z: Ready, pitch: number, tune: number) {
    return (exp2(pitch - (z.root - 60) / 12 + tuned(z, this.concert) + z.tune / 1200 + tune) * z.snd.rate) / this.rate
  }
}

// ---- grains -----------------------------------------------------------------------

const G = { pos: P('grains.position'), size: P('grains.size'), den: P('grains.density'), spray: P('grains.spray'), tune: P('grains.tune'), scatter: P('grains.scatter') }
const MAX_GRAINS = 16
/** More at once than this on average, and some would find no place: the cloud would stumble. */
const FULL = 13
/** Four frames are enough here: every grain is faded, and there are up to 128 of them in one instrument. At its ends the stretch goes on as it stops. */
const cubic = (d: Buf, x: number, lo: number, hi: number, skin: Skin | null, copy: number) => {
  let i = Math.floor(x), y0: number, y1: number, y2: number, y3: number
  const f = x - i, bare = skin && copy ? SKIN : 0
  let inside = i > lo + bare && i + 2 <= hi - bare
  if (!inside && bare && i > lo && i + 2 <= hi) {
    // All four from the strip at one end.
    const a = skin!.lo[copy], b = skin!.hi[copy], o = (copy - 1) * 2 * SKIN
    if (i + 2 < a + SKIN) { inside = true; d = skin!.strips; i += o - a } else if (i - 1 >= b - SKIN && i - 1 >= a + SKIN) { inside = true; d = skin!.strips; i += o + 2 * SKIN - b }
  }
  if (inside) { y0 = d[i - 1]; y1 = d[i]; y2 = d[i + 1]; y3 = d[i + 2] }
  else {
    const near = (n: number) => { const k = n < lo ? lo : n > hi ? hi : n; return bare ? skin!.tap(copy, k) : d[k] }
    y0 = near(i - 1); y1 = near(i); y2 = near(i + 1); y3 = near(i + 2)
  }
  const c = (y2 - y0) * 0.5, e = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3, g = (y3 - y0) * 0.5 + (y1 - y2) * 1.5
  return ((g * f + e) * f + c) * f + y1
}
const NOTHING = new Float32Array(0)
interface Grain { d: Buf; z: Ready | null; copy: number; at: number; step: number; age: number; life: number; lo: number; hi: number }
/** Grains out of the stretch of a zone. POSITION runs along the zone in its direction of play, and each grain reads in that direction. */
export class ZoneGrains {
  /** Octaves for the tuning of the project. */
  concert = 0
  /** The level each voice had last, which changes with size and density. */
  private share = new Float64Array(MAX_VOICES)
  private all: Grain[] = Array.from({ length: MAX_VOICES * MAX_GRAINS }, () => ({ d: NOTHING, z: null, copy: 0, at: 0, step: 0, age: 0, life: 0, lo: 0, hi: 0 }))
  private wait = new Float64Array(MAX_VOICES)
  /** The one begun last, for the display. */
  private latest = new Int16Array(MAX_VOICES).fill(-1)
  private gain = new Float64Array(MAX_VOICES)
  private rng: Rng[]
  private rate: number
  constructor(rate: number, seed: number) {
    this.rate = rate
    this.rng = Array.from({ length: MAX_VOICES }, (_, v) => new Rng(seed * 6151 + v * 7907 + 3))
  }
  reseed(seed: number) { this.rng.forEach((r, v) => { r.reseed(seed * 6151 + v * 7907 + 3) }) }
  reset(v: number) {
    for (let g = v * MAX_GRAINS; g < (v + 1) * MAX_GRAINS; g++) this.done(this.all[g])
    this.share[v] = 0
    this.wait[v] = 0
    this.latest[v] = -1
    this.gain[v] = 0
  }
  /** Lets go of the recording too, which may have been taken away. */
  private done(g: Grain) { g.life = 0; g.d = NOTHING; g.z = null }
  frame(v: number) { const g = this.all[this.latest[v]]; return g?.life > 0 ? Math.round(Math.min(g.hi, Math.max(g.lo, g.at))) : -1 }
  zone(v: number) { return this.all[this.latest[v]]?.z ?? null }
  process(v: number, p: Params, z: Ready | null, pitch: Buf, posCv: Buf, out: Buf) {
    out.fill(0)
    const { b } = p, r = this.rng[v], o = v * MAX_GRAINS, size = b[G.size], den = Math.min(b[G.den], FULL / size)
    let w = this.wait[v]
    while (w < BLOCK) {
      const i = Math.max(0, w | 0)
      if (z) for (let k = o; k < o + MAX_GRAINS; k++) {
        const g = this.all[k]
        if (g.life > 0) continue
        const centre = b[G.pos] + posCv[i] + r.bi() * b[G.spray] * 0.5, n = z.to - z.from
        const step = (exp2(pitch[i] - (z.root - 60) / 12 + tuned(z, this.concert) + (z.tune / 100 + b[G.tune]) / 12 + r.bi() * b[G.scatter]) * z.snd.rate) / this.rate
        const level = levelFor(step, z.snd.levels.length - 1)
        g.life = Math.max(64, size * this.rate)
        // Spray folds back at the ends, and the travel stops where a whole grain still fits.
        const turn = Math.abs(centre) % 2, u = (turn > 1 ? 2 - turn : turn) * Math.max(0, n - 1 - g.life * step)
        g.d = z.snd.levels[level]
        g.z = z
        g.copy = level
        z.skin?.need(level)
        g.lo = z.from
        g.hi = z.to - 1
        g.at = z.reverse ? g.hi - u : g.lo + u
        g.step = z.reverse ? -step : step
        g.age = -i
        this.latest[v] = k
        break
      }
      w += Math.max(1, (this.rate / den) * (0.6 + 0.8 * r.next()))
    }
    this.wait[v] = w - BLOCK
    const to = z ? z.amp : this.gain[v], g0 = this.gain[v] || to, dg = ((to - g0) * 0.2) / BLOCK, share = 0.9 / Math.sqrt(Math.max(1, size * den * 0.6))
    this.gain[v] = g0 + dg * BLOCK
    const s0 = this.share[v] || share, ds = (share - s0) / BLOCK
    this.share[v] = share
    for (let k = o; k < o + MAX_GRAINS; k++) {
      const g = this.all[k], { life, d, copy, lo, hi } = g, scale = SCALE[copy], skin = g.z?.skin ?? null
      if (life <= 0) continue
      let { age, at, step } = g
      const least = Math.ceil(lo * scale), most = Math.max(least, Math.floor(hi * scale))
      for (let i = 0; i < BLOCK; i++, age++) {
        if (age < 0) continue
        if (age >= life) break
        const win = sin1((age / life) * 0.5)
        out[i] += cubic(d, at * scale, least, most, skin, copy) * win * win * (s0 + ds * i) * (g0 + dg * i)
        at += step
        // A grain longer than the zone turns round at its ends instead of leaping.
        if (at > hi) { at = Math.max(lo, 2 * hi - at); step = -step } else if (at < lo) { at = Math.min(hi, 2 * lo - at); step = -step }
      }
      g.at = at
      g.step = step
      g.age = age
      if (age >= life) this.done(g)
    }
  }
}
