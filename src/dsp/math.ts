/** Block size of the kernel. Feedback cables are delayed by exactly one block (0.67 ms at 48 kHz). */
export const BLOCK = 32
export const MAX_VOICES = 8
export const C4_HZ = 261.6255653005986

const SIN_SIZE = 4096
const SIN_MASK = SIN_SIZE - 1
const SIN = new Float32Array(SIN_SIZE + 1)
for (let i = 0; i <= SIN_SIZE; i++) SIN[i] = Math.sin((i / SIN_SIZE) * Math.PI * 2)

/** Sine of a phase in cycles. Any finite phase. */
export function sin1(phase: number): number {
  const x = (phase - Math.floor(phase)) * SIN_SIZE
  const i = x | 0
  const a = SIN[i & SIN_MASK]
  return a + (SIN[(i & SIN_MASK) + 1] - a) * (x - i)
}

const EXP_SIZE = 2048
const EXP = new Float64Array(EXP_SIZE + 1)
for (let i = 0; i <= EXP_SIZE; i++) EXP[i] = 2 ** (i / EXP_SIZE)
const POW2 = new Float64Array(65)
for (let i = 0; i < 65; i++) POW2[i] = 2 ** (i - 32)

/** 2^x for |x| <= 32, relative error below 2e-8. */
export function exp2(x: number): number {
  const c = x < -32 ? -32 : x > 31.999 ? 31.999 : x
  const f = Math.floor(c)
  const t = (c - f) * EXP_SIZE
  const i = t | 0
  const a = EXP[i]
  return (a + (EXP[i + 1] - a) * (t - i)) * POW2[f + 32]
}

/** tan(x) on [0, 1.45], good to 0.1% where filters live. */
export function tanApprox(x: number): number {
  const x2 = x * x
  return (x * (10395 - 1260 * x2 + 21 * x2 * x2)) / (10395 - 4725 * x2 + 210 * x2 * x2 - x2 * x2 * x2)
}

/** Smooth saturator: exact slope 1 at zero, monotonic, bounded to [-1, 1]. */
export function softClip(x: number): number {
  if (x > 3) return 1
  if (x < -3) return -1
  const x2 = x * x
  return (x * (27 + x2)) / (27 + 9 * x2)
}

/** Small deterministic generator. Audio must render identically for identical projects. */
export class Rng {
  private s: number
  constructor(seed: number) {
    this.s = seed | 0 || 0x9e3779b9
  }
  reseed(seed: number) {
    this.s = seed | 0 || 0x9e3779b9
  }
  /** Uniform in [0, 1). */
  next(): number {
    let x = this.s
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    this.s = x
    return (x >>> 0) / 4294967296
  }
  /** Uniform in [-1, 1). */
  bi(): number {
    return this.next() * 2 - 1
  }
}

/** Order-independent hash used for note probability and random arpeggios. */
export function hash01(a: number, b: number, c: number, d = 0): number {
  let h = (a | 0) ^ 0x9e3779b9
  h = Math.imul(h ^ (b | 0), 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h ^ (c | 0), 0xc2b2ae35)
  h ^= h >>> 16
  h = Math.imul(h ^ (d | 0), 0x27d4eb2f)
  h ^= h >>> 15
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  return (h >>> 0) / 4294967296
}

/** Per-sample coefficient of a one-pole that covers 1 - e^-1 of a step in `seconds`. */
export const onePole = (seconds: number, rate: number) => (seconds <= 0 ? 1 : 1 - Math.exp(-1 / (seconds * rate)))
/** Which of the held notes, counted over all octaves from the lowest, the arpeggio plays at its step `i`. The picture of the arpeggio asks the same. */
export function arpPlace(mode: number, i: number, notes: number, octaves: number, seed: number): number {
  const total = notes * octaves, k = i % total
  if (mode === 1) return total - 1 - k
  if ((mode === 2 || mode === 5) && total > 1) {
    const cycle = 2 * total - 2, j = i % cycle, up = j < total ? j : cycle - j
    return mode === 5 ? total - 1 - up : up
  }
  if (mode === 6) return (i % octaves) * notes
  return mode === 4 ? Math.floor(hash01(seed, i, 77) * total) : k
}
