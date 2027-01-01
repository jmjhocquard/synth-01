/** Per-voice sound modules. State lives in flat arrays indexed by voice; process() never allocates. */
import { mustParam } from '../spec/instrument.ts'
import { BLOCK, C4_HZ, MAX_VOICES, Rng, exp2, sin1, tanApprox } from './math.ts'
import { FRAMES, type MipTable, mipFor, sawTable, triTable, wavetable } from './tables.ts'

export type Buf = Float32Array
/** Smoothed parameters at the start (`a`) and end (`b`) of the current block. */
export interface Params {
  a: Float32Array
  b: Float32Array
}
const P = (id: string) => mustParam(id).index
const V = MAX_VOICES

const read = (t: Buf, size: number, phase: number) => {
  const x = phase * size
  const i = x | 0
  const a = t[i]
  return a + (t[i + 1] - a) * (x - i)
}

/**
 * Hides the joint when a sound changes shape at once, as a selector does. The new shape starts where the
 * old one was heading, and the difference fades within a few milliseconds.
 */
class Joint {
  private d = new Float64Array(V)
  private last = new Float64Array(V)
  private slope = new Float64Array(V)
  private k: number
  constructor(rate: number) {
    this.k = Math.exp(-1 / (0.002 * rate))
  }
  reset(v: number) {
    this.d[v] = this.last[v] = this.slope[v] = 0
  }
  process(v: number, changed: boolean, out: Buf) {
    let d = this.d[v]
    if (changed) d = this.last[v] + this.slope[v] - out[0]
    if (d !== 0) {
      for (let i = 0; i < BLOCK; i++) {
        out[i] += d
        d *= this.k
      }
      this.d[v] = Math.abs(d) < 1e-7 ? 0 : d
    }
    this.last[v] = out[BLOCK - 1]
    this.slope[v] = out[BLOCK - 1] - out[BLOCK - 2]
  }
}

/**
 * Band-limits the corners a hard sync leaves in a wave. A corner between two samples is described by the jump in
 * value and in slope; each is replaced by its low-passed shape over sixteen samples. Costs eight samples of delay.
 */
const HALF = 8, FINE = 128
const corners = (() => {
  const n = HALF * 2 * FINE, step = new Float64Array(n + 1), ramp = new Float64Array(n + 1)
  const sinc = (i: number) => {
    const t = i / FINE - HALF, w = i / n
    const x = Math.PI * t * 0.92
    return (Math.abs(x) < 1e-9 ? 1 : Math.sin(x) / x) * (0.42 - 0.5 * Math.cos(2 * Math.PI * w) + 0.08 * Math.cos(4 * Math.PI * w))
  }
  for (let i = 1; i <= n; i++) step[i] = step[i - 1] + (sinc(i - 1) + sinc(i)) / 2
  for (let i = 0; i <= n; i++) step[i] /= step[n]
  for (let i = 0; i <= n; i++) if (i >= n / 2) step[i] -= i === n / 2 ? 0.5 : 1
  for (let i = 1; i <= n; i++) {
    // The jump at the centre sits between two entries: integrate each side with its own value.
    const a = step[i - 1] + (i - 1 === n / 2 ? -0.5 : 0), b = step[i] + (i === n / 2 ? 0.5 : 0)
    ramp[i] = ramp[i - 1] + (a + b) / 2 / FINE
  }
  step[n / 2] = -0.5
  return { step, ramp }
})()
class Corners {
  private ring = new Float64Array(V * HALF * 2)
  private at = new Uint8Array(V)
  reset(v: number) {
    this.ring.fill(0, v * HALF * 2, (v + 1) * HALF * 2)
  }
  /** A corner that happened `d` samples ago, 0 to 1. */
  add(v: number, d: number, jump: number, slope: number) {
    const o = v * HALF * 2, at = this.at[v], { step, ramp } = corners
    for (let j = 0; j < HALF * 2; j++) {
      const x = (d + j) * FINE, i = Math.min(HALF * 2 * FINE - 1, x | 0), f = x - i
      // Just before the corner the table holds the value after it, so read that cell from its left end.
      const s1 = i + 1 === HALF * FINE ? 0.5 : step[i + 1]
      this.ring[o + ((at + j + HALF) & 15)] += jump * (step[i] + (s1 - step[i]) * f) + slope * (ramp[i] + (ramp[i + 1] - ramp[i]) * f)
    }
  }
  /** Takes the newest sample and returns the finished one from eight samples ago. */
  push(v: number, y: number): number {
    const o = v * HALF * 2, at = this.at[v], done = o + ((at + HALF) & 15)
    this.ring[o + at] += y
    const out = this.ring[done]
    this.ring[done] = 0
    this.at[v] = (at + 1) & 15
    return out
  }
}

const A = {
  wave: P('oscA.wave'), oct: P('oscA.octave'), tune: P('oscA.tune'), fine: P('oscA.fine'),
  width: P('oscA.width'), pwm: P('oscA.pwm'), fm: P('oscA.fm'), sub: P('oscA.sub'),
}
const tuning = (p: Float32Array, oct: number, tune: number, fine: number) => p[oct] - 2 + p[tune] / 12 + p[fine] / 1200

/** Peak of the modulation, held between blocks. Choosing a table per block from that block alone would switch it hundreds of times a second. */
const heldPeak = (was: number, fm: Buf) => {
  let peak = was * 0.9995
  for (let i = 0; i < BLOCK; i++) { const x = fm[i] < 0 ? -fm[i] : fm[i]; if (x > peak) peak = x }
  return peak
}
/** Distance in phase over which a slope is measured. */
const NEAR = 1 / 1024
const wrap = (x: number) => x - Math.floor(x)

export class OscA {
  /** Octaves for the tuning of the project. */
  concert = 0
  private ph = new Float64Array(V)
  private cycle = new Int32Array(V)
  private lastSync = new Float32Array(V)
  private fmPeak = new Float64Array(V)
  private wasSynced = new Uint8Array(V)
  private corners = new Corners()
  private joint: Joint
  private subJoint: Joint
  private rate: number
  constructor(rate: number) {
    this.rate = rate
    this.joint = new Joint(rate)
    this.subJoint = new Joint(rate)
  }
  reset(v: number) {
    // Free-running phase between notes keeps chords from sounding stamped out.
    this.lastSync[v] = 0
    this.fmPeak[v] = 0
    this.corners.reset(v)
    this.joint.reset(v)
    this.subJoint.reset(v)
  }
  seed(v: number, phase: number) {
    this.ph[v] = phase
  }
  /** `sync` is null when nothing is plugged into SYNC. */
  process(v: number, p: Params, pitch: Buf, fm: Buf, pwm: Buf, sync: Buf | null, sub: Buf, out: Buf) {
    const { a, b } = p
    const wave = b[A.wave] | 0
    const tn = tuning(b, A.oct, A.tune, A.fine) + this.concert
    const base = C4_HZ / this.rate
    const fmAmt = b[A.fm] * b[A.fm] * 8
    const peak = (this.fmPeak[v] = fmAmt > 0 ? heldPeak(this.fmPeak[v], fm) : 0)
    const f0 = exp2(pitch[0] + tn) * base * this.rate
    const table: MipTable = wave === 1 ? triTable() : sawTable()
    const size = table.size
    const t = table.mips[mipFor(table, f0 * (1 + fmAmt * peak), this.rate)]
    const saw = sawTable()
    const subMode = b[A.sub] | 0
    const subT = saw.mips[mipFor(saw, f0 * (subMode === 2 ? 0.25 : 0.5), this.rate)]
    const w0 = a[A.width], dw = (b[A.width] - w0) / BLOCK
    const pw = b[A.pwm] * 0.45
    let ph = this.ph[v], cyc = this.cycle[v], ls = this.lastSync[v]
    let pp = pitch[0], inc0 = exp2(pp + tn) * base
    for (let i = 0; i < BLOCK; i++) {
      if (pitch[i] !== pp) {
        pp = pitch[i]
        inc0 = exp2(pp + tn) * base
      }
      let inc = inc0 * (1 + fmAmt * fm[i])
      if (inc > 0.49) inc = 0.49
      else if (inc < -0.49) inc = -0.49
      ph += inc
      if (ph >= 1) { ph -= 1; cyc = (cyc + 1) & 3 } else if (ph < 0) { ph += 1; cyc = (cyc + 3) & 3 }
      let w = w0 + dw * i + pwm[i] * pw
      w = w < 0.03 ? 0.03 : w > 0.97 ? 0.97 : w
      if (sync) {
        const s = sync[i]
        if (s > 0 && ls <= 0) {
          // The wave starts over at the exact zero crossing, a fraction `d` of a sample ago.
          const d = Math.min(0.9999, s / (s - ls)), q = wrap(ph - inc * d)
          const was = value(t, size, wave, q, w), is = value(t, size, wave, 0, w)
          const fall = was - value(t, size, wave, wrap(q - NEAR), w), rise = value(t, size, wave, NEAR, w) - is
          this.corners.add(v, d, is - was, ((rise - fall) / NEAR) * inc)
          ph = wrap(inc * d)
          cyc = 0
        }
        ls = s
        out[i] = this.corners.push(v, value(t, size, wave, ph, w))
      }
      // A store for each wave, and not one of whichever value: where a call and a sum meet in one place, a browser wraps both in an object, for every sample.
      else if (wave === 0) out[i] = sin1(ph)
      else if (wave !== 3) out[i] = read(t, size, ph)
      else { const q = ph - 1 + w; out[i] = (read(t, size, ph) - read(t, size, q < 0 ? q + 1 : q)) * 0.8 }
      const sp = subMode === 2 ? (cyc + ph) * 0.25 : ((cyc & 1) + ph) * 0.5
      if (subMode === 0) sub[i] = sin1(sp)
      else sub[i] = (read(subT, size, sp < 0.5 ? sp + 0.5 : sp - 0.5) - read(subT, size, sp)) * 0.7
    }
    this.ph[v] = ph
    this.cycle[v] = cyc
    this.lastSync[v] = ls
    const synced = sync ? 1 : 0
    this.joint.process(v, a[A.wave] !== b[A.wave] || synced !== this.wasSynced[v], out)
    this.wasSynced[v] = synced
    this.subJoint.process(v, a[A.sub] !== b[A.sub], sub)
  }
}
function value(t: Buf, size: number, wave: number, ph: number, w: number): number {
  if (wave === 0) return sin1(ph)
  if (wave === 3) {
    let q = ph - 1 + w
    if (q < 0) q += 1
    return (read(t, size, ph) - read(t, size, q)) * 0.8
  }
  return read(t, size, ph)
}

const B = {
  table: P('oscB.table'), oct: P('oscB.octave'), tune: P('oscB.tune'), fine: P('oscB.fine'),
  pos: P('oscB.position'), scan: P('oscB.scan'), fm: P('oscB.fm'), sync: P('oscB.sync'),
}
export class OscB {
  /** Octaves for the tuning of the project. */
  concert = 0
  private ph = new Float64Array(V)
  private master = new Float64Array(V)
  private fmPeak = new Float64Array(V)
  private corners = new Corners()
  private joint: Joint
  private rate: number
  constructor(rate: number) {
    this.rate = rate
    this.joint = new Joint(rate)
  }
  reset(v: number) {
    this.fmPeak[v] = 0
    this.corners.reset(v)
    this.joint.reset(v)
  }
  seed(v: number, phase: number) {
    this.ph[v] = phase
    this.master[v] = 0
  }
  process(v: number, p: Params, pitch: Buf, fm: Buf, scan: Buf, out: Buf) {
    const { a, b } = p
    const bank = wavetable(b[B.table] | 0)
    const tn = tuning(b, B.oct, B.tune, B.fine) + this.concert
    const base = C4_HZ / this.rate
    const fmAmt = b[B.fm] * b[B.fm] * 8
    const peak = (this.fmPeak[v] = fmAmt > 0 ? heldPeak(this.fmPeak[v], fm) : 0)
    const m = mipFor(bank[0], exp2(pitch[0] + tn) * C4_HZ * (1 + fmAmt * peak), this.rate)
    const size = bank[0].size
    const p0 = a[B.pos], dp = (b[B.pos] - p0) / BLOCK, sc = b[B.scan]
    const sync = b[B.sync] > 0.5
    const mtn = sync ? tuning(b, A.oct, A.tune, A.fine) + this.concert : 0
    let ph = this.ph[v], ms = this.master[v]
    let pp = pitch[0], inc0 = exp2(pp + tn) * base, minc = sync ? exp2(pp + mtn) * base : 0
    for (let i = 0; i < BLOCK; i++) {
      if (pitch[i] !== pp) {
        pp = pitch[i]
        inc0 = exp2(pp + tn) * base
        if (sync) minc = exp2(pp + mtn) * base
      }
      let inc = inc0 * (1 + fmAmt * fm[i])
      if (inc > 0.49) inc = 0.49
      else if (inc < -0.49) inc = -0.49
      ph += inc
      if (ph >= 1) ph -= 1
      else if (ph < 0) ph += 1
      let x = p0 + dp * i + scan[i] * sc
      x = (x < 0 ? 0 : x > 1 ? 1 : x) * (FRAMES - 1)
      const fi = x >= FRAMES - 1 ? FRAMES - 2 : x | 0
      const fr = x - fi
      const t0 = bank[fi].mips[m], t1 = bank[fi + 1].mips[m]
      if (sync) {
        ms += minc
        if (ms >= 1) {
          ms -= 1
          const d = Math.min(0.9999, ms / minc), q = wrap(ph - inc * d)
          const was = blend(t0, t1, size, q, fr), is = blend(t0, t1, size, 0, fr)
          const fall = was - blend(t0, t1, size, wrap(q - NEAR), fr), rise = blend(t0, t1, size, NEAR, fr) - is
          this.corners.add(v, d, is - was, ((rise - fall) / NEAR) * inc)
          ph = wrap(inc * d)
        }
        out[i] = this.corners.push(v, blend(t0, t1, size, ph, fr))
      } else out[i] = blend(t0, t1, size, ph, fr)
    }
    this.ph[v] = ph
    this.master[v] = ms
    this.joint.process(v, a[B.table] !== b[B.table] || a[B.sync] !== b[B.sync], out)
  }
}
const blend = (t0: Buf, t1: Buf, size: number, ph: number, f: number) => {
  const y = read(t0, size, ph)
  return y + (read(t1, size, ph) - y) * f
}

const N = { color: P('noise.color'), slew: P('noise.slew') }
export class Noise {
  private rng: Rng[]
  private s = new Float64Array(V * 7)
  private held = new Float32Array(V)
  private shown = new Float32Array(V)
  private lastTrig = new Float32Array(V)
  private rate: number
  /** White noise spreads over the whole band, so at 96 kHz it takes more to sound as loud. */
  private white: number
  constructor(rate: number, seed: number) {
    this.rate = rate
    this.white = 0.6 * Math.sqrt(rate / 48000)
    this.rng = Array.from({ length: V }, (_, v) => new Rng(seed * 7919 + v * 104729 + 1))
  }
  /** Voices that sound keep their filters and held value, so starting the song under a held note is not heard as a step. */
  reseed(seed: number, sounding: ArrayLike<number>) {
    this.rng.forEach((r, v) => {
      r.reseed(seed * 7919 + v * 104729 + 1)
      if (sounding[v]) return
      this.s.fill(0, v * 7, v * 7 + 7)
      this.held[v] = this.lastTrig[v] = 0
    })
  }
  process(v: number, p: Params, input: Buf | null, trig: Buf, hold: Buf, out: Buf) {
    const color = p.b[N.color] | 0
    const r = this.rng[v], s = this.s, o = v * 7
    for (let i = 0; i < BLOCK; i++) {
      const w = r.bi()
      if (color === 0) out[i] = w * this.white
      else if (color === 1) {
        // Paul Kellet's refined pink filter, +/-0.05 dB above 9 Hz.
        s[o] = 0.99886 * s[o] + w * 0.0555179
        s[o + 1] = 0.99332 * s[o + 1] + w * 0.0750759
        s[o + 2] = 0.969 * s[o + 2] + w * 0.153852
        s[o + 3] = 0.8665 * s[o + 3] + w * 0.3104856
        s[o + 4] = 0.55 * s[o + 4] + w * 0.5329522
        s[o + 5] = -0.7616 * s[o + 5] - w * 0.016898
        out[i] = (s[o] + s[o + 1] + s[o + 2] + s[o + 3] + s[o + 4] + s[o + 5] + s[o + 6] + w * 0.5362) * 0.16
        s[o + 6] = w * 0.115926
      } else {
        s[o] = (s[o] + 0.02 * w) / 1.02
        out[i] = s[o] * 5
      }
    }
    const src = input ?? out
    const sl = p.b[N.slew], up = input ? 1 : color === 0 ? 0.96 / this.white : 1.6
    const c = sl <= 0 ? 1 : 1 - Math.exp(-1 / (sl * sl * 0.3 * this.rate))
    let h = this.held[v], y = this.shown[v], lt = this.lastTrig[v]
    for (let i = 0; i < BLOCK; i++) {
      if (trig[i] > 0.5 && lt <= 0.5) h = Math.max(-1, Math.min(1, src[i] * up))
      lt = trig[i]
      y += (h - y) * c
      hold[i] = y
    }
    this.held[v] = h
    this.shown[v] = y
    this.lastTrig[v] = lt
  }
}

/** Mono audio held in memory. `slices` turns it into a one-hit-per-key kit. */
export interface SampleData {
  data: Float32Array
  rate: number
  /** Pitch of the recording in octaves from C4. */
  root: number
  slices?: readonly number[]
}
const cubic = (d: Buf, x: number, n: number) => {
  const i = Math.floor(x), f = x - i
  const y0 = i > 0 ? d[i - 1] : 0, y1 = i >= 0 && i < n ? d[i] : 0
  const y2 = i + 1 < n ? d[i + 1] : 0, y3 = i + 2 < n ? d[i + 2] : 0
  const c = (y2 - y0) * 0.5, e = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3, g = (y3 - y0) * 0.5 + (y1 - y2) * 1.5
  return ((g * f + e) * f + c) * f + y1
}

const S = { tune: P('sampler.tune'), mode: P('sampler.mode'), start: P('sampler.start'), len: P('sampler.length'), level: P('sampler.level') }
export class Sampler {
  /** Octaves for the tuning of the project. */
  concert = 0
  private pos = new Float64Array(V)
  private from = new Float64Array(V)
  private to = new Float64Array(V)
  private dir = new Float64Array(V)
  private on = new Uint8Array(V)
  private sliced = new Uint8Array(V)
  private lastGate = new Float32Array(V)
  /** What is left of a sound cut off by the next one, fading over 2 ms. */
  private rest = new Float64Array(V)
  private lastOut = new Float64Array(V)
  private restC: number
  private rate: number
  constructor(rate: number) {
    this.rate = rate
    this.restC = Math.exp(-1 / (0.002 * rate))
  }
  reset(v: number) {
    this.on[v] = 0
    this.lastGate[v] = 0
    this.rest[v] = this.lastOut[v] = 0
  }
  process(v: number, p: Params, smp: SampleData | null, pitch: Buf, gate: Buf, startCv: Buf, out: Buf) {
    const { a, b } = p
    if (!smp || smp.data.length < 8) {
      out.fill(0)
      this.lastGate[v] = gate[BLOCK - 1]
      return
    }
    const d = smp.data, n = d.length
    const mode = b[S.mode] | 0
    const l0 = a[S.level], dl = (b[S.level] - l0) / BLOCK
    let lg = this.lastGate[v], pos = this.pos[v]
    let pp = Number.NaN, step = 0, rest = this.rest[v], lo0 = this.lastOut[v]
    for (let i = 0; i < BLOCK; i++) {
      let cut = false
      if (gate[i] > 0.5 && lg <= 0.5) {
        let lo = 0, hi = n
        this.sliced[v] = smp.slices ? 1 : 0
        if (smp.slices) {
          const k = (((Math.round(pitch[i] * 12) % 12) + 12) % 12) % smp.slices.length
          lo = smp.slices[k]
          hi = smp.slices[k + 1] ?? n
        }
        const st = Math.max(0, Math.min(0.99, b[S.start] + startCv[i]))
        const from = lo + (hi - lo) * st
        this.from[v] = from
        this.to[v] = Math.min(hi, from + Math.max(16, (hi - lo) * b[S.len]))
        this.dir[v] = mode === 3 ? -1 : 1
        pos = mode === 3 ? this.to[v] - 1 : from
        cut = this.on[v] === 1
        this.on[v] = 1
        pp = Number.NaN
      }
      lg = gate[i]
      if (!this.on[v]) {
        out[i] = lo0 = rest
        rest *= this.restC
        continue
      }
      if (pitch[i] !== pp) {
        pp = pitch[i]
        step = (exp2((this.sliced[v] ? 0 : pp - smp.root + this.concert) + b[S.tune] / 12) * smp.rate) / this.rate
      }
      const from = this.from[v], to = this.to[v], span = to - from
      // Fades a millisecond at the edges, or crossfades across the loop seam.
      const fade = Math.min(span * 0.25, mode === 1 ? 2048 : 64)
      let y: number
      if (mode === 1) {
        y = cubic(d, pos, n)
        const left = to - pos
        if (left < fade) {
          const k = left / fade
          y = y * Math.sqrt(k) + cubic(d, from + fade - left, n) * Math.sqrt(1 - k)
        }
      } else {
        const edge = mode === 2 ? fade : Math.min(pos - from + 1, to - pos)
        y = cubic(d, pos, n) * (edge < fade ? Math.max(0, edge / fade) : 1)
      }
      y *= l0 + dl * i
      if (cut) rest = lo0 - y
      out[i] = lo0 = y + rest
      rest *= this.restC
      pos += step * this.dir[v]
      if (mode === 1) {
        if (pos >= to) pos = from + fade + ((pos - to) % Math.max(1, span - fade))
      } else if (mode === 2) {
        if (pos >= to) { this.dir[v] = -1; pos = to - (pos - to) - 1 } else if (pos < from) { this.dir[v] = 1; pos = from + (from - pos) }
        if (pos < from || pos > to) pos = from
      } else if (pos >= to || pos < from) this.on[v] = 0
    }
    this.rest[v] = Math.abs(rest) < 1e-7 ? 0 : rest
    this.lastOut[v] = lo0
    this.pos[v] = pos
    this.lastGate[v] = lg
  }
}

const G = {
  pos: P('grains.position'), size: P('grains.size'), den: P('grains.density'),
  spray: P('grains.spray'), tune: P('grains.tune'), scatter: P('grains.scatter'),
}
const MAX_GRAINS = 16
export class Grains {
  /** Octaves for the tuning of the project. */
  concert = 0
  private at = new Float64Array(V * MAX_GRAINS)
  private step = new Float64Array(V * MAX_GRAINS)
  private age = new Float64Array(V * MAX_GRAINS)
  private life = new Float64Array(V * MAX_GRAINS)
  private wait = new Float64Array(V)
  /** The level each voice had last, which changes with size and density. */
  private gain = new Float64Array(V)
  private rng: Rng[]
  private rate: number
  constructor(rate: number, seed: number) {
    this.rate = rate
    this.rng = Array.from({ length: V }, (_, v) => new Rng(seed * 6151 + v * 7907 + 3))
  }
  reseed(seed: number) {
    this.rng.forEach((r, v) => { r.reseed(seed * 6151 + v * 7907 + 3) })
  }
  reset(v: number) {
    this.life.fill(0, v * MAX_GRAINS, (v + 1) * MAX_GRAINS)
    this.wait[v] = this.gain[v] = 0
  }
  process(v: number, p: Params, smp: SampleData | null, pitch: Buf, posCv: Buf, out: Buf) {
    out.fill(0)
    if (!smp || smp.data.length < 8) return
    const { b } = p
    const d = smp.data, n = d.length, r = this.rng[v], o = v * MAX_GRAINS
    const size = b[G.size], den = b[G.den]
    let w = this.wait[v]
    while (w < BLOCK) {
      const i = Math.max(0, w | 0)
      for (let g = o; g < o + MAX_GRAINS; g++) {
        if (this.life[g] > 0) continue
        const centre = b[G.pos] + posCv[i] + r.bi() * b[G.spray] * 0.5
        this.step[g] = (exp2(pitch[i] - smp.root + this.concert + b[G.tune] / 12 + r.bi() * b[G.scatter]) * smp.rate) / this.rate
        this.life[g] = Math.max(64, size * this.rate)
        // Spray folds back at the ends, and the travel stops where a whole grain still fits.
        const turn = Math.abs(centre) % 2, spot = turn > 1 ? 2 - turn : turn
        this.at[g] = spot * Math.max(0, n - 1 - this.life[g] * this.step[g])
        this.age[g] = -i
        break
      }
      w += Math.max(1, (this.rate / den) * (0.6 + 0.8 * r.next()))
    }
    this.wait[v] = w - BLOCK
    const gain = 0.9 / Math.sqrt(Math.max(1, size * den * 0.6)), g0 = this.gain[v] || gain, dg = (gain - g0) / BLOCK
    this.gain[v] = gain
    for (let g = o; g < o + MAX_GRAINS; g++) {
      const life = this.life[g]
      if (life <= 0) continue
      let age = this.age[g], at = this.at[g]
      const st = this.step[g]
      for (let i = 0; i < BLOCK; i++, age++) {
        if (age < 0) continue
        if (age >= life) break
        const win = sin1((age / life) * 0.5)
        out[i] += cubic(d, at, n) * win * win * (g0 + dg * i)
        at += st
        if (at >= n) at -= n
      }
      this.at[g] = at
      this.age[g] = age
      if (age >= life) this.life[g] = 0
    }
  }
}

const F = { cut: P('filter.cutoff'), mode: P('filter.mode'), res: P('filter.res'), env: P('filter.env'), track: P('filter.track'), drive: P('filter.drive') }
/** Integral of softClip. */
const AREA3 = 0.5 + (4 / 3) * Math.log(12)
const clipArea = (x: number) => (x > 3 ? AREA3 + x - 3 : x < -3 ? AREA3 - x - 3 : (x * x) / 18 + (4 / 3) * Math.log(3 + x * x))
/** Two cascaded trapezoidal state-variable stages (Zavalishin / Simper) with saturating integrators. */
export class Filter {
  private s = new Float64Array(V * 4)
  private x1 = new Float64Array(V)
  private joint: Joint
  private rate: number
  constructor(rate: number) {
    this.rate = rate
    this.joint = new Joint(rate)
  }
  reset(v: number) {
    this.s.fill(0, v * 4, v * 4 + 4)
    this.x1[v] = 0
    this.joint.reset(v)
  }
  /** `up0` and `up1`: octaves on top of the cutoff, at the two ends of the block. */
  process(v: number, p: Params, input: Buf, env: Buf, cv: Buf, pitch: Buf, out: Buf, up0 = 0, up1 = 0) {
    const { a, b } = p
    const mode = b[F.mode] | 0
    const s = this.s, o = v * 4
    const c0 = Math.log2(a[F.cut] / 440) + up0, dc = (Math.log2(b[F.cut] / 440) + up1 - c0) / BLOCK
    const ea = b[F.env] * 6, tr = b[F.track]
    const res = b[F.res]
    // Turned by hand, the drive glides inside the block as well, or every block would begin with a small step: a crackle.
    const d0 = a[F.drive], d1 = b[F.drive]
    let pre = 1 + d0 * d0 * 9, post = 1 / (1 + d0 * d0 * 3.2)
    const dPre = (1 + d1 * d1 * 9 - pre) / BLOCK, dPost = (1 / (1 + d1 * d1 * 3.2) - post) / BLOCK
    // Resonance reaches slightly negative damping: the saturating state then settles into a sine.
    const four = mode === 0
    const q = 1 - (1 - res) * (1 - res)
    const k2 = (four ? 0.765 : Math.SQRT2) * (1 - q) - 0.02 * res * res * res * res
    const k1 = 1.848
    // Halfway between constant peak and constant skirt, so narrow bands neither vanish nor roar.
    const band = Math.sqrt(k2 > 0.08 ? k2 : 0.08)
    const wMax = 0.46
    let a1 = s[o], a2 = s[o + 1], b1 = s[o + 2], b2 = s[o + 3]
    const changed = (a[F.mode] | 0) !== mode
    if (changed && four) {
      // The first stage was asleep: start it settled on the present input.
      a1 = 0
      a2 = input[0] * pre
    }
    // The clipper fades in over the first twentieth of the dial, so leaving zero makes no step.
    let amount = d0 > 0.05 ? 1 : d0 * 20
    const dAmount = ((d1 > 0.05 ? 1 : d1 * 20) - amount) / BLOCK
    let x1 = this.x1[v], F1 = clipArea(x1)
    for (let i = 0; i < BLOCK; i++) {
      let w = (440 / this.rate) * exp2(c0 + dc * i + env[i] * ea + cv[i] * 5 + (pitch[i] - 0.75) * tr)
      w = w > wMax ? wMax : w < 0.0002 ? 0.0002 : w
      const g = tanApprox(w * Math.PI)
      let x = input[i] * pre + 1e-9
      if (amount > 0 || dAmount > 0) {
        // First-order antiderivative anti-aliasing, as in the DRIVE effect.
        const u = x * 0.7, F2 = clipArea(u), du = u - x1
        let y = (F2 - F1) / du
        // softClip, written out: it is needed so rarely that a browser leaves it a call, and then wraps `y` in an object for every sample.
        if (du < 1e-5 && du > -1e-5) { const m = (u + x1) * 0.5, m2 = m * m; y = m > 3 ? 1 : m < -3 ? -1 : (m * (27 + m2)) / (27 + 9 * m2) }
        x += (y * 1.43 - x) * amount
        x1 = u
        F1 = F2
      }
      if (four) {
        const h = 1 / (1 + g * (g + k1))
        const v3 = x - a2, v1 = h * a1 + g * h * v3, v2 = a2 + g * v1
        a1 = 2 * v1 - a1
        a2 = 2 * v2 - a2
        x = v2
      }
      const h = 1 / (1 + g * (g + k2))
      const v3 = x - b2
      let v1 = h * b1 + g * h * v3
      // Keeps the ringing state finite without touching ordinary levels.
      if (v1 > 1.5 || v1 < -1.5) { const m = v1 / 1.5, m2 = m * m; v1 = 1.5 * (m > 3 ? 1 : m < -3 ? -1 : (m * (27 + m2)) / (27 + 9 * m2)) }
      const v2 = b2 + g * v1
      b1 = 2 * v1 - b1
      b2 = 2 * v2 - b2
      let y: number
      switch (mode) {
        case 2: y = v1 * band; break
        case 3: y = x - k2 * v1 - v2; break
        case 4: y = x - k2 * v1; break
        default: y = v2
      }
      out[i] = y * post
      pre += dPre
      post += dPost
      amount += dAmount
    }
    if (!Number.isFinite(b1 + b2 + a1 + a2)) {
      a1 = a2 = b1 = b2 = 0
      out.fill(0)
    }
    this.x1[v] = x1
    s[o] = a1; s[o + 1] = a2; s[o + 2] = b1; s[o + 3] = b2
    this.joint.process(v, changed, out)
  }
}

/** Analog-style ADSR. Attack aims past full level so it arrives with a natural curve, then snaps to 1. */
export class Env {
  private level = new Float64Array(V)
  private stage = new Uint8Array(V) // 0 idle, 1 attack, 2 decay/sustain, 3 release
  private last = new Float32Array(V)
  private ia: number
  private id: number
  private is: number
  private ir: number
  private rate: number
  constructor(rate: number, module: string) {
    this.rate = rate
    this.ia = P(`${module}.attack`)
    this.id = P(`${module}.decay`)
    this.is = P(`${module}.sustain`)
    this.ir = P(`${module}.release`)
  }
  reset(v: number) {
    this.level[v] = 0
    this.stage[v] = 0
    this.last[v] = 0
  }
  idle(v: number) {
    return this.stage[v] === 0
  }
  process(v: number, p: Params, gate: Buf, out: Buf) {
    const { b } = p
    const sus = b[this.is]
    const ca = 1 - Math.exp(-1.4663 / (b[this.ia] * this.rate)) // ln(1.3 / 0.3)
    const cd = 1 - Math.exp(-4.6052 / (b[this.id] * this.rate)) // 1% of the way left at T
    const cr = 1 - Math.exp(-4.6052 / (b[this.ir] * this.rate))
    let y = this.level[v], st = this.stage[v], lg = this.last[v]
    for (let i = 0; i < BLOCK; i++) {
      const g = gate[i]
      if (g > 0.5) {
        if (lg <= 0.5) st = 1
      } else if (st === 1 || st === 2) st = 3
      lg = g
      if (st === 1) {
        y += (1.3 - y) * ca
        if (y >= 1) { y = 1; st = 2 }
      } else if (st === 2) y += (sus - y) * cd
      else if (st === 3) {
        y -= y * cr
        if (y < 1e-5) { y = 0; st = 0 }
      }
      out[i] = y
    }
    this.level[v] = y
    this.stage[v] = st
    this.last[v] = lg
  }
}
