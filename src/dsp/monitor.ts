/** What the player hears beside the music: the metronome and the preview of a sound. Neither reaches a recording or an export. */
import type { Cable } from '../patch/rules.ts'
import { BLOCK, Rng, sin1 } from './math.ts'
import { Part } from './part.ts'
import { METERS, type Score } from './score.ts'
import type { Choice } from '../sampling/zone.ts'
import type { Buf, SampleData } from './voice.ts'
import type { Ready } from './zones.ts'

export const CLICKS = ['Electronic', 'Wood', 'Rim', 'Analog', 'Soft', 'Digital'] as const
/** `hz` for the first beat of a bar, a beat and what lies between. `ratio` and `share` describe one overtone, `drop` how far the pitch falls. */
interface Voice { hz: readonly [number, number, number]; rise: number; fall: number; ratio: number; share: number; noise: number; drop: number }
const VOICES: readonly Voice[] = [
  { hz: [1760, 1175, 880], rise: 0.0005, fall: 0.0083, ratio: 1, share: 0, noise: 0, drop: 0 },
  { hz: [1180, 880, 740], rise: 0.0005, fall: 0.007, ratio: 2.73, share: 0.45, noise: 0.05, drop: 0.05 },
  { hz: [1700, 1380, 1200], rise: 0.0004, fall: 0.005, ratio: 1.48, share: 0.7, noise: 0.5, drop: 0 },
  { hz: [620, 460, 380], rise: 0.0005, fall: 0.012, ratio: 1, share: 0, noise: 0, drop: 2.5 },
  { hz: [784, 523, 440], rise: 0.003, fall: 0.024, ratio: 2, share: 0.12, noise: 0, drop: 0 },
  { hz: [2093, 1568, 1047], rise: 0.0003, fall: 0.004, ratio: 3, share: 0.35, noise: 0, drop: 0 },
]
export interface ClickSettings {
  on: boolean
  level: number
  /** Loudness of the first beat of a bar. 0 makes it like the others. */
  accent: number
  /** Clicks in each beat. */
  divide: number
  sound: number
}
export const CLICK: ClickSettings = { on: false, level: 0.6, accent: 0.7, divide: 1, sound: 0 }

export class Metronome {
  settings = CLICK
  private rate: number
  private rng = new Rng(7)
  private v = VOICES[0]
  private t = 0
  private ph = 0
  private hz = 0
  private amp = 0
  private env = 0
  private at = -1
  private next: [number, number] = [0, 0]
  /** Per-sample factor of a click that was cut short. */
  private cut = 1
  constructor(rate: number) {
    this.rate = rate
  }
  /** Finds the click that lies in [from, to) of the song. Before the song, positions are negative and count up to its start. */
  advance(from: number, to: number, meter: Score['meter'], off: number, span: number) {
    const { bar, beat } = METERS[meter ?? '4/4'], { divide, level, accent } = this.settings
    const grid = beat / divide, k = Math.ceil((from - 1e-9) / grid), pos = k * grid
    if (pos >= to - 1e-9) return
    const on = (x: number) => Math.abs(pos - Math.round(pos / x) * x) < 1e-6
    const kind = on(bar) ? 0 : on(beat) ? 1 : 2
    // Rounding can put the beat a hair before the block it falls in.
    this.at = Math.max(0, Math.min(BLOCK - 1, off + Math.floor(((pos - from) / (to - from)) * span)))
    this.next = [VOICES[this.settings.sound]?.hz[kind] ?? 1000, level * level * (kind === 0 ? 0.55 + 0.45 * accent : kind === 1 ? 0.55 : 0.25)]
  }
  /** Ends a click that sounds and forgets one that is due. */
  hush() {
    this.at = -1
    this.cut = Math.exp(-1 / (0.0007 * this.rate))
  }
  /** Adds to both sides. False when nothing sounds. */
  render(l: Buf, r: Buf): boolean {
    if (this.at < 0 && this.env < 1e-5) return false
    const { rate } = this
    for (let i = 0; i < BLOCK; i++) {
      if (i === this.at) {
        this.v = VOICES[this.settings.sound] ?? VOICES[0]
        ;[this.hz, this.amp] = this.next
        this.t = this.ph = 0
        this.env = this.cut = 1
        this.at = -1
      }
      if (this.env < 1e-5) continue
      const { rise, fall, ratio, share, noise, drop } = this.v
      this.t += 1 / rate
      const up = this.t < rise
      if (!up) this.env *= Math.exp(-1 / (fall * rate)) * this.cut
      this.ph += (this.hz * (1 + drop * this.env * this.env)) / rate
      const y = (sin1(this.ph) + (share ? share * sin1(this.ph * ratio) : 0) + (noise ? noise * this.rng.bi() : 0)) * (up ? this.t / rise : this.env) * this.amp * 0.5
      l[i] += y
      r[i] += y
    }
    return true
  }
}

export interface PreviewNote { at: number; length: number; note: number; velocity: number }
export interface PreviewJob {
  /** Grows with every preview, so what arrives late for an older one is ignored. */
  id: number
  params: Record<string, number>
  cables: Cable[]
  level: number
  tempo: number
  /** Times in seconds. */
  notes: PreviewNote[]
  /** The sound plays a sample or zones, which are sent on their own. Nothing starts before it is there. */
  sample: boolean
}
/** Longest phrase, longest time to ring on after it, the fade that ends it, and how long it waits for a recording, which can be minutes long. In seconds. */
export const PREVIEW = { phrase: 16, ring: 2.5, fade: 0.8, patience: 30 } as const

/** A part beside the project's that plays one short phrase at a time, never touches the project and always ends. */
export class Preview {
  readonly part: Part
  private job: PreviewJob | null = null
  private ready = false
  /** Seconds since the phrase began, and since the preview was asked for. */
  private t = 0
  private asked = 0
  private begun = false
  private end = 0
  private gain = 0
  private fade = 0
  /** Its own time in sixteenths, so an arpeggio starts on its first note. */
  private beat = 0
  private tempo = 120
  private level = 0
  private rate: number
  constructor(rate: number) {
    this.rate = rate
    this.part = new Part(rate, 4242)
  }
  /** The preview in progress, or 0. */
  get id() {
    return this.job?.id ?? 0
  }
  start(job: PreviewJob) {
    if (job.id < this.id) return
    const level = Math.min(1, Math.max(0, job.level))
    const notes = job.notes.filter((n) => n.at < PREVIEW.phrase).map((n) => ({ ...n, length: Math.min(n.length, PREVIEW.phrase - n.at) }))
    this.job = { ...job, notes, level }
    this.ready = !job.sample
    this.begun = false
    this.asked = 0
    this.end = notes.reduce((m, n) => Math.max(m, n.at + n.length), 0)
    this.part.panic()
    this.part.swap({ ...job, waits: true })
  }
  setSample(id: number, s: SampleData | null) {
    if (!this.job || id !== this.job.id) return
    this.part.setSample(s)
    this.ready = true
  }
  setZones(id: number, z: Ready[], pick: Choice) {
    if (!this.job || id !== this.job.id) return
    this.part.setZones(z, pick)
    this.ready = true
  }
  setLevel(level: number) {
    if (this.job) this.job.level = Math.min(1, Math.max(0, level))
  }
  /** Fades out within a few hundredths of a second. */
  stop() {
    if (!this.job) return
    if (this.begun) this.fade = Math.min(this.fade, -1 / (0.03 * this.rate))
    else this.drop()
  }
  /** Silence at once, behind the short fade every part makes. */
  drop() {
    this.job = null
    this.part.panic()
    // Recordings of a preview that is over need not stay in memory.
    this.part.setZones(null)
  }
  /** Adds one block to both sides. False when nothing sounds. */
  render(l: Buf, r: Buf, volume: number): boolean {
    const { job, part, rate } = this
    if (!job && !part.audible && !part.changing) return false
    const step = BLOCK / rate
    if (job) {
      if (!this.begun) {
        this.asked += step
        if (this.ready && !part.changing) {
          this.begun = true
          part.restart()
          this.t = this.fade = this.beat = 0
          this.gain = 1
          this.level = job.level
          this.tempo = job.tempo
        } else if (this.asked > PREVIEW.patience) this.drop()
      }
      if (this.begun) {
        for (const n of job.notes) {
          const off = (at: number) => Math.max(0, Math.min(BLOCK - 1, Math.floor((at - this.t) * rate)))
          const end = n.at + n.length
          if (end >= this.t && end < this.t + step) part.noteOff(n.note, 1, off(end))
          if (n.at >= this.t && n.at < this.t + step) part.noteOn(n.note, n.velocity, 1, off(n.at))
        }
        this.t += step
        if (this.t > this.end + PREVIEW.ring && !this.fade) this.fade = -1 / (PREVIEW.fade * rate)
      }
    }
    const inc = this.tempo / 15 / rate
    part.render(this.beat, inc, this.tempo, false, -1, false)
    this.beat += inc * BLOCK
    if (this.begun && job) this.level += (job.level - this.level) * 0.08
    const g = this.level ** 2 * 1.25 * volume
    if (part.audible) for (let i = 0; i < BLOCK; i++) {
      this.gain = Math.max(0, this.gain + this.fade)
      l[i] += part.L[i] * g * this.gain
      r[i] += part.R[i] * g * this.gain
    }
    if (job && this.begun && (this.gain === 0 || (this.t > this.end + 0.1 && !part.voiceCount && !part.audible))) this.drop()
    return true
  }
}
