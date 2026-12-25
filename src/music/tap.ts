/** Finds a tempo in the times of taps, in milliseconds. A pause of two seconds starts over, and a tap that came late, early or twice does not count. */
export class Tap {
  private times: number[] = []
  get count() { return this.times.length }
  /** The tempo in beats a minute, or null until there are enough taps. */
  tap(now: number): number | null {
    if (now - (this.times.at(-1) ?? Number.NEGATIVE_INFINITY) > 2000) this.times = []
    this.times = [...this.times, now].slice(-9)
    const gaps = this.times.slice(1).map((t, i) => t - this.times[i])
    if (gaps.length < 2) return null
    const mid = [...gaps].sort((a, b) => a - b)[gaps.length >> 1]
    // Once the last three agree with each other and not with the rest, the player has moved to another tempo.
    const last = gaps.slice(-3), mean = last.reduce((s, g) => s + g, 0) / last.length
    if (last.length === 3 && last.every((g) => Math.abs(g / mean - 1) < 0.08) && Math.abs(mean / mid - 1) > 0.08) { this.times = this.times.slice(-4); return bpm(mean) }
    const good = gaps.filter((g) => Math.abs(g / mid - 1) < 0.2)
    return bpm(good.reduce((s, g) => s + g, 0) / good.length)
  }
}
const bpm = (ms: number) => Math.max(40, Math.min(240, Math.round(600000 / ms) / 10))
