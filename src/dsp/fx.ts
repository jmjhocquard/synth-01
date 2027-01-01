/** Stereo effects. Each keeps its own state and never allocates while running. */
import { DIVISION_STEPS, mustParam } from '../spec/instrument.ts'
import { divisionFromNorm, toNorm } from '../spec/values.ts'
import { BLOCK, exp2, sin1, softClip } from './math.ts'
import type { Buf, Params } from './voice.ts'

const P = (id: string) => mustParam(id).index
const lnCosh = (x: number) => {
  const a = Math.abs(x)
  return a + Math.log1p(Math.exp(-2 * a)) - Math.LN2
}

/**
 * One channel at twice the rate and back, through a pair of all-pass chains (a polyphase half-band filter), level to 20 kHz and 1.7 samples late.
 * What has to be mixed with it goes through `beside`, or the two would cancel in the treble.
 */
const HALF = [0.09199472379023625, 0.3171081174164009, 0.584460827036122, 0.8541800687059421]
class Twice {
  /** The two samples that take the place of one, for a block. */
  readonly even = new Float64Array(BLOCK)
  readonly odd = new Float64Array(BLOCK)
  private s = new Float64Array(24)
  /** As if `x` had gone in and `y` had come back for ever. */
  settle(x: number, y: number, beside = 0) {
    this.s.fill(x, 0, 8)
    this.s.fill(y, 8, 16)
    this.s.fill(beside, 16)
  }
  private pass(x: Float64Array, c: number, o: number) {
    let a = this.s[o], b = this.s[o + 1]
    for (let i = 0; i < BLOCK; i++) {
      const v = x[i], y = (v - b) * c + a
      a = v
      b = y
      x[i] = y
    }
    this.s[o] = a
    this.s[o + 1] = b
  }
  up(x: Float64Array) {
    this.even.set(x)
    this.odd.set(x)
    this.pass(this.even, HALF[0], 0)
    this.pass(this.even, HALF[2], 2)
    this.pass(this.odd, HALF[1], 4)
    this.pass(this.odd, HALF[3], 6)
  }
  down(out: Float64Array) {
    this.pass(this.even, HALF[1], 8)
    this.pass(this.even, HALF[3], 10)
    this.pass(this.odd, HALF[0], 12)
    this.pass(this.odd, HALF[2], 14)
    for (let i = 0; i < BLOCK; i++) out[i] = (this.even[i] + this.odd[i]) * 0.5
  }
  beside(x: Float64Array) {
    for (let k = 0; k < 4; k++) this.pass(x, HALF[k], 16 + k * 2)
  }
}

/** Steps covered by a synced time or rate control. */
export const syncedSteps = (id: string, value: number) => DIVISION_STEPS[divisionFromNorm(toNorm(mustParam(id), value))]

/** What an effect holds counts as nothing below this: 140 dB under full scale. */
const HUSH = 1e-7
export const hushed = (xs: ArrayLike<number>) => { for (let i = 0; i < xs.length; i++) if (xs[i] > HUSH || xs[i] < -HUSH) return false; return true }
const wet = (p: Params, on: number, mix: number) => p.b[on] * p.b[mix]
/**
 * Every effect can sit out the time in which nothing goes in and nothing is left in it. `calm` says whether that is so now, and
 * `rest` lets one block pass: what turns by itself goes on turning. Chorus and reverb are calm once the whole of their lines is silent; the
 * delay as soon as the part it reads is, so it has to go on taking in silence.
 * `listen` is called after a block in which the part had no voice, and keeps count of how long the lines have been fed silence.
 */
export interface Resting {
  listen(): void
  calm(p: Params, bpm: number): boolean
  rest(p: Params, bpm: number): void
}

const D = { on: P('drive.on'), amt: P('drive.amount'), tone: P('drive.tone'), mix: P('drive.mix') }
export class Drive implements Resting {
  private x = new Float64Array(2)
  private lp = new Float64Array(2)
  private dc = new Float64Array(4)
  private twice = [new Twice(), new Twice()]
  private hot = new Float64Array(BLOCK)
  private dry = new Float64Array(BLOCK)
  /** Nothing has gone through yet, so the curve starts at its resting point. Anywhere else makes a thump. */
  private fresh = true
  private double = false
  private rate: number
  constructor(rate: number) {
    this.rate = rate
  }
  /** At twice the rate, or as every version before 2.4 did it. */
  get fine() {
    return this.double
  }
  set fine(on: boolean) {
    if (on !== this.double) this.fresh = true
    this.double = on
  }
  clear() {
    this.fresh = true
  }
  listen() {}
  calm(p: Params) {
    return (p.a[D.on] * p.a[D.mix] === 0 && wet(p, D.on, D.mix) === 0) || (p.a[D.amt] === p.b[D.amt] && (this.fresh || (hushed(this.lp) && hushed(this.dc))))
  }
  /** At rest for this amount: every line holds what it would hold after a long silence. */
  private settle(bias: number) {
    this.x.fill(bias)
    for (const t of this.twice) t.settle(bias, Math.tanh(bias))
  }
  rest(p: Params) {
    this.fresh = p.a[D.on] * p.a[D.mix] === 0 && wet(p, D.on, D.mix) === 0
    if (!this.fresh) this.settle(p.b[D.amt] * 0.18)
  }
  process(p: Params, inL: Buf, inR: Buf, outL: Buf, outR: Buf) {
    const m0 = p.a[D.on] * p.a[D.mix], m1 = wet(p, D.on, D.mix)
    if (m0 === 0 && m1 === 0) {
      outL.set(inL); outR.set(inR)
      this.fresh = true
      return
    }
    // What a hand turns glides inside the block too, or every block would begin with a small step: a crackle.
    const amt0 = p.a[D.amt], amt = p.b[D.amt]
    const pre0 = exp2(amt0 * 5.5), dPre = (exp2(amt * 5.5) - pre0) / BLOCK
    const post0 = 1 / pre0 ** 0.62, dPost = (1 / exp2(amt * 5.5) ** 0.62 - post0) / BLOCK
    const bias0 = amt0 * 0.18, dBias = (amt * 0.18 - bias0) / BLOCK, rest0 = Math.tanh(bias0), dRest = (Math.tanh(amt * 0.18) - rest0) / BLOCK
    if (this.fresh) {
      this.settle(bias0)
      // Switched on in the middle of a sound, the filters begin at that sound: from silence they would jump to it, which is a small crackle.
      if (this.double) for (let ch = 0; ch < 2; ch++) {
        const v = (ch ? inR : inL)[0], hot = v * pre0 + bias0
        this.x[ch] = hot
        this.twice[ch].settle(hot, Math.tanh(hot), v)
      }
      this.lp.fill(0)
      this.dc.fill(0)
      this.fresh = false
    }
    const c = 1 - Math.exp((-2 * Math.PI * Math.min(0.45 * this.rate, 500 * exp2(p.b[D.tone] * 5.4))) / this.rate)
    for (let ch = 0; ch < 2; ch++) {
      const inp = ch ? inR : inL, out = ch ? outR : outL
      if (!this.double) {
        this.plain(ch, inp, out, pre0, dPre, bias0, dBias, rest0, dRest, post0, dPost, c, m0, m1)
        continue
      }
      const twice = this.twice[ch], { even, odd } = twice, hot = this.hot, dry = this.dry
      for (let i = 0; i < BLOCK; i++) {
        dry[i] = inp[i]
        hot[i] = inp[i] * (pre0 + dPre * i) + bias0 + dBias * i
      }
      twice.beside(dry)
      twice.up(hot)
      let x1 = this.x[ch], F1 = lnCosh(x1)
      for (let i = 0; i < BLOCK * 2; i++) {
        const to = i & 1 ? odd : even, x = to[i >> 1], F = lnCosh(x), dd = x - x1
        // First-order antiderivative anti-aliasing of tanh, at twice the rate: 11 to 36 dB less of what folds back than at the plain rate.
        if (dd < 1e-4 && dd > -1e-4) to[i >> 1] = Math.tanh((x + x1) * 0.5)
        else to[i >> 1] = (F - F1) / dd
        x1 = x
        F1 = F
      }
      twice.down(hot)
      let lp = this.lp[ch], dx = this.dc[ch], dy = this.dc[ch + 2]
      for (let i = 0; i < BLOCK; i++) {
        lp += (hot[i] - rest0 - dRest * i - lp) * c
        dy = lp - dx + 0.9993 * dy
        dx = lp
        const m = m0 + ((m1 - m0) * i) / BLOCK
        // The sound beside it is as late as the driven one. It takes over during the first twentieth of MIX, so that switching on makes no step.
        const near = m > 0.05 ? 1 : m * 20, d = inp[i] + (dry[i] - inp[i]) * near
        out[i] = d + (dy * (post0 + dPost * i) * 1.3 - d) * m
      }
      this.x[ch] = x1
      this.lp[ch] = lp
      this.dc[ch] = dx
      this.dc[ch + 2] = dy
    }
  }
  /** The curve at the plain rate. Projects from before 2.4 keep it, to the bit. */
  private plain(ch: number, inp: Buf, out: Buf, pre0: number, dPre: number, bias0: number, dBias: number, rest0: number, dRest: number, post0: number, dPost: number, c: number, m0: number, m1: number) {
    let x1 = this.x[ch], lp = this.lp[ch], dx = this.dc[ch], dy = this.dc[ch + 2]
    let F1 = lnCosh(x1)
    for (let i = 0; i < BLOCK; i++) {
      const dry = inp[i]
      const x = dry * (pre0 + dPre * i) + bias0 + dBias * i
      const F = lnCosh(x)
      const dd = x - x1
      const y = Math.abs(dd) < 1e-4 ? Math.tanh((x + x1) * 0.5) : (F - F1) / dd
      x1 = x
      F1 = F
      lp += (y - rest0 - dRest * i - lp) * c
      dy = lp - dx + 0.9993 * dy
      dx = lp
      const m = m0 + ((m1 - m0) * i) / BLOCK
      out[i] = dry + (dy * (post0 + dPost * i) * 1.3 - dry) * m
    }
    this.x[ch] = x1
    this.lp[ch] = lp
    this.dc[ch] = dx
    this.dc[ch + 2] = dy
  }
}

const H = { on: P('phaser.on'), rate: P('phaser.rate'), depth: P('phaser.depth'), fb: P('phaser.feedback'), mix: P('phaser.mix') }
export class Phaser implements Resting {
  private s = new Float64Array(12)
  private fb = new Float64Array(2)
  private ph = 0
  private rate: number
  constructor(rate: number) {
    this.rate = rate
  }
  clear() {
    this.s.fill(0)
    this.fb.fill(0)
  }
  listen() {}
  /** Switched off, it keeps what it holds. */
  calm(p: Params) {
    return (p.a[H.on] * p.a[H.mix] === 0 && wet(p, H.on, H.mix) === 0) || (hushed(this.s) && hushed(this.fb))
  }
  rest(p: Params) {
    this.ph = (this.ph + (p.b[H.rate] * BLOCK) / this.rate) % 1
  }
  process(p: Params, inL: Buf, inR: Buf, outL: Buf, outR: Buf) {
    const m0 = p.a[H.on] * p.a[H.mix], m1 = wet(p, H.on, H.mix)
    this.ph = (this.ph + (p.b[H.rate] * BLOCK) / this.rate) % 1
    if (m0 === 0 && m1 === 0) {
      outL.set(inL); outR.set(inR)
      return
    }
    const fbk0 = p.a[H.fb], dFbk = (p.b[H.fb] - fbk0) / BLOCK, inc = p.b[H.rate] / this.rate
    for (let ch = 0; ch < 2; ch++) {
      const inp = ch ? inR : inL, out = ch ? outR : outL, o = ch * 6
      let fb = this.fb[ch]
      // Coefficient glides linearly inside the block.
      const coef = (t: number, depth: number) => {
        const f = 700 * exp2(sin1(t + ch * 0.22) * depth * 2.3)
        const w = Math.tan(Math.PI * Math.min(0.4, f / this.rate))
        return (w - 1) / (w + 1)
      }
      const c0 = coef(this.ph - inc * BLOCK, p.a[H.depth]), c1 = coef(this.ph, p.b[H.depth])
      for (let i = 0; i < BLOCK; i++) {
        const c = c0 + ((c1 - c0) * i) / BLOCK, fbk = fbk0 + dFbk * i
        let x = inp[i] + softClip(fb * fbk)
        for (let k = o; k < o + 6; k++) {
          const y = c * x + this.s[k]
          this.s[k] = x - c * y
          x = y
        }
        fb = x
        const m = m0 + ((m1 - m0) * i) / BLOCK
        // Equal parts give the deepest notch, so the wet path is summed rather than swapped.
        out[i] = inp[i] * (1 - m * 0.5) + x * m * 0.5 * (1 + (1 - fbk) * 0.2)
      }
      this.fb[ch] = fb
    }
  }
}

class Line {
  readonly buf: Float32Array
  readonly mask: number
  w = 0
  constructor(min: number) {
    let n = 1
    while (n < min + 4) n <<= 1
    this.buf = new Float32Array(n)
    this.mask = n - 1
  }
  push(x: number) {
    this.buf[this.w] = x
    this.w = (this.w + 1) & this.mask
  }
  /** Linear read `d` samples behind the newest sample. */
  at(d: number): number {
    const x = this.w - 1 - d + this.buf.length
    const i = Math.floor(x)
    const f = x - i
    const a = this.buf[i & this.mask]
    return a + (this.buf[(i + 1) & this.mask] - a) * f
  }
  clear() {
    this.buf.fill(0)
  }
  /** Whether the last block pushed was as good as silent. */
  quiet() {
    const at = (this.w - BLOCK) & this.mask
    for (let i = at; i < at + BLOCK; i++) { const x = this.buf[i]; if (x > HUSH || x < -HUSH) return false }
    return true
  }
}
/** Several seconds of memory. Emptied by forgetting how much was written, because filling megabytes takes longer than a block may. */
class LongLine extends Line {
  private n = 0
  override push(x: number) {
    super.push(x)
    if (this.n < this.buf.length) this.n++
  }
  override at(d: number): number {
    const x = this.w - 1 - d + this.buf.length, i = Math.floor(x), back = this.w - 1 + this.buf.length - i
    const a = back < this.n ? this.buf[i & this.mask] : 0, b = back <= this.n ? this.buf[(i + 1) & this.mask] : 0
    return a + (b - a) * (x - i)
  }
  override clear() {
    this.n = 0
  }
  /** Takes in one block of silence. Lines are written a block at a time, so it never reaches over the end. */
  skip() {
    this.buf.fill(0, this.w, this.w + BLOCK)
    this.w = (this.w + BLOCK) & this.mask
    this.n = Math.min(this.buf.length, this.n + BLOCK)
  }
}
/** For how many samples in a row a set of lines was fed silence. */
class Still {
  private n = Infinity
  private ran = 0
  private heard = 0
  /** Called with every block worked on, so that one nobody listened to counts as sound. */
  work() { this.ran++ }
  listen(quiet: boolean) {
    if (this.heard === this.ran) return
    this.n = quiet && this.heard === this.ran - 1 ? this.n + BLOCK : quiet ? BLOCK : 0
    this.heard = this.ran
  }
  rest() { this.n += BLOCK }
  clear() { this.n = Infinity; this.heard = this.ran }
  get samples() { return this.heard === this.ran ? this.n : 0 }
}

const C = { on: P('chorus.on'), rate: P('chorus.rate'), depth: P('chorus.depth'), mix: P('chorus.mix') }
export class Chorus implements Resting {
  private l: Line
  private r: Line
  private still = new Still()
  private ph = 0
  private rate: number
  constructor(rate: number) {
    this.rate = rate
    this.l = new Line(rate * 0.05)
    this.r = new Line(rate * 0.05)
  }
  clear() {
    if (this.still.samples === Infinity) return
    this.l.clear()
    this.r.clear()
    this.still.clear()
  }
  listen() {
    this.still.listen(this.l.quiet() && this.r.quiet())
  }
  calm() {
    return this.still.samples >= this.l.buf.length
  }
  rest(p: Params) {
    const inc = p.b[C.rate] / this.rate
    for (let i = 0; i < BLOCK; i++) { this.ph += inc; if (this.ph >= 1) this.ph -= 1 }
  }
  process(p: Params, inL: Buf, inR: Buf, outL: Buf, outR: Buf) {
    const m0 = p.a[C.on] * p.a[C.mix], m1 = wet(p, C.on, C.mix)
    const inc = p.b[C.rate] / this.rate
    const dep0 = p.a[C.depth] * p.a[C.depth] * 0.006 * this.rate, dDep = (p.b[C.depth] * p.b[C.depth] * 0.006 * this.rate - dep0) / BLOCK
    const base = 0.0115 * this.rate
    const off = m0 === 0 && m1 === 0
    this.still.work()
    for (let i = 0; i < BLOCK; i++) {
      this.l.push(inL[i])
      this.r.push(inR[i])
      this.ph += inc
      if (this.ph >= 1) this.ph -= 1
      if (off) {
        outL[i] = inL[i]; outR[i] = inR[i]
        continue
      }
      const t = this.ph, dep = dep0 + dDep * i
      const a = sin1(t), b = sin1(t + 1 / 3), c = sin1(t + 2 / 3)
      const wl = this.l.at(base + dep * (1 + a)) + this.r.at(base * 1.37 + dep * (1 + b)) * 0.6
      const wr = this.r.at(base * 1.11 + dep * (1 + c)) + this.l.at(base * 1.52 + dep * (1 - a)) * 0.6
      const m = m0 + ((m1 - m0) * i) / BLOCK
      outL[i] = inL[i] * (1 - m * 0.5) + wl * m * 0.62
      outR[i] = inR[i] * (1 - m * 0.5) + wr * m * 0.62
    }
  }
}

const E = { on: P('delay.on'), time: P('delay.time'), fb: P('delay.feedback'), sync: P('delay.sync'), tone: P('delay.tone'), mix: P('delay.mix') }
/** One bar at the slowest tempo is six seconds. */
const DELAY_MAX_S = 6.1
export class Delay implements Resting {
  private l: LongLine
  private r: LongLine
  private still = new Still()
  private d = -1
  private lp = new Float64Array(2)
  private hp = new Float64Array(2)
  private empty = true
  private rate: number
  constructor(rate: number) {
    this.rate = rate
    this.l = new LongLine(rate * DELAY_MAX_S)
    this.r = new LongLine(rate * DELAY_MAX_S)
  }
  clear() {
    this.l.clear()
    this.r.clear()
    this.lp.fill(0)
    this.hp.fill(0)
    this.empty = true
    this.still.clear()
  }
  listen() {
    this.still.listen(this.empty || (this.l.quiet() && this.r.quiet()))
  }
  calm(p: Params, bpm: number) {
    if ((p.a[E.on] === 0 && p.b[E.on] === 0) || this.empty) return true
    return this.still.samples > Math.max(this.d, Delay.seconds(p, bpm) * this.rate) + BLOCK && hushed(this.lp) && hushed(this.hp)
  }
  rest(p: Params, bpm: number) {
    const target = Delay.seconds(p, bpm) * this.rate, off = p.a[E.on] === 0 && p.b[E.on] === 0
    if (off && !this.empty) this.clear()
    if (off || this.d < 0) this.d = target
    if (off) return
    const slide = 1 - Math.exp(-1 / (0.09 * this.rate))
    if (this.d !== target) for (let i = 0; i < BLOCK; i++) this.d += (target - this.d) * slide
    if (this.empty) return
    this.l.skip()
    this.r.skip()
    this.still.rest()
  }
  /** Current target spacing in seconds. */
  static seconds(p: Params, bpm: number): number {
    let s = p.b[E.sync] > 0.5 ? (syncedSteps('delay.time', p.b[E.time]) * 15) / bpm : p.b[E.time]
    while (s > DELAY_MAX_S - 0.01) s *= 0.5
    return s
  }
  /** `keep` scales the feedback, so that echoes nobody plays into any more come to an end. */
  process(p: Params, bpm: number, keep: number, inL: Buf, inR: Buf, outL: Buf, outR: Buf) {
    const s0 = p.a[E.on], s1 = p.b[E.on], m0 = p.a[E.mix], m1 = p.b[E.mix]
    const target = Delay.seconds(p, bpm) * this.rate
    if (this.d < 0) this.d = target
    if (s0 === 0 && s1 === 0) {
      // Switched off, it forgets: old echoes must not come back when it is switched on again.
      if (!this.empty) this.clear()
      this.d = target
      outL.set(inL); outR.set(inR)
      return
    }
    this.empty = false
    this.still.work()
    const slide = 1 - Math.exp(-1 / (0.09 * this.rate))
    const fb = p.b[E.fb] * keep
    const tone = p.b[E.tone]
    const cl = 1 - Math.exp((-2 * Math.PI * Math.min(0.45 * this.rate, 900 * exp2(tone * 4.4))) / this.rate)
    const ch = 1 - Math.exp((-2 * Math.PI * (30 + 260 * Math.max(0, tone - 0.4))) / this.rate)
    let d = this.d, l0 = this.lp[0], l1 = this.lp[1], h0 = this.hp[0], h1 = this.hp[1]
    for (let i = 0; i < BLOCK; i++) {
      d += (target - d) * slide
      const a = this.l.at(d - 1), b = this.r.at(d - 1)
      l0 += (a - l0) * cl
      l1 += (b - l1) * cl
      h0 += (l0 - h0) * ch
      h1 += (l1 - h1) * ch
      const ya = l0 - h0, yb = l1 - h1
      const send = s0 + ((s1 - s0) * i) / BLOCK
      // Mono in on the left, crossing sides on every repeat.
      this.l.push(softClip(((inL[i] + inR[i]) * 0.5 * send + yb * fb) * 0.8) * 1.25)
      this.r.push(softClip(ya * (fb * 0.5 + 0.5) * 0.8) * 1.25)
      const m = m0 + ((m1 - m0) * i) / BLOCK
      outL[i] = inL[i] + ya * m * 1.3 * send
      outR[i] = inR[i] + yb * m * 1.3 * send
    }
    this.d = d
    this.lp[0] = l0; this.lp[1] = l1
    this.hp[0] = h0; this.hp[1] = h1
  }
}

const R = { on: P('reverb.on'), size: P('reverb.size'), damp: P('reverb.damp'), pre: P('reverb.pre'), mix: P('reverb.mix') }
const LINES = [1433, 1601, 1867, 2053, 2251, 2399, 2617, 2797] as const
const DIFF = [142, 107, 379, 277] as const
/** Eight modulated lines through a Householder matrix, fed by four all-pass diffusers. */
export class Reverb implements Resting {
  private lines: Line[]
  private diff: Line[]
  private pre: Line
  private still = new Still()
  /** The gains of the lines were not kept up while it rested. */
  private late = false
  private lp = new Float64Array(8)
  private y = new Float64Array(8)
  private scale: number
  private ph = 0
  private preD = 0
  private sizeNow = -1
  private rate: number
  constructor(rate: number) {
    this.rate = rate
    this.scale = rate / 48000
    this.lines = LINES.map((n) => new Line(n * this.scale * 1.9 + 64))
    this.diff = DIFF.map((n) => new Line(n * this.scale + 8))
    this.pre = new Line(rate * 0.22)
  }
  clear() {
    if (this.still.samples === Infinity) return
    for (const l of [...this.lines, ...this.diff, this.pre]) l.clear()
    this.lp.fill(0)
    this.still.clear()
  }
  listen() {
    let quiet = this.pre.quiet()
    for (let k = 0; k < 4 && quiet; k++) quiet = this.diff[k].quiet()
    for (let k = 0; k < 8 && quiet; k++) quiet = this.lines[k].quiet()
    this.still.listen(quiet)
  }
  calm() {
    return this.still.samples >= this.pre.buf.length && hushed(this.lp)
  }
  rest(p: Params) {
    const to = p.b[R.pre] * this.rate, inc = 0.43 / this.rate
    if (this.sizeNow < 0) { this.sizeNow = p.b[R.size]; this.preD = to }
    this.sizeNow += (p.b[R.size] - this.sizeNow) * 0.004
    if (this.preD !== to) for (let i = 0; i < BLOCK; i++) this.preD += (to - this.preD) * 0.0005
    for (let i = 0; i < BLOCK; i++) { this.ph += inc; if (this.ph >= 1) this.ph -= 1 }
    this.late = true
  }
  /** RT60 in seconds for a size setting. */
  static decay(size: number) {
    return 0.35 * exp2(size * 5.1)
  }
  process(p: Params, inL: Buf, inR: Buf, outL: Buf, outR: Buf) {
    const s0 = p.a[R.on], s1 = p.b[R.on], m0 = p.a[R.mix], m1 = p.b[R.mix]
    const size = p.b[R.size]
    // Switched off and empty, it has nothing to add. Its lines are the largest memory a part goes through in every block.
    if (s0 === 0 && s1 === 0) {
      if (this.calm()) {
        this.rest(p)
        outL.set(inL); outR.set(inR)
        return
      }
    }
    if (this.sizeNow < 0) {
      this.sizeNow = size
      this.preD = p.b[R.pre] * this.rate
    }
    const rt = Reverb.decay(size)
    const damp = p.b[R.damp]
    const cd = 1 - Math.exp((-2 * Math.PI * Math.min(0.45 * this.rate, 1200 * exp2((1 - damp) * 3.9))) / this.rate)
    const y = this.y, lp = this.lp, lines = this.lines
    const preTarget = p.b[R.pre] * this.rate
    const prev = this.sizeNow
    this.sizeNow += (size - prev) * 0.004
    const len = (0.8 + 1 * this.sizeNow) * this.scale
    const lenPrev = (0.8 + 1 * prev) * this.scale
    const g = this.gains, dg = this.turning
    if (this.late) for (let k = 0; k < 8; k++) this.settled[k] = 10 ** ((-3 * LINES[k] * lenPrev) / (Reverb.decay(p.a[R.size]) * this.rate))
    this.late = false
    this.still.work()
    for (let k = 0; k < 8; k++) {
      const to = 10 ** ((-3 * LINES[k] * len) / (rt * this.rate)), was = this.settled[k] || to
      g[k] = was
      dg[k] = (to - was) / BLOCK
      this.settled[k] = to
    }
    const inc = 0.43 / this.rate
    for (let i = 0; i < BLOCK; i++) {
      const send = s0 + ((s1 - s0) * i) / BLOCK
      this.pre.push((inL[i] + inR[i]) * 0.5 * send)
      this.preD += (preTarget - this.preD) * 0.0005
      let x = this.pre.at(this.preD)
      for (let k = 0; k < 4; k++) {
        const ln = this.diff[k]
        const z = ln.at(DIFF[k] * this.scale - 1)
        const w = x - z * 0.62
        ln.push(w)
        x = z + w * 0.62
      }
      this.ph += inc
      if (this.ph >= 1) this.ph -= 1
      const L = lenPrev + ((len - lenPrev) * i) / BLOCK
      let sum = 0
      for (let k = 0; k < 8; k++) {
        const mod = k & 1 ? 0 : (1 + sin1(this.ph + k * 0.125)) * 5
        const v = lines[k].at(LINES[k] * L + mod - 1)
        lp[k] += (v - lp[k]) * cd
        y[k] = lp[k] * (g[k] + dg[k] * i)
        sum += y[k]
      }
      sum *= 0.25
      for (let k = 0; k < 8; k++) lines[k].push(y[k] - sum + (k & 2 ? -x : x) * 0.42 + 1e-20)
      const m = m0 + ((m1 - m0) * i) / BLOCK
      const wl = y[0] - y[2] + y[4] - y[6], wr = y[1] - y[3] + y[5] - y[7]
      const dry = 1 - m * m * send * send * 0.75
      outL[i] = inL[i] * dry + wl * m * 0.9
      outR[i] = inR[i] * dry + wr * m * 0.9
    }
    // A part that plays on without it does not count for it.
    if (s0 === 0 && s1 === 0) this.listen()
  }
  /** Gain of each line at the start of the block, how it changes with every sample, and where it ends. */
  private gains = new Float64Array(8)
  private turning = new Float64Array(8)
  private settled = new Float64Array(8)
}

/**
 * Look-ahead limiter. The gain is the moving average of a sliding minimum over the same
 * window, and that window includes the sample being released, so the ceiling cannot be exceeded.
 */
export class Limiter {
  static readonly LOOKAHEAD = 96
  private n = Limiter.LOOKAHEAD
  private dl = new Float32Array(Limiter.LOOKAHEAD)
  private dr = new Float32Array(Limiter.LOOKAHEAD)
  private mins = new Float64Array(Limiter.LOOKAHEAD).fill(1)
  private sum = Limiter.LOOKAHEAD
  private i = 0
  private t = 0
  private qv = new Float64Array(Limiter.LOOKAHEAD + 3)
  private qt = new Float64Array(Limiter.LOOKAHEAD + 3)
  private head = 0
  private tail = 0
  private rel = 1
  private relC: number
  private ceiling: number
  /** Deepest reduction since last read, as a gain. */
  reduction = 1
  constructor(rate: number, ceiling = 0.891) {
    this.relC = 1 - Math.exp(-1 / (0.12 * rate))
    this.ceiling = ceiling
  }
  process(l: Buf, r: Buf, n: number) {
    const Q = this.qv.length
    for (let k = 0; k < n; k++) {
      let a = l[k], b = r[k]
      if (!(a > -64 && a < 64)) a = 0 // also catches NaN
      if (!(b > -64 && b < 64)) b = 0
      const pk = Math.max(Math.abs(a), Math.abs(b))
      const want = pk > this.ceiling ? this.ceiling / pk : 1
      this.rel = want < this.rel ? want : this.rel + (want - this.rel) * this.relC
      const g = this.rel
      while (this.head !== this.tail && this.qv[(this.tail + Q - 1) % Q] >= g) this.tail = (this.tail + Q - 1) % Q
      this.qv[this.tail] = g
      this.qt[this.tail] = this.t
      this.tail = (this.tail + 1) % Q
      if (this.qt[this.head] < this.t - this.n) this.head = (this.head + 1) % Q
      const m = this.qv[this.head]
      const i = this.i
      this.sum += m - this.mins[i]
      this.mins[i] = m
      const gain = Math.min(1, this.sum / this.n)
      if (gain < this.reduction) this.reduction = gain
      // The hard clamp only ever trims floating-point dust.
      const c = this.ceiling
      const ol = this.dl[i] * gain, or = this.dr[i] * gain
      this.dl[i] = a
      this.dr[i] = b
      l[k] = ol > c ? c : ol < -c ? -c : ol
      r[k] = or > c ? c : or < -c ? -c : or
      this.i = (i + 1) % this.n
      this.t++
    }
  }
}
