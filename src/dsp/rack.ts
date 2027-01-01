import { OUTPUTS, mustParam } from '../spec/instrument.ts'
import { fromNorm } from '../spec/values.ts'
import { Limiter } from './fx.ts'
import { BLOCK, hash01 } from './math.ts'
import { FADER_TOP, MASTER_TOP } from '../spec/values.ts'
import { Metronome, Preview } from './monitor.ts'
import { Part, type Touch } from './part.ts'
import { MAX_PARTS, type Note, type PartScore, type Pattern, type Score, concert, placed, slotOf, songSteps, strikeGap, swung } from './score.ts'
import type { SampleData } from './voice.ts'
import { type Sound, type Zones, type ZoneSet, ready } from './zones.ts'

interface Off { note: number; at: number }
/** For each seat the pattern waiting to take over, and the place in the song where it does. */
export type Cue = readonly ({ readonly at: number; readonly pattern: number } | null)[]
export interface PlayedNote { part: number; pitch: number; velocity: number; at: number; on: boolean }

const partSeed = (s: Score, i: number) => s.seed * 101 + i * 13 + 1
const NO_TOUCH: Touch = {}
/** Shortest note played by hand, in seconds. */
const SHORTEST = 0.04

/**
 * Up to eight parts, one transport, one limiter. Everything that makes sound lives below this class. An instrument has a seat here for
 * as long as it is in the project, whatever its place in the list; everything below goes by seat, and only the score goes by place.
 */
export class Rack {
  readonly parts: Part[] = []
  /** The place in the score of the instrument in each seat, or -1. */
  private place = new Int8Array(MAX_PARTS).fill(-1)
  /** The music alone: what is recorded and exported. */
  readonly L = new Float32Array(BLOCK)
  readonly R = new Float32Array(BLOCK)
  /** What goes to the speakers: the music with the metronome and the preview. */
  readonly outL = new Float32Array(BLOCK)
  readonly outR = new Float32Array(BLOCK)
  readonly metronome: Metronome
  readonly preview: Preview
  /** Song or pattern position in sixteenths. */
  pos = 0
  /** Another machine leads: its tempo, for echoes and the like, and the speed that brings the song to its beat. Exports know nothing of it. */
  follow: { tempo: number; speed: number } | null = null
  playing = false
  /** Always running, for free clocks, arpeggios and LFOs. */
  clock = 0
  score: Score
  focus = 0
  probe = -1
  readonly partPeak = new Float32Array(MAX_PARTS)
  readonly peak = new Float32Array(2)
  limiter: Limiter
  /** The metronome and the preview have a limiter of their own, which also holds them back as long as the music's does. */
  private monitor: Limiter
  private monitorRest = Infinity
  /** Silences the speakers only: the song, the playhead and a recording go on. */
  muted = false
  private open = 1
  private dcX = new Float64Array(2)
  private dcY = new Float64Array(2)
  private dcC: number
  private muteC: number
  /** Sound was just cut off: the filter for steady offsets lets go quickly instead of swinging back below 5 Hz. */
  private cleared = false
  /** Position at which playback stops by itself. Exports set it; the end of a song that does not loop also counts. */
  endAt = Number.POSITIVE_INFINITY
  /** Set when a non-looping song has finished. */
  ended = false

  /** Blocks rendered, and the block in which each live note began. */
  private blocks = 0
  private born = new Float64Array(MAX_PARTS * 128).fill(-1e9)
  /** Live notes let go before their shortest length was over. */
  private early = new Set<number>()
  /** Notes just recorded that the player's own key is already sounding: not played at this one position. */
  private skips: { part: number; pattern: number; id: number; at: number }[] = []
  /** The song is about to start from its first step. */
  private fresh = false
  /** Playback ended by itself, and automated controls stay where the song left them until something is played again. */
  private parked = false
  private offs: Off[][] = Array.from({ length: MAX_PARTS }, () => [])
  private lanes: Set<number>[] = Array.from({ length: MAX_PARTS }, () => new Set())
  private gain = new Float32Array(MAX_PARTS)
  /** Where in the stereo field each seat was heard last, for one that has to fade out. */
  private pan = new Float64Array(MAX_PARTS)
  private volume = 0.8
  private countIn = 0
  private cue: Cue = []
  /** Recordings by number. Every seat and the preview may play the same one, which is here once. */
  private bank = new Map<number, Sound>()
  readonly rate: number

  /** `seats`: how many parts to make at once. Those a score needs beyond that are made when it arrives, which takes too long for live sound. */
  constructor(rate: number, score: Score, seats = 0) {
    this.rate = rate
    this.score = score
    this.preview = new Preview(rate)
    this.sit(score, seats)
    this.limiter = new Limiter(rate)
    this.monitor = new Limiter(rate)
    this.metronome = new Metronome(rate)
    this.muteC = 1 - Math.exp(-1 / (0.004 * rate))
    this.dcC = 1 - (2 * Math.PI * 5) / rate
    this.volume = score.volume
    score.parts.forEach((p, k) => {
      const i = slotOf(score, k)
      this.parts[i].load(p, true)
      this.gain[i] = this.gainOf(i)
    })
  }
  /** Finds the seat of every instrument in the score, and sees out those that are gone. */
  private sit(score: Score, least = 0) {
    const had = this.place, now = this.place = new Int8Array(MAX_PARTS).fill(-1)
    score.parts.forEach((_, k) => { now[slotOf(score, k)] = k })
    this.preview.part.follow(score.fine === true, concert(score))
    for (let i = 0; i < MAX_PARTS; i++) {
      if (i < least || now[i] >= 0) while (this.parts.length <= i) this.parts.push(new Part(this.rate, partSeed(score, this.parts.length)))
      if (i < this.parts.length) this.parts[i].follow(score.fine === true, concert(score))
      if (had[i] >= 0 && now[i] < 0) this.leave(i)
      // It was silent until now, so there is nothing to glide from.
      if (had[i] < 0 && now[i] >= 0 && !this.parts[i].audible) this.gain[i] = this.gainOf(i, score)
    }
  }
  /** The instrument in this seat was taken out of the project: silent within a few milliseconds, and nothing of it left behind. */
  private leave(i: number) {
    const p = this.parts[i]
    p.panic()
    p.wheel = 0
    for (const k of this.lanes[i]) p.release(k)
    this.lanes[i].clear()
    this.offs[i].length = 0
    for (const k of this.early) if (k >> 7 === i) this.early.delete(k)
    this.skips = this.skips.filter((x) => x.part !== i)
    if (this.cue[i]) this.cue = this.cue.map((c, k) => (k === i ? null : c))
    this.cleared = true
  }

  private gainOf(i: number, score = this.score) {
    const p = score.parts[this.place[i]]
    if (!p) return this.gain[i]
    const solo = score.parts.some((x) => x.solo)
    return p.mute || (solo && !p.solo) ? 0 : p.level * p.level * FADER_TOP
  }

  get remainingCountIn() {
    return this.countIn
  }
  /** Replaces everything except what is currently ringing. */
  setScore(score: Score, instant: boolean) {
    this.cue = []
    this.score = score
    this.sit(score)
    score.parts.forEach((p, k) => {
      const i = slotOf(score, k)
      if (instant) this.parts[i].reseed(partSeed(score, i))
      this.parts[i].load(p, instant)
    })
  }
  /** Notes, scenes, mixer and tempo; leaves sounds alone. */
  setArrangement(score: Score) {
    // A part whose pattern was changed, by the cue or by hand, no longer waits for one.
    const was = this.score, at = this.place
    this.score = score
    this.sit(score)
    if (this.cue.length) this.cue = this.cue.map((c, i) => (at[i] >= 0 && this.place[i] >= 0 && score.parts[this.place[i]].active === was.parts[at[i]].active ? c : null))
  }
  /** Other patterns from a place in the song on. They play until the arrangement says the same, or something else. */
  setCue(cue: Cue) {
    this.cue = cue
  }
  /** Another sound for one part, while the song goes on. */
  swap(part: number, s: Pick<PartScore, 'params' | 'cables'> & { waits?: boolean }) {
    for (const k of this.early) if (k >> 7 === part) this.early.delete(k)
    while (this.parts.length <= part) this.parts.push(new Part(this.rate, partSeed(this.score, this.parts.length)))
    this.parts[part].follow(this.score.fine === true, concert(this.score))
    // A new instrument makes the choices it will make in an export.
    if (this.place[part] < 0) this.parts[part].reseed(partSeed(this.score, part))
    this.lanes[part].clear()
    this.parts[part].swap(s)
    this.cleared = true
  }
  /** The sound of the sampler and the grains: a sample, or zones that bring their recordings along. */
  setSample(part: number, s: SampleData | ZoneSet | null, instant = false) {
    if (!s || !('zones' in s)) return this.parts[part]?.setSample(s, instant)
    this.addSounds(s.sounds)
    this.setZones(part, s, instant)
  }
  addSounds(sounds: readonly Sound[]) { for (const s of sounds) this.bank.set(s.id, s) }
  /** Voices and zones that still play one of these keep it until they are done. */
  dropSounds(ids: readonly number[]) { for (const id of ids) this.bank.delete(id) }
  /** Zones go before the sample. Their recordings must be here already; a zone whose recording is not stays silent. */
  setZones(part: number, z: Zones | null, instant = false) {
    const p = this.parts[part]
    p?.setZones(z && ready(z, this.bank, p.zonesNow), z?.pick, instant)
  }
  previewZones(id: number, z: Zones) { this.preview.setZones(id, ready(z, this.bank), z.pick) }

  play(from?: number, countIn = 0) {
    if (from !== undefined) this.pos = from
    // Paused in a longer song, or in a pattern.
    if (this.score.mode === 'song' && this.pos >= songSteps(this.score) - 1e-9) this.pos = 0
    this.silenceSequencer()
    this.countIn = countIn
    this.fresh = this.pos === 0
    this.playing = true
    this.ended = false
  }
  stop(off = 0, park = false) {
    this.playing = false
    this.cue = []
    this.countIn = 0
    this.metronome.hush()
    this.silenceSequencer(off, park)
    // At its end a song lets the last hit ring, and so does its export.
    if (!park) for (const p of this.parts) p.cut(off)
  }
  private silenceSequencer(off = 0, park = false) {
    this.parked = park
    this.skips.length = 0
    this.parts.forEach((p, i) => {
      p.releaseAll(1, off)
      this.offs[i].length = 0
    })
    if (!park) this.freeLanes()
  }
  /** Automated controls return to where their knobs stand. */
  private freeLanes() {
    this.parked = false
    this.lanes.forEach((live, i) => {
      for (const k of live) this.parts[i].release(k)
      live.clear()
    })
  }
  skip(part: number, pattern: number, id: number, at: number) {
    this.skips.push({ part, pattern, id, at })
  }
  private skipped(part: number, pattern: number, id: number, at: number) {
    const k = this.skips.findIndex((x) => x.part === part && x.pattern === pattern && x.id === id)
    return k >= 0 && Math.abs(this.skips.splice(k, 1)[0].at - at) < 0.02
  }
  /**
   * A key pressed by hand. Screen readers and quick taps press and release within one block, which
   * would be silent, so such a note lasts at least SHORTEST seconds.
   */
  liveOn(part: number, note: number, vel: number, touch?: Touch) {
    const k = part * 128 + note
    if (this.early.delete(k)) this.parts[part].noteOff(note, 0)
    this.born[k] = this.blocks
    if (this.parked) this.freeLanes()
    this.parts[part].touch(note, touch ?? NO_TOUCH, true)
    this.parts[part].noteOn(note, vel, 0)
  }
  liveOff(part: number, note: number) {
    const k = part * 128 + note
    if ((this.blocks - this.born[k]) * BLOCK < SHORTEST * this.rate) this.early.add(k)
    else this.parts[part].noteOff(note, 0)
  }
  touch(part: number, note: number, t: Touch) { this.parts[part].touch(note, t) }
  /** Ends a key at once, without its release. */
  liveCut(part: number, note: number) {
    this.early.delete(part * 128 + note)
    this.parts[part].cutNote(note, 0)
  }
  private liftEarly() {
    for (const k of this.early) if ((this.blocks - this.born[k]) * BLOCK >= SHORTEST * this.rate) { this.early.delete(k); this.parts[k >> 7].noteOff(k & 127, 0) }
  }
  panic() {
    this.early.clear()
    this.stop()
    for (const p of this.parts) p.panic()
    this.preview.drop()
    this.cleared = true
  }

  /** Scene playing at a song position, and where it began. */
  sceneAt(pos: number): { index: number; start: number; end: number } {
    let start = 0
    const s = this.score.scenes
    for (let i = 0; i < s.length; i++) {
      const end = start + s[i].steps
      if (pos < end) return { index: i, start, end }
      start = end
    }
    return { index: -1, start, end: Infinity }
  }

  private sequence(from: number, to: number, off: number, span: number) {
    const s = this.score
    let origin = 0, scene = -1, last = this.endAt
    if (s.mode === 'song') {
      const at = this.sceneAt(from + 1e-9)
      if (at.index < 0) return
      origin = at.start
      scene = at.index
      last = Math.min(last, at.end)
      if (at.end < to - 1e-9) {
        const cut = Math.floor(((at.end - from) / (to - from)) * span)
        this.sequence(from, at.end, off, cut)
        this.sequence(at.end, to, off + cut, span - cut)
        return
      }
    } else {
      let at = to
      for (const c of this.cue) if (c && c.at > from + 1e-9 && c.at < at - 1e-9) at = c.at
      if (at < to) {
        const cut = Math.floor(((at - from) / (to - from)) * span)
        this.sequence(from, at, off, cut)
        this.sequence(at, to, off + cut, span - cut)
        return
      }
    }
    const frame = (t: number) => Math.max(0, Math.min(BLOCK - 1, off + Math.floor(((t - from) / (to - from)) * span)))
    for (let at = 0; at < s.parts.length; at++) {
      const ps = s.parts[at], i = slotOf(s, at), part = this.parts[i]
      const list = this.offs[i]
      for (let k = list.length - 1; k >= 0; k--) {
        if (list[k].at < to) {
          part.noteOff(list[k].note, 1, frame(list[k].at))
          list.splice(k, 1)
        }
      }
      const cue = this.cue[i], idx = scene >= 0 ? (s.scenes[scene].patterns[at] ?? -1) : cue && from >= cue.at - 1e-9 ? cue.pattern : ps.active
      const pat: Pattern | undefined = idx >= 0 ? ps.patterns[idx] : undefined
      this.automate(i, pat, from - origin, last - origin)
      if (!pat || ps.mute) continue
      const len = pat.length
      const rel0 = from - origin, rel1 = to - origin
      for (let loop = Math.floor(rel0 / len); loop * len < rel1; loop++) {
        for (const n of pat.notes) {
          if (n.start >= len) continue
          const times = n.repeat ?? 1, gap = times > 1 ? strikeGap(n) : 0
          for (let hit = 0; hit < times; hit++) {
            const start = n.start + hit * gap
            if (start >= len) break
            const t = loop * len + placed(start, len, s.swing)
            if (t < rel0 - 1e-9 || t >= rel1 - 1e-9) continue
            if (n.probability < 1 && hash01(s.seed, i * 64 + idx, n.id, loop + scene * 1024) >= n.probability) continue
            if (hit === 0 && this.skips.length && this.skipped(i, idx, n.id, origin + loop * len + swung(start, s.swing))) continue
            this.fire(i, n, start, n.length / times, origin + t, frame(origin + t), len, s.swing)
          }
        }
      }
    }
  }
  private fire(i: number, n: Note, start: number, length: number, at: number, off: number, len: number, swing: number) {
    const part = this.parts[i], list = this.offs[i]
    // Same pitch again before its end: close the first note so the second is not cut short.
    const k = list.findIndex((o) => o.note === n.pitch)
    if (k >= 0) {
      part.noteOff(n.pitch, 1, off)
      list.splice(k, 1)
    }
    const vel = Math.min(1, n.accent ? n.velocity * 1.2 + 0.2 : n.velocity)
    part.noteOn(n.pitch, vel, 1, off)
    const end = swung(Math.min(start + length, start + len), swing) - swung(start, swing)
    list.push({ note: n.pitch, at: at + Math.max(0.05, end - 0.02) })
  }
  /** `last` is where this scene or the export ends. A glide holds there instead of turning back towards the first step. */
  private automate(i: number, pat: Pattern | undefined, rel: number, last: number) {
    const part = this.parts[i], live = this.lanes[i]
    if (!pat?.lanes.length && !live.size) return
    const t = pat ? rel % pat.length : 0
    const seen = this.seen
    seen.clear()
    for (const lane of pat?.lanes ?? []) {
      const def = mustParam(lane.param)
      const k = Math.floor(t + 1e-9)
      const v = lane.values[k]
      if (v === null || v === undefined) continue
      let x = v
      if (lane.smooth && Math.floor(rel + 1e-9) + 1 < last - 1e-9) {
        const nx = lane.values[(k + 1) % pat!.length]
        if (nx !== null && nx !== undefined) x = v + (nx - v) * (t - k)
      }
      part.automate(def.index, fromNorm(def, x))
      seen.add(def.index)
      live.add(def.index)
    }
    for (const k of live) if (!seen.has(k)) { part.release(k); live.delete(k) }
  }
  private seen = new Set<number>()

  /** Plays what lies in [from, to), starting `off` samples into a block that covers `step`. Returns where it ends. */
  private advance(from: number, to: number, step: number, off: number) {
    if (to - from <= 1e-9) return off
    const span = Math.min(BLOCK - off, Math.round(((to - from) / step) * BLOCK))
    this.sequence(from, to, off, span)
    if (this.metronome.settings.on) this.metronome.advance(from, to, this.score.meter, off, span)
    return off + span
  }
  /** Renders BLOCK samples into `L` and `R`. */
  render(meter = false) {
    this.blocks++
    if (this.early.size) this.liftEarly()
    const s = this.score
    const inc = (this.follow?.speed ?? s.tempo) / 15 / this.rate
    const step = inc * BLOCK
    let from = this.pos
    let clock = this.clock
    if (this.playing && this.countIn > 0) {
      this.metronome.advance(-this.countIn, Math.min(0, step - this.countIn), s.meter, 0, BLOCK)
      this.countIn -= step
      if (this.countIn < 1e-6) this.countIn = 0
    } else if (this.playing) {
      if (this.fresh) for (const p of this.parts) p.restart()
      this.fresh = false
      const total = s.mode === 'song' ? songSteps(s) : 0
      if (total > 0 && s.loopSong && from >= total - 1e-9) {
        // Only after the song was shortened behind the playhead; an ordinary pass wraps below.
        this.silenceSequencer()
        from = 0
      }
      clock = from
      const end = total > 0 && !s.loopSong ? Math.min(total, this.endAt) : this.endAt
      if (from + step >= end - 1e-9) {
        const cut = this.advance(from, end, step, 0)
        this.stop(Math.min(cut, BLOCK - 1), true)
        this.ended = end === total
        this.pos = end
      } else if (total > 0 && from + step >= total - 1e-9) {
        // The block that crosses the end plays the last events, then the first ones of the next pass.
        const cut = this.advance(from, total, step, 0)
        this.parts.forEach((p, i) => {
          for (const o of this.offs[i]) o.at -= total
          p.wrap(total)
        })
        this.pos = Math.max(0, from + step - total)
        this.advance(0, this.pos, step, cut)
      } else {
        this.advance(from, from + step, step, 0)
        this.pos = from + step
      }
    }
    this.L.fill(0)
    this.R.fill(0)
    // In the order of the list, then whoever is on the way out.
    for (let k = 0; k < s.parts.length + this.parts.length; k++) {
      const i = k < s.parts.length ? slotOf(s, k) : k - s.parts.length, p = this.parts[i]
      if (k >= s.parts.length && (this.place[i] >= 0 || !(p.audible || p.changing))) continue
      const focused = i === this.focus
      p.swing = s.swing
      p.render(clock, inc, this.follow?.tempo ?? s.tempo, this.playing && this.countIn === 0, focused ? this.probe : -1, meter && focused)
      const g0 = this.gain[i], t = this.gainOf(i)
      const g1 = Math.abs(t - g0) < 1e-5 ? t : g0 + (t - g0) * 0.08
      this.gain[i] = g1
      if (!p.audible) continue
      if (this.place[i] >= 0) this.pan[i] = s.parts[k].pan
      const pan = (this.pan[i] + 1) * 0.7853981634
      const pl = Math.cos(pan) * Math.SQRT2, pr = Math.sin(pan) * Math.SQRT2
      let pk = this.partPeak[i]
      for (let k = 0; k < BLOCK; k++) {
        const g = g0 + ((g1 - g0) * k) / BLOCK
        const l = p.L[k] * g * pl, r = p.R[k] * g * pr
        this.L[k] += l
        this.R[k] += r
        const m = Math.max(Math.abs(l), Math.abs(r))
        if (m > pk) pk = m
      }
      this.partPeak[i] = pk
    }
    this.clock = clock + step
    const v0 = this.volume
    this.volume += (s.volume - v0) * 0.08
    for (let k = 0; k < BLOCK; k++) {
      const g = (v0 + ((this.volume - v0) * k) / BLOCK) ** 2 * MASTER_TOP
      this.L[k] *= g
      this.R[k] *= g
    }
    // Amplitude modulation by the sound itself, or an LFO patched into an effect, leaves an offset nobody hears: it would only cost level.
    const still = this.cleared && !this.parts.some((p) => p.audible), dcC = still ? 0.97 : this.dcC
    for (let ch = 0; ch < 2; ch++) {
      const x = ch ? this.R : this.L
      let x1 = this.dcX[ch], y1 = this.dcY[ch]
      for (let k = 0; k < BLOCK; k++) {
        y1 = x[k] - x1 + dcC * y1
        x1 = x[k]
        x[k] = y1
      }
      // One bad number would stay in here for ever and silence every part.
      const ok = Number.isFinite(y1)
      if (!ok) x.fill(0)
      this.dcX[ch] = ok ? x1 : 0
      this.dcY[ch] = ok && Math.abs(y1) > 1e-15 ? y1 : 0
    }
    if (still && Math.abs(this.dcY[0]) + Math.abs(this.dcY[1]) < 1e-9) this.cleared = false
    this.limiter.process(this.L, this.R, BLOCK)
    const { outL, outR } = this, volume = this.volume ** 2 * MASTER_TOP
    outL.fill(0)
    outR.fill(0)
    const ticks = this.metronome.render(outL, outR)
    if (ticks) for (let k = 0; k < BLOCK; k++) { outL[k] *= volume; outR[k] *= volume }
    this.monitorRest = this.preview.render(outL, outR, volume) || ticks ? 0 : this.monitorRest + BLOCK
    if (this.monitorRest <= Limiter.LOOKAHEAD) this.monitor.process(outL, outR, BLOCK)
    for (let k = 0; k < BLOCK; k++) {
      this.open += ((this.muted ? 0 : 1) - this.open) * this.muteC
      if (this.open < 1e-6) this.open = 0
      outL[k] = Math.max(-1, Math.min(1, (outL[k] + this.L[k]) * this.open))
      outR[k] = Math.max(-1, Math.min(1, (outR[k] + this.R[k]) * this.open))
      const l = Math.abs(outL[k]), r = Math.abs(outR[k])
      if (l > this.peak[0]) this.peak[0] = l
      if (r > this.peak[1]) this.peak[1] = r
    }
  }
  tap(): Float32Array | null {
    return this.probe >= 0 && this.probe < OUTPUTS.length ? this.parts[this.focus].tap(this.probe) : null
  }
}
