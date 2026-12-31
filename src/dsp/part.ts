import { INPUTS, MODULES, OUTPUTS, PARAMS, mustParam, outputById } from '../spec/instrument.ts'
import { isStepped, sanitize } from '../spec/values.ts'
import { Chorus, Delay, Drive, Phaser, Reverb, type Resting, hushed, syncedSteps } from './fx.ts'
import { GATED_BY, type Graph, MODULE_INDEX, MODULE_OF_OUTPUT, compile, isVoice } from './graph.ts'
import { BLOCK, MAX_VOICES, Rng, exp2, hash01, onePole, sin1, softClip } from './math.ts'
import type { Choice } from '../sampling/zone.ts'
import { type PartScore, swung, unswung } from './score.ts'
import { type Buf, Env, Filter, Grains, Noise, OscA, OscB, type Params, type SampleData, Sampler } from './voice.ts'
import { Chooser, type Ready, ZoneGrains, ZoneSampler, answers } from './zones.ts'

const P = (id: string) => mustParam(id).index
const IN = (id: string) => INPUTS.find((i) => i.id === id)!.index
const OUT = (id: string) => outputById.get(id)!.index
const M = (id: string) => MODULE_INDEX.get(id)!

const PI = {
  mode: P('control.mode'), glide: P('control.glide'), detune: P('control.detune'), bend: P('control.bend'),
  vLevel: P('vca.level'), vVel: P('vca.velocity'), vSpread: P('vca.spread'), volume: P('master.volume'),
  ua: P('util.a'), ub: P('util.b'), uo: P('util.offset'),
  release: P('env2.release'), arpOn: P('arp.on'), arpMode: P('arp.mode'), arpRate: P('arp.rate'), arpOct: P('arp.octaves'), arpGate: P('arp.gate'), driveOn: P('drive.on'), driveMix: P('drive.mix'),
  mix: ['a', 'b', 'sub', 'noise', 'sampler', 'grains'].map((k) => P(`mixer.${k}`)),
  lfo: [1, 2].map((n) => ({ shape: P(`lfo${n}.shape`), rate: P(`lfo${n}.rate`), depth: P(`lfo${n}.depth`), sync: P(`lfo${n}.sync`) })),
}
const II = {
  aPitch: IN('oscA.pitch'), aFm: IN('oscA.fm'), aPwm: IN('oscA.pwm'), aSync: IN('oscA.sync'),
  bPitch: IN('oscB.pitch'), bFm: IN('oscB.fm'), bScan: IN('oscB.scan'),
  nIn: IN('noise.in'), nTrig: IN('noise.trig'),
  sPitch: IN('sampler.pitch'), sGate: IN('sampler.gate'), sStart: IN('sampler.start'),
  gPitch: IN('grains.pitch'), gPos: IN('grains.position'),
  mix: ['a', 'b', 'sub', 'noise', 'sampler', 'grains'].map((k) => IN(`mixer.${k}`)),
  fIn: IN('filter.in'), fEnv: IN('filter.env'), fCv: IN('filter.cv'),
  e1: IN('env1.gate'), e2: IN('env2.gate'), vIn: IN('vca.in'), vCv: IN('vca.cv'), vAm: IN('vca.am'),
  ua: IN('util.a'), ub: IN('util.b'),
  lfo: [1, 2].map((n) => ({ rate: IN(`lfo${n}.rate`), reset: IN(`lfo${n}.reset`) })),
}
const OI = {
  aSub: OUT('oscA.sub'), a: OUT('oscA.out'), b: OUT('oscB.out'), hold: OUT('noise.hold'), noise: OUT('noise.out'),
  smp: OUT('sampler.out'), gr: OUT('grains.out'), mix: OUT('mixer.out'), filter: OUT('filter.out'),
  e1: OUT('env1.out'), e2: OUT('env2.out'), vca: OUT('vca.out'), ua: OUT('util.a'), ub: OUT('util.b'), us: OUT('util.sum'),
  lfo: [OUT('lfo1.out'), OUT('lfo2.out')],
  pitch: OUT('control.pitch'), gate: OUT('control.gate'), vel: OUT('control.velocity'), mod: OUT('control.mod'),
  rand: OUT('control.random'), clock: OUT('control.clock'),
}
const FX = (['drive', 'phaser', 'chorus', 'delay', 'reverb'] as const).map((id) => ({ id, module: M(id), in: IN(`${id}.in`), out: OUT(`${id}.out`) }))
const LFOS = [M('lfo1'), M('lfo2')], SAMPLER = M('sampler')
const MASTER_IN = IN('master.in')

const ZERO: Buf = new Float32Array(BLOCK)
/** One piece of memory, so that what is read together lies together. */
const blocks = (n: number) => { const all = new ArrayBuffer(n * BLOCK * 4); return Array.from({ length: n }, (_, i) => new Float32Array(all, i * BLOCK * 4, BLOCK)) }

/** One step of an 8 ms glide that ends exactly on its target. */
/** Octaves that a whole slide moves the cutoff of its voice. */
const SLIDE = 2
/** What one finger does to its own note: bend in semitones, pressure 0 to 1, slide -1 to 1. */
export interface Touch { bend?: number; pressure?: number; slide?: number }
const settle = (now: number, to: number, c: number) => (Math.abs(to - now) < 1e-4 ? to : now + (to - now) * c)

/** Echoes repeat freely for this long after the last voice while the song is stopped, then fade out over as long again and a half. */
const ECHO_FREE = 8, ECHO_FADE = 12
const EV = 24
/** One instrument: a patch, its voices and its effects. */
export class Part {
  readonly L = new Float32Array(BLOCK)
  readonly R = new Float32Array(BLOCK)
  readonly outL = blocks(OUTPUTS.length)
  readonly outR = blocks(OUTPUTS.length)
  /** [voice][output] */
  readonly vOut = Array.from({ length: MAX_VOICES }, () => blocks(OUTPUTS.length))
  readonly active = new Uint8Array(MAX_VOICES)
  /** Keys down, oldest first. `used`: the arpeggio has taken it up. `gone`: let go before that. */
  held: { note: number; vel: number; src: number; used?: boolean; gone?: boolean }[] = []
  /** Most recently played voice; the one shown on lamps and used by global control inputs. */
  lead = 0
  bend = 0
  wheel = 0
  /** What fingers do to single notes: for every key its bend in octaves, pressure and slide. The voices glide there. */
  private touches = new Float64Array(128 * 3)
  private touchTo = new Float64Array(MAX_VOICES * 3)
  private touchA = new Float64Array(MAX_VOICES * 3)
  private touchB = new Float64Array(MAX_VOICES * 3)
  /** False as long as no finger has done anything to a note, which spares the work. */
  private touched = false
  /** Voices that are being cut off. */
  private cutting = new Uint8Array(MAX_VOICES)
  /** Peak level per output since last read. */
  readonly peaks = new Float32Array(OUTPUTS.length)
  /** False while the part makes no sound and could be skipped. */
  audible = false

  private base = new Float32Array(PARAMS.length)
  private target = new Float32Array(PARAMS.length)
  private params: Params = { a: new Float32Array(PARAMS.length), b: new Float32Array(PARAMS.length) }
  private stepped = PARAMS.map((p) => isStepped(p) && !p.id.endsWith('.on'))
  private smooth: number
  private graph: Graph = compile([])
  private nextGraph: Graph | null = null
  /** The whole of another sound, waiting for the old one to fade. */
  private nextParams: Float32Array | null = null
  /** Everything that sounds is about to be cleared. */
  private wiping = false
  private duck = 1
  private need = new Uint8Array(MODULES.length)
  private needKey = -1
  private probed = -1
  private vIn = Array.from({ length: MAX_VOICES }, () => blocks(INPUTS.length))
  private gL = blocks(INPUTS.length)
  private gR = blocks(INPUTS.length)

  private fine = false
  /** The project asks for the other DRIVE, which takes over with the next fade. */
  private nextFine = false
  private concert = 0
  private oscA!: OscA
  private oscB!: OscB
  private noise!: Noise
  private sampler!: Sampler
  private grains!: Grains
  private filter!: Filter
  private env1!: Env
  private env2!: Env
  drive!: Drive
  private phaser!: Phaser
  private chorus!: Chorus
  private delay!: Delay
  private reverb!: Reverb

  private sample: SampleData | null = null
  private nextSample: SampleData | null | undefined
  /** Zones of recordings go before the sample. With null there are none, and nothing of them runs. */
  private zones: Ready[] | null = null
  private pick: Choice = 'turn'
  private nextZones: Ready[] | null | undefined
  private zoned!: ZoneSampler
  private cloud!: ZoneGrains
  private chooser: Chooser
  /** The zone chosen for the note of each voice. */
  private zoneAt: (Ready | null)[] = Array(MAX_VOICES).fill(null)
  /** Its key is up, but its zone plays to its end first. */
  private late = new Uint8Array(MAX_VOICES)

  private note = new Int16Array(MAX_VOICES).fill(-1)
  /** The key each voice came from. In the arpeggio it lies `arpUp` semitones below the note. */
  private root = new Int16Array(MAX_VOICES).fill(-1)
  private arpUp = 0
  private gateOn = new Uint8Array(MAX_VOICES)
  private age = new Float64Array(MAX_VOICES)
  private clockAge = 0
  private pitchTo = new Float64Array(MAX_VOICES)
  private pitchNow = new Float64Array(MAX_VOICES)
  private vel = new Float32Array(MAX_VOICES)
  /** Velocity as the amplifier hears it: follows `vel` within a few milliseconds, so a new note on a sounding voice never clicks. */
  private velNow = new Float32Array(MAX_VOICES)
  private rnd = new Float32Array(MAX_VOICES)
  /** Place in the stereo field at full SPREAD, and the gains' position at the start and end of the block. */
  private side = new Float32Array(MAX_VOICES)
  private panA = new Float32Array(MAX_VOICES)
  private panB = new Float32Array(MAX_VOICES)
  private dcX = new Float64Array(MAX_VOICES)
  private dcY = new Float64Array(MAX_VOICES)
  private quiet = new Int32Array(MAX_VOICES)
  /** Fade of a voice whose patch would not end by itself, at the start and end of the block. */
  private fadeA = new Float32Array(MAX_VOICES).fill(1)
  private fadeB = new Float32Array(MAX_VOICES).fill(1)
  /** LFOs led into an effect are heard only while the part plays. */
  /** Song time from which the arpeggio still has to be stepped, after a fade held it up, and the note that fade cut off. */
  private arpFrom = -1
  private arpAgain = -1
  private arpVel = 0
  private playA = 0
  private playB = 0
  private playC: number
  /** Seconds since the last voice ended, while the song is stopped. */
  private rest = 0
  private voicePeak = new Float32Array(MAX_VOICES)
  private evOff = Array.from({ length: MAX_VOICES }, () => new Int32Array(EV))
  private evKind = Array.from({ length: MAX_VOICES }, () => new Uint8Array(EV))
  private evPitch = Array.from({ length: MAX_VOICES }, () => new Float64Array(EV))
  private evVel = Array.from({ length: MAX_VOICES }, () => new Float32Array(EV))
  private evFrom = Array.from({ length: MAX_VOICES }, () => new Float64Array(EV))
  private evN = new Uint8Array(MAX_VOICES)
  private gateNow = new Uint8Array(MAX_VOICES)
  private retrig = new Uint8Array(MAX_VOICES)
  private lastPitch = Number.NaN
  private glideFrom = Number.NaN
  private glideOff = -1
  private notes = 0
  private lastMode = -1
  private wheelA = 0
  private wheelB = 0
  /** Cable amounts at the start and end of the block. */
  private amtA = new Float32Array(INPUTS.length).fill(1)
  private amtB = new Float32Array(INPUTS.length).fill(1)
  private velC: number
  private dcC: number
  private seeded = 0
  private rng: Rng

  private lfoPh = new Float64Array(2)
  private lfoVal = new Float64Array(2)
  private lfoLast = new Float32Array(2)
  /** Raw value at the last sample, and what is left of its last jump. */
  private lfoRaw = new Float64Array(2)
  private lfoStep = new Float64Array(2)
  private stepC: number
  private lfoRng: Rng

  private arpNote = -1
  /** The other notes of a chord struck by the arpeggio. */
  private arpRest: number[] = []
  private arpOff = 0
  private arpIdx = 0
  private arpWas = 0
  /** The sounding arpeggio note came from a key already let go, so it lasts its own length. */
  private arpTap = false
  /** Swing of the song, which the arpeggiator shares. */
  swing = 0.5
  private idleBlocks = 0
  /** Some control is on its way to where it was turned. */
  private moving = true
  private turned = true
  /** The last block left nothing behind that could be heard, and since then the part has been asleep. */
  private hush = false
  asleep = false
  /** For tests: a part that never sleeps early sounds the same. */
  sleeps = true

  readonly rate: number
  private seed: number
  constructor(rate: number, seed: number) {
    this.rate = rate
    this.seed = seed
    this.smooth = 1 - Math.exp(-BLOCK / (0.008 * rate))
    this.playC = 1 - Math.exp(-BLOCK / (0.012 * rate))
    this.velC = onePole(0.0015, rate)
    this.stepC = 1 - this.velC
    this.dcC = 1 - (2 * Math.PI * 5) / rate
    this.build()
    this.rng = new Rng(seed * 31 + 17)
    this.lfoRng = new Rng(seed * 131 + 29)
    this.chooser = new Chooser(seed)
    for (const p of PARAMS) this.base[p.index] = this.target[p.index] = this.params.a[p.index] = this.params.b[p.index] = p.def
  }

  /** Fresh sound modules. Also the way out if a number ever turns infinite: an echo would repeat it for good. */
  private build() {
    const { rate, seed } = this
    this.oscA = new OscA(rate)
    this.oscB = new OscB(rate)
    this.noise = new Noise(rate, seed)
    this.sampler = new Sampler(rate)
    this.grains = new Grains(rate, seed)
    this.zoned = new ZoneSampler(rate)
    this.cloud = new ZoneGrains(rate, seed)
    this.filter = new Filter(rate)
    this.env1 = new Env(rate, 'env1')
    this.env2 = new Env(rate, 'env2')
    this.drive = new Drive(rate)
    this.phaser = new Phaser(rate)
    this.chorus = new Chorus(rate)
    this.delay = new Delay(rate)
    this.reverb = new Reverb(rate)
    this.drive.fine = this.fine
    this.follow(this.fine, this.concert)
  }
  /** What the project says of all its instruments: which DRIVE they have, and how many octaves off 440 Hz they are tuned. */
  follow(fine: boolean, concert: number) {
    this.fine = fine
    // The other DRIVE begins with empty filters. Under a sound that would be a click, so it waits until the part has been faded out for it.
    const b = this.params?.b
    this.nextFine = fine !== this.drive.fine && this.audible && b[PI.driveOn] * b[PI.driveMix] > 0
    if (!this.nextFine) this.drive.fine = fine
    this.concert = concert
    for (const m of [this.oscA, this.oscB, this.sampler, this.grains, this.zoned, this.cloud]) m.concert = concert
  }

  /** `instant` jumps straight to the values, used when loading rather than turning. */
  load(s: Pick<PartScore, 'params' | 'cables'>, instant: boolean) {
    // Right after a panic the old sound still needs its few milliseconds.
    if (instant && this.wiping) return this.swap(s)
    for (const p of PARAMS) {
      const v = sanitize(p, s.params[p.id] ?? p.def)
      this.base[p.index] = v
      this.target[p.index] = v
      if (instant) this.params.a[p.index] = this.params.b[p.index] = v
    }
    this.moving = true
    this.setCables(s, instant)
  }
  setCables(s: Pick<PartScore, 'cables'>, instant = false) {
    const g = compile(s.cables)
    const e = this.graph.edges
    const same = g.edges.every((x, i) => x.src === e[i].src && x.feedback === e[i].feedback)
    // Turning a cable's attenuator needs no fade; moving a plug does.
    if (instant || (same && !this.nextGraph)) {
      this.graph = g
      this.nextGraph = null
      this.needKey = -1
      if (instant) this.jumpAmounts()
    } else this.nextGraph = g
  }
  /** Another sound takes over: the old one fades within a few milliseconds with its echoes and any key held by hand. The sequencer goes on. */
  swap(s: Pick<PartScore, 'params' | 'cables'> & { waits?: boolean }) {
    this.held = this.held.filter((h) => h.src === 1 && !h.gone)
    this.nextParams = new Float32Array(PARAMS.map((p) => sanitize(p, s.params[p.id] ?? p.def)))
    this.nextGraph = compile(s.cables)
    // Its sample is still being made. The old one must not stand in for it.
    if (s.waits) { this.nextSample = null; this.nextZones = null }
    this.wiping = true
  }
  private jumpAmounts() {
    this.graph.edges.forEach((x, i) => { this.amtA[i] = this.amtB[i] = x.amount })
  }
  setParam(index: number, value: number) {
    if (this.nextParams) { this.nextParams[index] = value; return }
    this.moving = true
    this.base[index] = value
    this.target[index] = value
  }
  automate(index: number, value: number) {
    this.moving = true
    this.target[index] = value
  }
  release(index: number) {
    this.moving = true
    this.target[index] = this.base[index]
  }
  setSample(s: SampleData | null, instant = false) {
    if (instant) this.sample = s
    else this.nextSample = s
  }
  /**
   * Other zones, or none. While zones play, new ones take their place at once: a voice goes on where it was, so moving an edge under a held note is
   * heard and does not cut it. Between zones and a sample the instrument fades for a few milliseconds, as between two samples.
   */
  setZones(z: Ready[] | null, pick: Choice = 'turn', instant = false) {
    if (z) this.pick = pick
    if (instant) { this.zones = z; this.nextZones = undefined }
    else if (z && this.zones && this.nextZones === undefined && !this.wiping) {
      this.zones = z
      for (let v = 0; v < MAX_VOICES; v++) { const x = this.zoneAt[v]; this.zoneAt[v] = (x && z.find((y) => y.id === x.id && y.snd === x.snd)) ?? null }
      this.zoned.follow(z)
    } else if (z || this.zones || this.nextZones) this.nextZones = z
  }
  /** What `ready` needs to know of the zones before. */
  get zonesNow(): readonly Ready[] { return this.nextZones ?? this.zones ?? [] }
  /** Where the newest voice that sounds reads: the number of its zone and the frame of the recording. False when no zone is heard. */
  reads(out: Float32Array, at: number): boolean {
    let best = -1
    if (this.zones) for (let v = 0; v < MAX_VOICES; v++) if (this.active[v] && (best < 0 || this.age[v] > this.age[best]) && (this.zoned.frame(v) >= 0 || this.cloud.frame(v) >= 0)) best = v
    const s = best < 0 ? -1 : this.zoned.frame(best), from = s >= 0 && this.need[SAMPLER] ? this.zoned : this.cloud, frame = best < 0 ? -1 : from === this.zoned ? s : this.cloud.frame(best)
    out[at] = frame < 0 ? -1 : from.zone(best)!.id
    out[at + 1] = frame
    return frame >= 0
  }
  value(index: number) {
    return this.params.b[index]
  }

  // ---- notes ----------------------------------------------------------------

  private push(v: number, off: number, kind: number, pitch: number, vel: number, from = pitch) {
    // A full queue gives up its last entry, never the newest: that one decides whether the note is held.
    const n = Math.min(this.evN[v], EV - 1)
    this.evOff[v][n] = off
    this.evKind[v][n] = kind
    this.evPitch[v][n] = pitch
    this.evVel[v][n] = vel
    this.evFrom[v][n] = from
    this.evN[v] = n + 1
  }
  private start(v: number, note: number, pitch: number, vel: number, off: number, retrigger: boolean, from: number, side: number, z: Ready | null = null) {
    if (!this.active[v]) {
      this.active[v] = 1
      this.quiet[v] = 0
      this.fadeA[v] = this.fadeB[v] = 1
      this.oscA.reset(v); this.oscB.reset(v); this.sampler.reset(v); this.grains.reset(v); this.zoned.reset(v); this.cloud.reset(v)
      this.filter.reset(v); this.env1.reset(v); this.env2.reset(v)
      for (const b of this.vOut[v]) b.fill(0)
      this.gateNow[v] = 0
      if (!(this.seeded & (1 << v))) {
        this.oscA.seed(v, this.rng.next())
        this.oscB.seed(v, this.rng.next())
        this.seeded |= 1 << v
      }
      this.pitchNow[v] = Number.NaN
      this.dcX[v] = this.dcY[v] = 0
    }
    this.late[v] = 0
    this.cutting[v] = 0
    this.root[v] = this.arping ? note - this.arpUp : note
    if (this.touched) this.takeTouch(v, this.root[v], retrigger)
    // Tied notes stay in the zone that sounds, if it answers to the new key as well.
    if (this.zones && (retrigger || z !== this.zoneAt[v])) { this.zoneAt[v] = z; this.zoned.expect(v, !!z, retrigger ? -1 : off) }
    this.side[v] = side * (0.35 + 0.65 * (((v >> 1) + 1) / 4))
    this.note[v] = note
    this.gateOn[v] = 1
    this.age[v] = ++this.clockAge
    this.lead = v
    this.push(v, off, retrigger ? 1 : 3, pitch, vel, from)
  }
  /** A voice begins with what the finger on its key does already. Notes of the song have no finger. */
  private takeTouch(v: number, note: number, at: boolean) {
    let live = false
    for (const h of this.held) if (h.note === note && h.src === 0) live = true
    for (let k = 0; k < 3; k++) {
      const t = this.touchTo[v * 3 + k] = live ? this.touches[note * 3 + k] : 0
      if (at) this.touchA[v * 3 + k] = this.touchB[v * 3 + k] = t
    }
  }
  /** Bend in semitones, pressure 0 to 1, slide -1 to 1. A note that begins anew begins straight. */
  touch(note: number, t: Touch, anew = false) {
    const at = note * 3
    if (anew) this.touches.fill(0, at, at + 3)
    if (t.bend !== undefined) this.touches[at] = t.bend / 12
    if (t.pressure !== undefined) this.touches[at + 1] = t.pressure
    if (t.slide !== undefined) this.touches[at + 2] = t.slide
    if (this.touches[at] || this.touches[at + 1] || this.touches[at + 2]) this.touched = true
    // Once only the song holds the key, no finger moves it.
    if (!anew && this.touched && (this.holds(note, 0) || !this.holds(note, 1))) for (let v = 0; v < MAX_VOICES; v++) if (this.active[v] && this.root[v] === note) for (let k = 0; k < 3; k++) this.touchTo[v * 3 + k] = this.touches[at + k]
  }
  private holds(note: number, src: number) { return this.held.some((h) => h.note === note && h.src === src) }
  /** Ends a key without its release, within a few milliseconds. */
  cutNote(note: number, src: number) {
    this.held = this.held.filter((h) => h.note !== note || h.src !== src)
    if (this.held.some((h) => h.note === note)) return
    for (let v = 0; v < MAX_VOICES; v++) if (this.active[v] && this.root[v] === note) { this.stop(v, 0); this.late[v] = 0; this.push(v, 0, 0, 0, 0); this.cutting[v] = 1 }
  }
  private stop(v: number, off: number) {
    if (!this.gateOn[v]) return
    this.gateOn[v] = 0
    if (this.rings(v)) this.late[v] = 1
    else this.push(v, off, 0, 0, 0)
  }
  /** The voice plays a zone that goes on to its end whatever the key does. Not where something other than the key starts the sampler: that would never end. */
  private rings(v: number) {
    // Before the first block it is not known yet which modules are heard. One that is not never gets to its end either.
    return !!this.zoneAt[v]?.whole && !this.zoned.over(v) && !this.graph.edges[II.sGate].patched && (this.needKey < 0 || this.need[SAMPLER] === 1)
  }
  /** Stop: zones that play to their end do not. */
  cut(off = 0) {
    for (let v = 0; v < MAX_VOICES; v++) if (this.late[v]) { this.late[v] = 0; this.push(v, off, 0, 0, 0) }
  }
  private play(note: number, vel: number, off: number) {
    const mode = this.params.b[PI.mode] | 0
    const pitch = (note - 60) / 12
    // All notes struck at one moment glide from the same place: the last note before them.
    if (off !== this.glideOff) {
      this.glideOff = off
      this.glideFrom = this.lastPitch
    }
    const from = Number.isNaN(this.glideFrom) ? pitch : this.glideFrom
    this.lastPitch = pitch
    let z: Ready | null = null
    // Once for each note, also when several voices play it.
    if (this.zones) z = mode === 1 && this.gateOn[0] && this.zoneAt[0] && answers(this.zoneAt[0], note, vel) ? this.zoneAt[0] : this.chooser.choose(this.zones, this.pick, note, vel)
    if (mode === 2) {
      let v = -1
      for (let i = 0; i < MAX_VOICES; i++) if (this.note[i] === note && this.gateOn[i]) v = i
      if (v < 0) for (let i = 0; i < MAX_VOICES && v < 0; i++) if (!this.active[i]) v = i
      if (v < 0) {
        let best = Infinity
        for (let i = 0; i < MAX_VOICES; i++) {
          const score = this.age[i] + (this.gateOn[i] ? 1e9 : 0)
          if (score < best) { best = score; v = i }
        }
      }
      // Sides alternate from note to note, so a single line does not lean to one of them.
      this.start(v, note, pitch, vel, off, true, from, this.notes++ & 1 ? -1 : 1, z)
    } else if (mode === 3) {
      const d = this.params.b[PI.detune]
      for (let i = 0; i < 4; i++) {
        const apart = ((i - 1.5) / 1.5) * d * d * 0.05
        this.start(i, note, pitch + apart, vel, off, true, from + apart, i & 1 ? -1 : 1, z)
      }
      this.lead = 0
    } else this.start(0, note, pitch, vel, off, mode === 0 || !this.gateOn[0], from, 0, z)
  }
  private lift(note: number, off: number) {
    const mode = this.params.b[PI.mode] | 0
    if (mode === 2) {
      for (let v = 0; v < MAX_VOICES; v++) if (this.note[v] === note) this.stop(v, off)
      return
    }
    const last = this.held[this.held.length - 1]
    const n = mode === 3 ? 4 : 1
    if (last && !this.arping) {
      if (this.note[0] !== last.note) this.play(last.note, last.vel, off)
      return
    }
    for (let v = 0; v < n; v++) if (this.note[v] === note || !last) this.stop(v, off)
  }
  private get arping() {
    return this.params.b[PI.arpOn] > 0.5
  }
  /** `src` 0 for live keys, 1 for the sequencer. */
  noteOn(note: number, vel: number, src: number, off = 0) {
    const i = this.held.findIndex((h) => h.note === note && h.src === src)
    if (i >= 0) this.held.splice(i, 1)
    if (this.held.length >= 32) this.held.shift()
    this.held.push({ note, vel, src })
    if (!this.arping) this.play(note, vel, off)
  }
  noteOff(note: number, src: number, off = 0) {
    const i = this.held.findIndex((h) => h.note === note && h.src === src)
    if (i < 0) return
    // A key tapped between two steps of the arpeggio still gets its turn.
    if (this.arping && src === 0 && !this.held[i].used) { this.held[i].gone = true; return }
    this.held.splice(i, 1)
    // The note is the song's alone again, and stands where it was written.
    if (src === 0 && this.touched && this.holds(note, 1)) for (let v = 0; v < MAX_VOICES; v++) if (this.root[v] === note) this.touchTo.fill(0, v * 3, v * 3 + 3)
    if (this.arping || this.held.some((h) => h.note === note)) return
    this.lift(note, off)
  }
  releaseAll(src?: number, off = 0) {
    for (const h of [...this.held]) if (src === undefined || h.src === src) { h.used = true; this.noteOff(h.note, h.src, off) }
    if (src === undefined) for (let v = 0; v < MAX_VOICES; v++) this.stop(v, off)
  }
  /** Moves pending arpeggio times back when the song jumps from its end to its start. */
  wrap(steps: number) {
    this.arpOff -= steps
  }
  /** Keys held while the voice mode changes start again in the new mode; the old voices are let go. */
  private changeMode() {
    const mode = this.params.b[PI.mode]
    if (mode === this.lastMode) return
    const first = this.lastMode < 0
    this.lastMode = mode
    if (first) return
    for (let v = 0; v < MAX_VOICES; v++) this.stop(v, 0)
    this.arpNote = -1
    this.strikeHeld()
  }
  /** Plays the keys that are down once more: all of them in chords, the last one otherwise. */
  private strikeHeld() {
    if (this.arping) return
    for (const h of this.params.b[PI.mode] === 2 ? this.held : this.held.slice(-1)) this.play(h.note, h.vel, 0)
  }
  /** Starts every random source over, so live playback and an export make the same choices. */
  reseed(seed: number) {
    this.seed = seed
    this.seeded = 0
    this.rng.reseed(seed * 31 + 17)
    this.lfoRng.reseed(seed * 131 + 29)
    this.noise.reseed(seed, this.active)
    this.grains.reseed(seed)
    this.cloud.reseed(seed)
    this.chooser.reseed(seed, this.zones, this.nextZones)
    this.notes = 0
    this.lastPitch = Number.NaN
  }
  /** Song start: modulation and chance begin where they begin in an export. */
  restart() {
    this.reseed(this.seed)
    this.lfoPh.fill(0)
    this.lfoVal.fill(0)
    // An export begins here. However long it has been silent before, the part has to stay awake as long as it does there, or its free LFOs would stand still earlier.
    this.idleBlocks = 0
    if (!this.active.some(Boolean)) { this.lfoRaw.fill(0); this.lfoStep.fill(0) }
    // A note that begins inside a block glides for some milliseconds from what its voice had last. In an export that is nothing, so here as well.
    for (let v = 0; v < MAX_VOICES; v++) if (!this.active[v]) this.pitchTo[v] = this.vel[v] = this.velNow[v] = this.rnd[v] = this.panA[v] = this.panB[v] = 0
  }
  /** Silence within a few milliseconds: voices, echoes and reverb. Keys pressed from now on play. */
  panic() {
    this.bend = 0
    this.touches.fill(0)
    this.touchTo.fill(0)
    this.held.length = 0
    this.wiping = true
  }
  private clearEffects() {
    for (const fx of [this.drive, this.phaser, this.chorus, this.delay, this.reverb]) fx.clear()
  }
  /** A voice that is over holds no recording, so that one nobody plays leaves the memory. */
  private letGo(v: number) {
    if (!this.zones) return
    this.zoneAt[v] = null
    this.zoned.reset(v)
    this.cloud.reset(v)
  }
  /** Forgets everything that sounds. */
  private wipe() {
    this.wiping = false
    this.lastPitch = Number.NaN
    this.glideOff = -1
    this.active.fill(0)
    this.gateOn.fill(0)
    this.gateNow.fill(0)
    this.retrig.fill(0)
    this.note.fill(-1)
    this.evN.fill(0)
    this.late.fill(0)
    for (let v = 0; v < MAX_VOICES; v++) this.letGo(v)
    this.arpAgain = this.arpNote
    this.arpNote = -1
    // An LFO led past the amplifier has nothing left to play for. Without this it would sound until its gate had closed.
    this.playA = this.playB = 0
    this.clearEffects()
    for (const v of this.vOut) for (const b of v) b.fill(0)
    for (const b of this.outL) b.fill(0)
    for (const b of this.outR) b.fill(0)
  }

  /** Steps the arpeggiator across [from, to) sixteenths. */
  private arp(from: number, to: number) {
    const on = this.arping, again = this.arpAgain
    this.arpAgain = -1
    if (on !== !!this.arpWas) {
      this.arpWas = on ? 1 : 0
      for (let v = 0; v < MAX_VOICES; v++) this.stop(v, 0)
      this.arpNote = -1
      this.arpIdx = 0
      if (!on) {
        this.held = this.held.filter((h) => !h.gone)
        this.strikeHeld()
      }
    }
    if (!on) return
    const p = this.params.b
    const div = [0.5, 2 / 3, 1, 4 / 3, 2, 3, 4, 6, 8, 16][p[PI.arpRate] | 0]
    // The clock can jump back when playback starts; a note never outlasts its own step.
    if (this.arpOff > from + div * 1.5) this.arpOff = from + div * 1.5
    const span = to - from
    const at = (t: number) => Math.max(0, Math.min(BLOCK - 1, Math.floor(((t - from) / span) * BLOCK)))
    const end = (off: number) => {
      const n = this.arpNote
      this.arpNote = -1
      for (let v = 0; v < MAX_VOICES; v++) if (this.note[v] === n || (this.note[v] >= 0 && this.arpRest.includes(this.note[v]))) this.stop(v, off)
    }
    // Same tolerance at both ends, so a step on a block boundary fires exactly once.
    // Steps are counted on the straight grid and played on the swung one, like the sequencer's.
    const step = Math.ceil((unswung(from, this.swing) - 1e-9) / div) * div, next = swung(step, this.swing)
    if (this.arpNote >= 0 && (this.arpOff < to || !(this.held.length || this.arpTap))) end(at(this.arpOff))
    if (!this.held.length) {
      this.arpIdx = 0
      return
    }
    if (next >= to - 1e-9) {
      if (again >= 0 && from < this.arpOff) { this.play(again, this.arpVel, 0); for (const x of this.arpRest) this.play(x, this.arpVel, 0); this.arpNote = again }
      return
    }
    if (this.arpNote >= 0) end(at(next))
    const mode = p[PI.arpMode] | 0
    const notes = this.arpScratch
    notes.length = 0
    for (const h of this.held) if (!notes.includes(h.note)) notes.push(h.note)
    if (mode !== 3) notes.sort((x, y) => x - y)
    const n = notes.length, oct = p[PI.arpOct] | 0, total = n * oct
    let k = this.arpIdx % total
    if (mode === 1) k = total - 1 - k
    else if ((mode === 2 || mode === 5) && total > 1) {
      const cycle = 2 * total - 2, j = this.arpIdx % cycle
      k = j < total ? j : cycle - j
      if (mode === 5) k = total - 1 - k
    } else if (mode === 6) k = (this.arpIdx % oct) * n
    else if (mode === 4) k = Math.floor(hash01(this.seed, this.arpIdx, 77) * total)
    const root = notes[k % n]
    const note = Math.min(127, root + 12 * Math.floor(k / n))
    const vel = this.held.find((h) => h.note === root)?.vel ?? 0.8
    this.arpUp = note - root
    this.arpIdx++
    this.play(note, vel, at(next))
    this.arpRest.length = 0
    // A sound with one voice can only play the lowest note.
    if (mode === 6 && p[PI.mode] === 2) for (let i = 1; i < n; i++) { const x = Math.min(127, notes[i] + 12 * Math.floor(k / n)); this.arpRest.push(x); this.play(x, vel, at(next)) }
    this.arpNote = note
    this.arpVel = vel
    this.arpOff = swung(step + div * Math.min(0.98, p[PI.arpGate]), this.swing)
    this.arpTap = this.held.some((h) => h.gone)
    if (this.arpTap) this.held = this.held.filter((h) => !h.gone)
    for (const h of this.held) h.used = true
  }
  private arpScratch: number[] = []

  // ---- rendering --------------------------------------------------------------

  private updateNeed(probe: number) {
    const { b, a } = this.params
    let key = probe + 1
    for (let i = 0; i < GATED_BY.length; i++) {
      const g = GATED_BY[i]
      if (g >= 0) key = (key * 2 + (b[g] !== 0 || a[g] !== 0 ? 1 : 0)) % 9007199254740881
    }
    if (key === this.needKey) return
    this.needKey = key
    this.need.fill(0)
    const visit = (m: number) => {
      this.need[m] = 1
      for (const i of MODULES[m].inputs) {
        const e = this.graph.edges[i.index], g = GATED_BY[i.index]
        if (e.src < 0 || (g >= 0 && b[g] === 0 && a[g] === 0)) continue
        const s = MODULE_OF_OUTPUT[e.src]
        if (!this.need[s]) visit(s)
      }
    }
    visit(M('master'))
    this.need[M('control')] = 1
    if (probe >= 0) visit(MODULE_OF_OUTPUT[probe])
  }

  private forVoice(input: number, v: number): Buf {
    const e = this.graph.edges[input]
    if (e.src < 0) return ZERO
    const voiced = isVoice[MODULE_OF_OUTPUT[e.src]]
    const src = voiced ? this.vOut[v][e.src] : this.outL[e.src]
    const stereo = !voiced && OUTPUTS[e.src].type === 'audio'
    const a0 = this.amtA[input], a1 = this.amtB[input]
    if (a0 === 1 && a1 === 1 && !e.feedback && !stereo) return src
    const o = this.vIn[v][input], r = this.outR[e.src], d = (a1 - a0) / BLOCK
    if (stereo) for (let i = 0; i < BLOCK; i++) o[i] = (src[i] + r[i]) * 0.5 * (a0 + d * i)
    else for (let i = 0; i < BLOCK; i++) o[i] = src[i] * (a0 + d * i)
    if (e.feedback) for (let i = 0; i < BLOCK; i++) o[i] = softClip(o[i])
    return o
  }
  /** Fills the stereo input of a global module. Voices are summed for audio; control follows the lead voice. */
  private forGlobal(input: number) {
    const e = this.graph.edges[input]
    const l = this.gL[input], r = this.gR[input]
    l.fill(0); r.fill(0)
    if (e.src < 0) return
    const a0 = this.amtA[input], d = (this.amtB[input] - a0) / BLOCK
    if (!isVoice[MODULE_OF_OUTPUT[e.src]]) {
      const a = this.outL[e.src], b = OUTPUTS[e.src].type === 'audio' ? this.outR[e.src] : a
      for (let i = 0; i < BLOCK; i++) { const m = a0 + d * i; l[i] = a[i] * m; r[i] = b[i] * m }
      // An LFO never rests. Heard through an effect, it would pulse for ever with nothing played.
      if (OI.lfo.includes(e.src) && INPUTS[input].type === 'audio') {
        const dp = (this.playB - this.playA) / BLOCK
        for (let i = 0; i < BLOCK; i++) { const m = this.playA + dp * i; l[i] *= m; r[i] *= m }
      }
    } else if (OUTPUTS[e.src].type === 'audio') {
      const panned = e.src === OI.vca
      for (let v = 0; v < MAX_VOICES; v++) {
        if (!this.active[v]) continue
        const s = this.vOut[v][e.src]
        const x0 = panned ? (this.panA[v] + 1) * 0.7853981634 : 0.7853981634, x1 = panned ? (this.panB[v] + 1) * 0.7853981634 : x0
        const f0 = this.fadeA[v], df = (this.fadeB[v] - f0) / BLOCK
        const l0 = Math.cos(x0), r0 = Math.sin(x0), dl = (Math.cos(x1) - l0) / BLOCK, dr = (Math.sin(x1) - r0) / BLOCK
        let pk = this.voicePeak[v]
        for (let i = 0; i < BLOCK; i++) {
          const y = s[i] * (f0 + df * i), m = y < 0 ? -y : y
          if (m > pk) pk = m
          const z = y * (a0 + d * i)
          l[i] += z * (l0 + dl * i)
          r[i] += z * (r0 + dr * i)
        }
        this.voicePeak[v] = pk
      }
    } else if (this.active[this.lead]) {
      const s = this.vOut[this.lead][e.src], f0 = this.fadeA[this.lead], df = (this.fadeB[this.lead] - f0) / BLOCK
      for (let i = 0; i < BLOCK; i++) l[i] = r[i] = s[i] * (a0 + d * i) * (f0 + df * i)
    }
    if (e.feedback) for (let i = 0; i < BLOCK; i++) { l[i] = softClip(l[i]); r[i] = softClip(r[i]) }
  }

  private control(v: number, from: number, inc: number) {
    const o = this.vOut[v], p = this.params.b
    const pitch = o[OI.pitch], gate = o[OI.gate], velo = o[OI.vel], rand = o[OI.rand]
    const n = this.evN[v]
    const g = p[PI.glide]
    // The dial shows the time to cover 99% of the way.
    const c = g <= 0 ? 1 : onePole(g / 4.6, this.rate)
    const bend = (this.bend * p[PI.bend]) / 12, own0 = this.touchA[v * 3], own = (this.touchB[v * 3] - own0) / BLOCK
    const was = gate[BLOCK - 1]
    let k = 0, now = this.pitchNow[v], to = this.pitchTo[v], fresh = false
    for (let i = 0; i < BLOCK; i++) {
      if (this.retrig[v]) {
        this.retrig[v] = 0
        this.gateNow[v] = 1
      }
      while (k < n && this.evOff[v][k] <= i) {
        const kind = this.evKind[v][k]
        // Lifting a key also cancels a restart still waiting for its one sample of silence.
        if (kind === 0) this.gateNow[v] = this.retrig[v] = 0
        else {
          to = this.evPitch[v][k]
          this.vel[v] = this.evVel[v][k]
          this.rnd[v] = this.rng.bi()
          if (Number.isNaN(now)) {
            now = g > 0 ? this.evFrom[v][k] : to
            fresh = true
            this.velNow[v] = this.vel[v]
            // What came before in this block belongs to nobody: start from the new note's values.
            pitch.fill(now + bend + own0, 0, i)
            velo.fill(this.vel[v], 0, i)
            rand.fill(this.rnd[v], 0, i)
          }
          // A gate that is still up on the sample before drops for one sample, so envelopes restart on time.
          if (kind === 1 && (i > 0 ? gate[i - 1] : was)) { this.gateNow[v] = 0; this.retrig[v] = 1 } else this.gateNow[v] = 1
        }
        k++
      }
      if (c >= 1) now = to
      else {
        now += (to - now) * c
        if (Math.abs(to - now) < 1e-6) now = to
      }
      pitch[i] = (Number.isNaN(now) ? to : now) + bend + (own0 + own * i)
      gate[i] = this.gateNow[v]
      velo[i] = this.vel[v]
      rand[i] = this.rnd[v]
    }
    this.evN[v] = 0
    this.pitchNow[v] = now
    this.pitchTo[v] = to
    const lean = this.zoneAt[v]?.pan ?? 0, spread = p[PI.vSpread] * this.side[v], at = lean ? Math.max(-1, Math.min(1, spread + lean)) : spread
    this.panA[v] = fresh ? at : this.panB[v]
    this.panB[v] = fresh ? at : this.panB[v] + (at - this.panB[v]) * 0.2
    const w0 = this.wheelA, dw = (this.wheelB - w0) / BLOCK, md = o[OI.mod]
    for (let i = 0; i < BLOCK; i++) md[i] = w0 + dw * i
    // Pressure takes what is left of the way of the wheel.
    const pr0 = this.touchA[v * 3 + 1], dp = (this.touchB[v * 3 + 1] - pr0) / BLOCK
    if (pr0 || dp) for (let i = 0; i < BLOCK; i++) md[i] += (1 - md[i]) * (pr0 + dp * i)
    const ck = o[OI.clock]
    for (let i = 0; i < BLOCK; i++) {
      const t = from + inc * i
      ck[i] = t - Math.floor(t) < 0.5 ? 1 : 0
    }
  }

  private voiceModule(m: number, v: number) {
    const o = this.vOut[v], p = this.params
    switch (MODULES[m].id) {
      case 'oscA': this.oscA.process(v, p, this.forVoice(II.aPitch, v), this.forVoice(II.aFm, v), this.forVoice(II.aPwm, v), this.graph.edges[II.aSync].patched ? this.forVoice(II.aSync, v) : null, o[OI.aSub], o[OI.a]); break
      case 'oscB': this.oscB.process(v, p, this.forVoice(II.bPitch, v), this.forVoice(II.bFm, v), this.forVoice(II.bScan, v), o[OI.b]); break
      case 'noise': this.noise.process(v, p, this.graph.edges[II.nIn].patched ? this.forVoice(II.nIn, v) : null, this.forVoice(II.nTrig, v), o[OI.hold], o[OI.noise]); break
      case 'sampler': if (this.zones) this.zoned.process(v, p, this.zoneAt[v], this.forVoice(II.sPitch, v), this.forVoice(II.sGate, v), this.forVoice(II.sStart, v), this.late[v] === 1, o[OI.smp])
        else this.sampler.process(v, p, this.sample, this.forVoice(II.sPitch, v), this.forVoice(II.sGate, v), this.forVoice(II.sStart, v), o[OI.smp]); break
      case 'grains': if (this.zones) this.cloud.process(v, p, this.zoneAt[v], this.forVoice(II.gPitch, v), this.forVoice(II.gPos, v), o[OI.gr])
        else this.grains.process(v, p, this.sample, this.forVoice(II.gPitch, v), this.forVoice(II.gPos, v), o[OI.gr]); break
      case 'mixer': {
        const out = o[OI.mix]
        out.fill(0)
        for (let c = 0; c < 6; c++) {
          const l0 = p.a[PI.mix[c]], l1 = p.b[PI.mix[c]]
          if (l0 === 0 && l1 === 0) continue
          const x = this.forVoice(II.mix[c], v), g0 = l0 * l0, d = (l1 * l1 - g0) / BLOCK
          for (let k = 0; k < BLOCK; k++) out[k] += x[k] * (g0 + d * k)
        }
        break
      }
      case 'filter': this.filter.process(v, p, this.forVoice(II.fIn, v), this.forVoice(II.fEnv, v), this.forVoice(II.fCv, v), o[OI.pitch], o[OI.filter], this.touchA[v * 3 + 2] * SLIDE, this.touchB[v * 3 + 2] * SLIDE); break
      case 'env1': this.env1.process(v, p, this.forVoice(II.e1, v), o[OI.e1]); break
      case 'env2': this.env2.process(v, p, this.forVoice(II.e2, v), o[OI.e2]); break
      case 'vca': {
        const x = this.forVoice(II.vIn, v), cv = this.forVoice(II.vCv, v), am = this.forVoice(II.vAm, v), out = o[OI.vca]
        const sens0 = p.a[PI.vVel], dSens = (p.b[PI.vVel] - sens0) / BLOCK, velo = o[OI.vel], R = this.dcC, vc = this.velC
        const g0 = p.a[PI.vLevel] ** 2 * 1.5, d = (p.b[PI.vLevel] ** 2 * 1.5 - g0) / BLOCK
        let vn = this.velNow[v], x1 = this.dcX[v], y1 = this.dcY[v]
        for (let k = 0; k < BLOCK; k++) {
          const c = cv[k] < 0 ? 0 : cv[k] > 1 ? 1 : cv[k]
          const t = 1 + am[k], sens = sens0 + dSens * k
          vn += (velo[k] - vn) * vc
          // Frequency modulation can park a wave away from zero; only what moves is let through.
          y1 = x[k] - x1 + R * y1
          x1 = x[k]
          out[k] = y1 * c * (g0 + d * k) * (1 - sens + sens * vn * vn) * (t < 0 ? 0 : t > 2 ? 2 : t)
        }
        this.velNow[v] = vn
        this.dcX[v] = x1
        this.dcY[v] = y1
        break
      }
      case 'util': {
        const a = this.forVoice(II.ua, v), b = this.forVoice(II.ub, v), ga = p.b[PI.ua], gb = p.b[PI.ub], of = p.b[PI.uo]
        const oa = o[OI.ua], ob = o[OI.ub], os = o[OI.us]
        for (let k = 0; k < BLOCK; k++) {
          oa[k] = a[k] * ga
          ob[k] = b[k] * gb
          os[k] = oa[k] + ob[k] + of
        }
        break
      }
    }
  }

  private lfo(n: 0 | 1, from: number, inc: number, playing: boolean) {
    const q = PI.lfo[n], p = this.params
    this.forGlobal(II.lfo[n].rate)
    this.forGlobal(II.lfo[n].reset)
    const cv = this.gL[II.lfo[n].rate], rst = this.gL[II.lfo[n].reset]
    const out = this.outL[OI.lfo[n]], shape = p.b[q.shape] | 0, dep = p.b[q.depth]
    const synced = p.b[q.sync] > 0.5
    const period = synced ? syncedSteps(`lfo${n + 1}.rate`, p.b[q.rate]) : 0
    const free = synced ? inc / period : p.b[q.rate] / this.rate
    let ph = this.lfoPh[n], last = this.lfoLast[n], raw = this.lfoRaw[n], rest = this.lfoStep[n]
    const keep = this.stepC
    // Tempo sync follows the song position, so exports and loops always line up.
    if (synced && playing && !this.graph.edges[II.lfo[n].reset].patched && !this.graph.edges[II.lfo[n].rate].patched) ph = (from / period) % 1
    for (let i = 0; i < BLOCK; i++) {
      const before = ph
      const step = cv[i] === 0 ? free : free * exp2(cv[i] * 4)
      ph += step
      if (rst[i] > 0.5 && last <= 0.5) { ph = 0; if (shape === 4) this.lfoVal[n] = this.lfoRng.bi() }
      last = rst[i]
      if (ph >= 1) ph -= Math.floor(ph)
      if (ph < before && shape === 4) this.lfoVal[n] = this.lfoRng.bi()
      let y: number
      switch (shape) {
        case 0: y = sin1(ph); break
        case 1: y = ph < 0.25 ? ph * 4 : ph < 0.75 ? 2 - ph * 4 : ph * 4 - 4; break
        case 2: y = 1 - 2 * ph; break
        case 3: y = ph < 0.5 ? 1 : -1; break
        default: y = this.lfoVal[n]
      }
      // The edges of ramps, squares and steps are rounded over 1.5 ms, or they click wherever they are patched.
      const jump = raw - y
      if (Math.abs(jump) > 0.001 + 7 * step) rest += jump
      rest *= keep
      raw = y
      out[i] = (y + rest) * dep
    }
    this.lfoPh[n] = ph
    this.lfoLast[n] = last
    this.lfoRaw[n] = raw
    this.lfoStep[n] = Math.abs(rest) < 1e-9 ? 0 : rest
  }

  /**
   * Once its key is up, a voice whose patch would sound for ever fades with the release of envelope 2, as any other sound does.
   * Returns whether any voice is left.
   */
  private fadeVoices() {
    const down = Math.exp((-4.6052 * BLOCK) / (this.params.b[PI.release] * this.rate))
    let any = false
    for (let v = 0; v < MAX_VOICES; v++) {
      const f = this.fadeB[v]
      this.fadeA[v] = f
      if (!this.active[v]) continue
      any = true
      if (this.cutting[v]) this.fadeB[v] = f < 1e-5 ? 0 : f * 0.5
      else if (!this.graph.open || this.gateOn[v] || this.gateNow[v]) this.fadeB[v] = settle(f, 1, this.smooth)
      else this.fadeB[v] = f * down < 1e-5 ? 0 : f * down
    }
    return any
  }

  /**
   * Renders one block. `from` is the clock position in sixteenths at the first sample and
   * `inc` its step per sample; the clock runs even while the transport is stopped.
   */
  render(from: number, inc: number, bpm: number, playing: boolean, probe: number, meter: boolean) {
    const { a, b } = this.params
    if (this.moving) {
      // Also when the part sleeps on through it.
      this.turned = true
      this.moving = false
      for (let i = 0; i < b.length; i++) {
        const t = this.target[i], was = b[i]
        a[i] = was
        if (was !== t) {
          this.moving = true
          const n = was + (t - was) * this.smooth
          b[i] = this.stepped[i] || Math.abs(n - t) < 1e-5 * (1 + Math.abs(t)) ? t : n
        }
      }
    }
    this.wheelA = this.wheelB
    this.wheelB = settle(this.wheelB, this.wheel, this.smooth)
    if (this.touched) for (let i = 0; i < this.touchB.length; i++) { this.touchA[i] = this.touchB[i]; this.touchB[i] = settle(this.touchB[i], this.touchTo[i], this.smooth) }
    for (let i = 0; i < INPUTS.length; i++) {
      this.amtA[i] = this.amtB[i]
      this.amtB[i] = settle(this.amtB[i], this.graph.edges[i].amount, this.smooth)
    }
    const wasPlaying = this.fadeVoices()
    this.playA = this.playB
    this.playB = settle(this.playB, wasPlaying ? 1 : 0, this.playC)
    this.rest = wasPlaying || playing ? 0 : this.rest + BLOCK / this.rate
    this.changeMode()
    // What starts while the old sound fades would fade with it, so the arpeggio waits and then catches up.
    if (this.wiping) this.arpFrom = this.arpFrom >= 0 && this.arpFrom < from ? this.arpFrom : from
    else {
      const late = this.arpFrom >= 0 && from - this.arpFrom < 1 && this.arpFrom < from ? this.arpFrom : from
      this.arpFrom = -1
      this.arp(late, from + inc * BLOCK)
    }
    this.glideOff = -1

    let voices = 0
    for (let v = 0; v < MAX_VOICES; v++) voices += this.active[v]
    if (!voices && !this.changing && this.idleBlocks > (6.5 * this.rate) / BLOCK) {
      // Silent for longer than the longest echo: tails have gone, so the part can sleep. What an effect at rest still hides goes too.
      if (this.idleBlocks !== Infinity) this.clearEffects()
      this.idleBlocks = Infinity
      this.L.fill(0)
      this.R.fill(0)
      this.audible = false
      if (probe < 0) { this.asleep = true; return }
    }

    if (this.turned || probe !== this.probed || this.needKey < 0) this.updateNeed(probe)
    this.turned = false
    this.probed = probe
    if (this.asleep = this.sleeps && !voices && this.hush && !this.changing && probe < 0 && this.playA === 0 && this.playB === 0 && !this.graph.loop && this.calm(bpm)) {
      this.doze(from, inc, bpm, playing, meter)
      return
    }
    this.voicePeak.fill(0)
    for (const m of this.graph.order) {
      if (!this.need[m]) continue
      const id = MODULES[m].id
      if (isVoice[m]) {
        for (let v = 0; v < MAX_VOICES; v++) {
          if (!this.active[v]) continue
          if (id === 'control') this.control(v, from, inc)
          else this.voiceModule(m, v)
        }
      } else if (id === 'lfo1') this.lfo(0, from, inc, playing)
      else if (id === 'lfo2') this.lfo(1, from, inc, playing)
      else if (id !== 'master' && id !== 'arp') {
        const f = FX.find((x) => x.id === id)!
        this.forGlobal(f.in)
        const il = this.gL[f.in], ir = this.gR[f.in], ol = this.outL[f.out], or = this.outR[f.out]
        if (id === 'drive') this.drive.process(this.params, il, ir, ol, or)
        else if (id === 'phaser') this.phaser.process(this.params, il, ir, ol, or)
        else if (id === 'chorus') this.chorus.process(this.params, il, ir, ol, or)
        else if (id === 'delay') this.delay.process(this.params, bpm, Math.max(0, Math.min(1, 1 - (this.rest - ECHO_FREE) / ECHO_FADE)), il, ir, ol, or)
        else this.reverb.process(this.params, il, ir, ol, or)
      }
    }
    this.forGlobal(MASTER_IN)
    const v0 = a[PI.volume] ** 2 * 1.4, dv = (b[PI.volume] ** 2 * 1.4 - v0) / BLOCK
    const swap = this.changing
    const l = this.gL[MASTER_IN], r = this.gR[MASTER_IN]
    const dd = 1 / (0.004 * this.rate)
    let peak = 0, sum = 0
    for (let i = 0; i < BLOCK; i++) {
      this.duck = swap ? Math.max(0, this.duck - dd) : Math.min(1, this.duck + dd)
      const g = (v0 + dv * i) * this.duck
      this.L[i] = l[i] * g
      this.R[i] = r[i] * g
      const pk = Math.max(Math.abs(this.L[i]), Math.abs(this.R[i]))
      if (pk > peak) peak = pk
      sum += pk
    }
    if (!Number.isFinite(sum)) {
      this.held.length = 0
      this.wipe()
      this.build()
      // The mix has filters with a memory, so the bad block must not reach it.
      this.L.fill(0)
      this.R.fill(0)
      return
    }
    if (swap && this.duck === 0) {
      const wiped = this.wiping
      if (this.nextFine) { this.nextFine = false; this.drive.fine = this.fine }
      if (wiped) this.wipe()
      if (this.nextParams) {
        for (const x of [this.base, this.target, a, b]) x.set(this.nextParams)
        this.moving = true
        this.nextParams = null
        this.lastMode = b[PI.mode]
        this.arpWas = this.arping ? 1 : 0
      }
      if (this.nextGraph) {
        this.graph = this.nextGraph
        this.jumpAmounts()
      }
      if (this.nextSample !== undefined) {
        this.sample = this.nextSample
        for (let v = 0; v < MAX_VOICES; v++) { this.sampler.reset(v); this.grains.reset(v) }
      }
      if (this.nextZones !== undefined) {
        this.zones = this.nextZones
        // Nobody hears the sample under zones, so it need not stay in memory.
        if (this.zones) this.sample = null
        for (let v = 0; v < MAX_VOICES; v++) {
          this.zoned.reset(v); this.cloud.reset(v); this.sampler.reset(v); this.grains.reset(v)
          // A held note goes on in the new sound.
          const z = this.zoneAt[v] = this.zones && this.active[v] && this.gateOn[v] ? this.chooser.choose(this.zones, this.pick, this.note[v], this.vel[v]) : null
          this.zoned.expect(v, !!z)
        }
      }
      this.nextGraph = null
      this.nextSample = undefined
      this.nextZones = undefined
      this.needKey = -1
      if (wiped) this.strikeHeld()
    }
    for (let v = 0; v < MAX_VOICES; v++) if (this.late[v] && !this.rings(v)) { this.late[v] = 0; this.push(v, 0, 0, 0, 0) }
    // A voice is over once its gate is down and it has been silent for 60 ms, or for longer than the
    // slowest tremolo closes if an envelope is still falling.
    const over = (0.06 * this.rate) / BLOCK, wait = (2.5 * this.rate) / BLOCK
    for (let v = 0; v < MAX_VOICES; v++) {
      if (!this.active[v]) continue
      const down = this.gateNow[v] || this.gateOn[v], gone = !down && this.fadeB[v] === 0
      if (down || (!gone && this.voicePeak[v] > 6e-5)) this.quiet[v] = 0
      else if (gone || ++this.quiet[v] > (this.env1.idle(v) && this.env2.idle(v) ? over : wait)) {
        this.active[v] = 0
        this.note[v] = -1
        this.letGo(v)
        for (const buf of this.vOut[v]) buf.fill(0)
      }
    }
    this.idleBlocks = voices || peak > 1e-5 ? 0 : this.idleBlocks + 1
    this.audible = this.idleBlocks === 0 || peak > 1e-5
    this.hush = false
    if (!voices && this.idleBlocks) {
      this.hush = this.duck === 1
      for (const f of FX) if (this.need[f.module]) {
        this.fx(f.id).listen()
        if (this.hush && !(hushed(this.outL[f.out]) && hushed(this.outR[f.out]))) this.hush = false
      }
    }
    if (meter) this.measure()
  }
  private fx(id: (typeof FX)[number]['id']): Resting {
    return this[id]
  }
  /** Nothing is left in any effect that is in use. */
  private calm(bpm: number) {
    for (const f of FX) if (this.need[f.module] && !this.fx(f.id).calm(this.params, bpm)) return false
    return true
  }
  /**
   * A block without a sound, for next to nothing. Only what would be heard in the next note goes on: the LFOs, and the slow turning
   * inside the effects. A note wakes the part in the block it falls in, and finds everything as if it had never slept.
   */
  private doze(from: number, inc: number, bpm: number, playing: boolean, meter: boolean) {
    this.L.fill(0)
    this.R.fill(0)
    for (const m of this.graph.order) if (this.need[m]) {
      if (m === LFOS[0]) this.lfo(0, from, inc, playing)
      else if (m === LFOS[1]) this.lfo(1, from, inc, playing)
      else for (const f of FX) if (f.module === m) {
        this.fx(f.id).rest(this.params, bpm)
        this.outL[f.out].fill(0)
        this.outR[f.out].fill(0)
      }
    }
    this.idleBlocks++
    this.audible = false
    if (meter) this.measure()
  }
  /** Peaks for the lamps beside the jacks. */
  private measure() {
    for (const m of this.graph.order) {
      const live = this.need[m] === 1
      for (const o of MODULES[m].outputs) {
        const s = isVoice[m] ? (this.active[this.lead] ? this.vOut[this.lead][o.index] : ZERO) : this.outL[o.index]
        let pk = live ? this.peaks[o.index] : 0
        if (live) for (let i = 0; i < BLOCK; i += 4) { const y = Math.abs(s[i]); if (y > pk) pk = y }
        this.peaks[o.index] = pk
      }
    }
  }
  /** The old sound is still fading, so nothing new is heard yet. */
  get changing() {
    return this.wiping || this.nextFine || this.nextGraph !== null || this.nextSample !== undefined || this.nextZones !== undefined
  }
  /** The signal at any output jack, for the scope. */
  tap(output: number): Buf {
    const m = MODULE_OF_OUTPUT[output]
    if (!isVoice[m]) return this.outL[output]
    return this.active[this.lead] ? this.vOut[this.lead][output] : ZERO
  }
  /** Keys down, by hand or by the song. */
  get heldCount() {
    return this.held.reduce((n, h) => n + (h.gone ? 0 : 1), 0)
  }
  get voiceCount() {
    let n = 0
    for (let v = 0; v < MAX_VOICES; v++) n += this.active[v]
    return n
  }
}
