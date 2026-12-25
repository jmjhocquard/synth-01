/**
 * Band-limited single-cycle tables, built by inverse FFT from exact spectra and stored at
 * half-octave steps, so classic waveforms and wavetables carry no harmonic above ~20 kHz.
 */

function ifft(re: Float64Array, im: Float64Array) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t
      t = im[i]; im[i] = im[j]; im[j] = t
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1
    const step = (2 * Math.PI) / len
    for (let k = 0; k < half; k++) {
      const wr = Math.cos(step * k), wi = Math.sin(step * k)
      for (let i = k; i < n; i += len) {
        const j = i + half
        const xr = re[j] * wr - im[j] * wi
        const xi = re[j] * wi + im[j] * wr
        re[j] = re[i] - xr; im[j] = im[i] - xi
        re[i] += xr; im[i] += xi
      }
    }
  }
}

export interface MipTable {
  size: number
  harmonics: number
  mips: Float32Array[]
}

/** `amp(h)` gives signed sine and cosine amplitudes of harmonic h. */
function build(size: number, harmonics: number, amp: (h: number) => readonly [number, number], normalize: boolean): MipTable {
  const s = new Float64Array(harmonics + 1), c = new Float64Array(harmonics + 1)
  for (let h = 1; h <= harmonics; h++) {
    const [a, b] = amp(h)
    s[h] = a; c[h] = b
  }
  const mips: Float32Array[] = []
  let gain = 1
  for (let m = 0; ; m++) {
    const limit = Math.floor(harmonics / 2 ** (m / 2))
    if (limit < 1) break
    const re = new Float64Array(size), im = new Float64Array(size)
    for (let h = 1; h <= limit; h++) {
      re[h] = c[h] / 2; im[h] = -s[h] / 2
      re[size - h] = c[h] / 2; im[size - h] = s[h] / 2
    }
    ifft(re, im)
    if (m === 0 && normalize) {
      let sum = 0, peak = 0
      for (let i = 0; i < size; i++) {
        sum += re[i] * re[i]
        peak = Math.max(peak, Math.abs(re[i]))
      }
      // Equal loudness first, with a ceiling on peaky spectra.
      gain = Math.min(0.5 / Math.sqrt(sum / size), 1.25 / peak)
    }
    const t = new Float32Array(size + 1)
    for (let i = 0; i < size; i++) t[i] = re[i] * gain
    t[size] = t[0]
    mips.push(t)
    if (limit === 1) break
  }
  return { size, harmonics, mips }
}

/** Index of the brightest table that keeps every harmonic of `hz` below the audible fold. */
export function mipFor(t: MipTable, hz: number, rate: number): number {
  const f = Math.abs(hz)
  if (f < 1) return 0
  const allowed = Math.min(20000, rate * 0.45) / f
  if (allowed >= t.harmonics) return 0
  const m = Math.ceil(2 * Math.log2(t.harmonics / Math.max(1, allowed)))
  return m >= t.mips.length ? t.mips.length - 1 : m
}

let saw: MipTable | undefined
let tri: MipTable | undefined
/** Rising ramp, -1 to 1. */
export const sawTable = () => (saw ??= build(4096, 1023, (h) => [-2 / (Math.PI * h), 0], false))
export const triTable = () =>
  (tri ??= build(4096, 1023, (h) => [h & 1 ? ((h & 2 ? -1 : 1) * 8) / (Math.PI * Math.PI * h * h) : 0, 0], false))

export const FRAMES = 9
type Spectrum = (h: number, x: number) => number

const formant = (hz: number, centre: number, width: number) => Math.exp(-(((hz - centre) / width) ** 2))
const VOWELS = [[730, 1090, 2440], [570, 840, 2410], [300, 870, 2240], [530, 1840, 2480], [270, 2290, 3010]] as const

/** Six original families. x scans 0..1 across the frames. */
const FAMILIES: Spectrum[] = [
  // Prism: a sine that opens into a bright ramp with a travelling comb.
  (h, x) => (1 / h) * Math.exp(-(h - 1) * (1 - x) ** 2 * 1.6) * (0.55 + 0.45 * Math.cos(h * x * 2.1)),
  // Vowel: five mouth shapes over a 130 Hz glottal source.
  (h, x) => {
    const p = x * (VOWELS.length - 1), i = Math.min(VOWELS.length - 2, Math.floor(p)), f = p - i
    let s = 0
    for (let k = 0; k < 3; k++) {
      const c = VOWELS[i][k] * (1 - f) + VOWELS[i + 1][k] * f
      s += formant(h * 130, c, 90 + c * 0.09) * [1, 0.6, 0.32][k]
    }
    return (s + 0.02) / h ** 0.45
  },
  // Reed: odd harmonics, even ones arriving as the reed closes.
  (h, x) => (h & 1 ? 1 : x * x * 0.9) / h ** (1.7 - 0.9 * x),
  // Glass: sparse stretched partials.
  (h, x) => {
    const w = [1, 3, 5, 9, 14, 20, 27, 35].indexOf(h)
    return w < 0 ? 0 : Math.exp(-w * (1.25 - x)) * (w & 1 ? 0.8 : 1)
  },
  // Alloy: phase-modulation sidebands around the fourth harmonic.
  (h, x) => Math.sin(h * (0.6 + x * 2.4)) * Math.exp(-(((h - 1) / (3 + 22 * x)) ** 1.1)) + (h === 1 ? 0.7 : 0),
  // Drawbar: organ registrations.
  (h, x) => {
    const bars = [1, 2, 3, 4, 6, 8, 10, 12, 16]
    const i = bars.indexOf(h)
    return i < 0 ? 0 : Math.max(0, 1 - Math.abs(i / 8 - x * 0.85) * (2.2 - x)) + (h === 1 ? 0.6 : 0)
  },
]

/** Strength of partial `h` at place `x` of a wavetable, for drawing it. */
export const partial = (family: number, h: number, x: number) => FAMILIES[family](h, x)

const banks: (MipTable[] | undefined)[] = []
export function wavetable(family: number): MipTable[] {
  return (banks[family] ??= Array.from({ length: FRAMES }, (_, f) => {
    const x = f / (FRAMES - 1)
    const spec = FAMILIES[family]
    return build(2048, 511, (h) => [spec(h, x), 0], true)
  }))
}

/** Builds everything up front so the audio thread never pauses to do it. */
export function warmTables() {
  sawTable()
  triTable()
  for (let i = 0; i < FAMILIES.length; i++) wavetable(i)
}
