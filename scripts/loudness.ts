const RATE = 48000
/** ITU-R BS.1770 K-weighting and gating at 48 kHz. */
export function lufs(ch: Float32Array[]): number {
  const kw = ch.map((x) => {
    const y = new Float64Array(x.length)
    let a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0, d1 = 0, d2 = 0
    for (let i = 0; i < x.length; i++) {
      const s = 1.53512485958697 * x[i] - 2.69169618940638 * a1 + 1.19839281085285 * a2 + 1.69065929318241 * b1 - 0.73248077421585 * b2
      a2 = a1; a1 = x[i]; b2 = b1; b1 = s
      const t = s - 2 * c1 + c2 + 1.99004745483398 * d1 - 0.99007225036621 * d2
      c2 = c1; c1 = s; d2 = d1; d1 = t
      y[i] = t
    }
    return y
  })
  const w = Math.round(0.4 * RATE), h = w >> 2, blocks: number[] = []
  for (let i = 0; i + w <= kw[0].length; i += h) { let s = 0; for (const y of kw) for (let k = i; k < i + w; k++) s += y[k] * y[k]; blocks.push(s / w) }
  const loud = (z: number) => -0.691 + 10 * Math.log10(z + 1e-15), mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length)
  const g1 = blocks.filter((z) => loud(z) > -70), rel = loud(mean(g1)) - 10
  return loud(mean(g1.filter((z) => loud(z) > rel)))
}
