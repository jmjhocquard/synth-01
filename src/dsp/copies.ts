/**
 * Copies of a recording at half, a quarter and so on of its rate. A high note reads one of them instead of skipping through the recording
 * itself, where everything above half the output rate would fold back as tones that do not belong there. Plain arithmetic: `src/state/copies.worker.ts`
 * runs it, never the audio thread.
 */
/** Every other sample of a half-band filter is zero, so only these pairs are left to add up: flat to 0.223 of the rate, 80 dB down from 0.277. */
export const PAIRS = 24
export const TAPS = (() => {
  const bessel = (x: number) => { let s = 1, t = 1; for (let k = 1; k < 40; k++) { t *= (x / (2 * k)) ** 2; s += t } return s }
  const beta = 7.86, half = PAIRS * 2, out = Float64Array.from({ length: PAIRS }, (_, i) => { const n = 2 * i + 1; return (Math.sin((Math.PI * n) / 2) / (Math.PI * n)) * (bessel(beta * Math.sqrt(1 - (n / half) ** 2)) / bessel(beta)) })
  // Exactly a quarter on each side, so that a steady level stays what it is.
  const sum = out.reduce((a, b) => a + b, 0)
  return out.map((x) => (x * 0.25) / sum)
})()
/** A recording this short is one cycle of a wave or a few, made to be looped as a whole. Its ends are joined in the copies, or they would fade there. */
export const CYCLE = 4096
/** Octaves above its root that a recording can go up without folding back. A copy shorter than this says nothing any more. */
const MOST = 9, SHORT = 32

/** Frame `i` of a copy lies exactly where frame `2 * i` of the longer one does, so changing between them moves nothing. */
function halved(d: Float32Array, round: boolean): Float32Array {
  const n = d.length, m = Math.ceil(n / 2), out = new Float32Array(m), reach = PAIRS * 2
  for (let i = 0; i < m; i++) {
    const at = 2 * i
    let y = d[at] * 0.5
    if (at >= reach && at + reach < n) for (let k = 0, o = 1; k < PAIRS; k++, o += 2) y += (d[at - o] + d[at + o]) * TAPS[k]
    else for (let k = 0, o = 1; k < PAIRS; k++, o += 2) {
      const a = at - o, b = at + o
      y += (round ? d[((a % n) + n) % n] + d[b % n] : (a >= 0 ? d[a] : 0) + (b < n ? d[b] : 0)) * TAPS[k]
    }
    out[i] = y
  }
  return out
}
/** The recording and its copies, each half as long as the one before. Together they take twice the room of the recording. */
export function copies(data: Float32Array): Float32Array[] {
  const out = [data]
  while (out.length <= MOST && out[out.length - 1].length >= SHORT * 2) out.push(halved(out[out.length - 1], data.length <= CYCLE))
  return out
}
