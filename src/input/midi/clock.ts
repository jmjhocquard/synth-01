/** MIDI clock: 24 pulses for a beat, which makes six for a sixteenth. Times are in milliseconds. */
const PER_STEP = 6
const MOST = 48
const LEAST = 7
const LOST = 500
const sane = (bpm: number) => bpm >= 20 && bpm <= 320

/** Reads tempo and place from the pulses of another machine. A line through the last two beats takes out the jitter of cables and browsers. */
export class ClockIn {
  tempo = 0
  running = false
  state: 'none' | 'waiting' | 'locked' | 'lost' = 'none'
  private times: number[] = []
  /** Pulses since the place it started from, and that place in sixteenths. The first pulse after a start is that place itself. */
  private count = -1
  private base = 0
  /** Smoothed time of the last pulse, and the time from one to the next. */
  private at = 0
  private gap = 0

  pulse(time: number) {
    const { times } = this, last = times.at(-1)
    // The other machine has played on while its cable was silent, so its place is worked out from the time that has passed.
    if (this.running && this.count >= 0 && this.gap && last !== undefined && time - last > LOST) this.count += Math.max(0, Math.round((time - last) / this.gap) - 1)
    if (last !== undefined && (time - last > LOST || time < last)) times.length = 0
    times.push(time)
    if (times.length > MOST) times.shift()
    if (this.running) this.count++
    // The newest quarter of a beat tells of another tempo long before the whole line does.
    const slope = (t: readonly number[]) => (t[t.length - 1] - t[0]) / (t.length - 1)
    if (times.length > 2 * LEAST) {
      const now = slope(times.slice(-LEAST)), before = slope(times.slice(0, -LEAST))
      if (Math.abs(now / before - 1) > 0.12) times.splice(0, times.length - LEAST)
    }
    const n = times.length, mid = (n - 1) / 2, mean = times.reduce((a, b) => a + b, 0) / n
    let up = 0, down = 0
    for (let i = 0; i < n; i++) { up += (i - mid) * (times[i] - mean); down += (i - mid) ** 2 }
    const gap = down ? up / down : 0, bpm = gap > 0 ? 2500 / gap : 0
    if (n >= LEAST && sane(bpm)) { this.tempo = bpm; this.gap = gap; this.at = mean + gap * mid; this.state = 'locked' }
    else { this.at = time; if (this.state !== 'locked' || n >= LEAST) this.state = 'waiting' }
  }
  /** Says whether pulses still come. */
  check(now: number) {
    const last = this.times.at(-1)
    if (last !== undefined && this.state === 'locked' && now - last > LOST) this.state = 'lost'
    return this.state
  }
  /** The machine has gone. What it said last about the tempo still holds. */
  lose() { this.stop(); this.times.length = 0; if (this.state !== 'none') this.state = this.tempo ? 'lost' : 'waiting' }
  /** Forgets everything, for another machine. */
  reset() { this.times.length = 0; this.tempo = this.at = this.gap = 0; this.running = false; this.state = 'none'; this.place(0) }
  start() { this.place(0); this.go() }
  go() { this.running = true }
  /** The next pulse it counts is the one after the last. */
  stop() { this.running = false; this.place(this.base + (this.count + 1) / PER_STEP) }
  place(steps: number) { this.base = steps; this.count = -1 }
  /** Where the other machine is, in sixteenths. Before the first pulse it stands at its place. */
  position(now: number) {
    if (!this.running || this.count < 0) return this.base
    const on = this.gap ? Math.max(0, Math.min(PER_STEP, (now - this.at) / this.gap)) : 0
    return this.base + (this.count + on) / PER_STEP
  }
}
/**
 * The tempo that brings a song at `have` to `want`, both in sixteenths, without a jump. Near the beat at most a twentieth faster or slower, which nobody hears;
 * further away, as after the start of the song, up to a fifth, so that it is over soon.
 */
export function steer(want: number, have: number, tempo: number) {
  const off = want - have, most = Math.min(0.2, 0.05 + Math.max(0, Math.abs(off) - 0.2) * 0.3)
  return tempo * (1 + Math.max(-most, Math.min(most, off * 0.3)))
}

/** How far ahead pulses are handed to the browser, which sends each at its own time. */
const AHEAD = 120
/** Sends pulses for a song that plays. Its place in the song says when they are due, so they never drift from what is heard. */
export class ClockOut {
  private last = Number.NaN
  private on = false
  /** Pulses wait for this time after a start in the middle of a step. */
  private from = 0
  /** When the last Stop is due, and with it everything before it. */
  private until = Number.NEGATIVE_INFINITY
  private send: (bytes: number[], at: number) => void
  constructor(send: (bytes: number[], at: number) => void) { this.send = send }
  /** `speed`: sixteenths for each millisecond. */
  tick(now: number, position: number, speed: number, playing: boolean) {
    if (!playing || !(speed > 0)) {
      // Never before the start or the pulses that are on their way already, or the other machine would run on.
      if (this.on) { this.on = false; this.until = Math.max(now, this.from, this.last || 0); this.send([0xfc], this.until) }
      return
    }
    const gap = 1 / (speed * PER_STEP), pulses = position * PER_STEP, first = Math.ceil(pulses - 1e-6)
    // The page can hear of a song a moment after its first note. The other machine still gets a plain Start, as not every one knows places in a song,
    // and the pulses it has missed at once.
    if (!this.on && position > 0 && position < 1 && this.until <= now) {
      this.on = true
      this.from = now
      this.send([0xfa], now)
      for (let k = 0; k < first; k++) this.send([0xf8], now)
      this.last = now + (first - 1 - pulses) * gap
    } else if (!this.on) {
      const step = Math.ceil(position + Math.max(0, this.until - now) * speed - 1e-6)
      this.on = true
      this.last = Number.NaN
      this.from = now + Math.max(0, step - position) / speed
      if (step <= 0) this.send([0xfa], this.from)
      else { this.send([0xf2, step & 127, (step >> 7) & 127], now); this.send([0xfb], this.from) }
    }
    for (let k = first; ; k++) {
      const at = now + (k - pulses) * gap
      if (at > now + AHEAD) break
      if (at < this.from - gap / 2 || at < this.last + gap / 2) continue
      this.send([0xf8], Math.max(now, at))
      this.last = at
    }
  }
}
