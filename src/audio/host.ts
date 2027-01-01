import { USER_SAMPLE } from '../dsp/samples.ts'
import type { Score } from '../dsp/score.ts'
import type { SampleData } from '../dsp/voice.ts'
import { PARAMS } from '../spec/instrument.ts'
import { LATE } from '../late.ts'
import { soften } from './edges.ts'
import { type AudioState, Life } from './life.ts'
import { type FromKernel, TELE, type ToKernel } from './protocol.ts'
import { type RenderJob, buffersOf } from './render.ts'
import type { Job, Polish, Reply, Shape, Sound } from './worker.ts'
import workletUrl from './worklet.ts?worker&url'

/** How long the ends of a stretch take to come and go when it is heard on its own, seconds. */
const FADE = 0.002

/** Reading outputLatency in Firefox can deadlock the whole tab while an AudioWorklet starts, so a typical value stands in for it. */
export const FIREFOX = typeof window !== 'undefined' && 'mozInnerScreenX' in window

export type { AudioState }
/** Longest live recording. Fifteen minutes of raw stereo is already about 350 MB. */
export const TAPE_LIMIT = 900
type Pending = { resolve: (r: Reply) => void; reject: (e: Error) => void; progress?: (f: number) => void }
type JobBody = Job extends infer J ? (J extends { id: number } ? Omit<J, 'id'> : never) : never

/** A live recording in the pieces the audio thread sent. */
export interface Take { l: Float32Array[]; r: Float32Array[]; rate: number }
export type { Shape, Sound }
/** Finished sound, one or two channels, at hand or put aside until it is needed. */
export type Rendered = Sound & ({ data: Float32Array<ArrayBuffer>[]; aside?: undefined } | { aside: Blob[]; data?: undefined })

/** One background thread and the jobs waiting on it. */
class Crew {
  private worker: Worker | null = null
  private jobs = new Map<number, Pending>()
  private next = 1
  run(job: JobBody, progress?: (f: number) => void, transfer: Transferable[] = []): Promise<Reply> {
    if (!this.worker) {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
      w.onmessage = (e: MessageEvent<Reply>) => {
        const p = this.jobs.get(e.data.id)
        if (!p) return
        if (e.data.t === 'progress') return p.progress?.(e.data.f)
        this.jobs.delete(e.data.id)
        if (e.data.t === 'error') p.reject(new Error(e.data.message))
        else p.resolve(e.data)
      }
      w.onerror = () => this.stop(new Error(LATE))
      this.worker = w
    }
    const id = this.next++
    return new Promise((resolve, reject) => {
      this.jobs.set(id, { resolve, reject, ...(progress ? { progress } : {}) })
      this.worker!.postMessage({ ...job, id }, transfer)
    })
  }
  stop(why: Error) {
    this.worker?.terminate()
    this.worker = null
    const left = [...this.jobs.values()]
    this.jobs.clear()
    for (const p of left) p.reject(why)
  }
}

/** Owns the audio context, the worklet and the background worker. Nothing here touches React. */
class AudioHost {
  readonly life = new Life({
    build: (ctx) => this.build(ctx),
    drop: () => this.close(),
    ready: (again) => this.onReady(again),
    reports: () => this.teleCount,
    changed: () => { for (const f of this.watchers) f() },
    failed: () => this.onFailed(),
  })
  get state(): AudioState { return this.life.state }
  get error() { return this.life.error }
  get ctx() { return this.life.ctx }
  /** Latest telemetry. Read it inside a frame; it is replaced, never mutated. */
  tele: Float32Array = new Float32Array(TELE.params + PARAMS.length)
  teleAt = 0
  /** Where a song that was just started begins, until the engine reports that it runs. Its last report still names the place where the one before stopped. */
  private begins: number | null = null
  teleCount = 0
  scope: AnalyserNode | null = null
  probe: AnalyserNode | null = null
  /** Everything heard passes here on its way to the speaker, and is measured here. */
  private bus: GainNode | null = null
  onEnded: () => void = () => {}
  onPreviewed: (id: number) => void = () => {}
  private node: AudioWorkletNode | null = null
  /** A recording that is listened to as it is, beside the instrument. */
  private ear: { node: AudioBufferSourceNode; gain: GainNode; from: number; frames: number; loop: boolean; speed: number; at: number } | null = null
  private watchers = new Set<() => void>()
  private frames = new Set<() => void>()
  /** Samples and live recordings. Never cancelled, so stopping an export cannot lose a take. */
  private helper = new Crew()
  private renderer = new Crew()
  private samples = new Map<number, Promise<SampleData | null>>()
  private tape: (Take & { n: number; full: boolean; cut: boolean; done: ((x: Take) => void) | null }) | null = null
  private getScore: () => Score = () => { throw new Error('No project') }
  private onReady: (again: boolean) => void = () => {}
  private onFailed: () => void = () => {}
  /** Called once when a recording reaches its limit. */
  onTapeFull: () => void = () => {}
  /** Called when the engine goes away under a recording. What was recorded until then can still be fetched. */
  onTapeCut: () => void = () => {}

  configure(o: { score: () => Score; ready: (again: boolean) => void; failed: () => void }) {
    this.getScore = o.score
    this.onReady = o.ready
    this.onFailed = o.failed
    this.life.listen()
    // Loaded ahead, so the first tap only has to start it.
    void fetch(workletUrl).then((r) => r.arrayBuffer()).catch(() => {})
  }
  /** Called whenever `state` changes. */
  watch = (f: () => void) => {
    this.watchers.add(f)
    return () => void this.watchers.delete(f)
  }
  /** Called for each telemetry block, about 60 times a second while audio runs. */
  onTele(f: () => void) {
    this.frames.add(f)
    return () => void this.frames.delete(f)
  }
  get rate() {
    return this.ctx?.sampleRate ?? 48000
  }
  /** Round-trip from kernel to speaker as the browser reports it, in seconds. */
  get latency() {
    return this.ctx ? this.ctx.baseLatency + (FIREFOX ? 0.05 : this.ctx.outputLatency || 0) : 0
  }

  /** Call from a user gesture. Resolves true once the engine takes messages, which may be before the browser lets it be heard. */
  start(): Promise<boolean> {
    return this.life.start()
  }
  /** Resolves true once the browser lets sound out, false when it has not after `ms`: whatever was asked for is then too late to be played. */
  heard(ms = 1500): Promise<boolean> {
    const c = this.ctx
    if (!c || c.state === 'running') return Promise.resolve(!!c)
    return new Promise((resolve) => {
      const done = (ok: boolean) => { clearTimeout(t); c.removeEventListener('statechange', see); resolve(ok) }
      const see = () => { if (c.state === 'running') done(true); else if (c.state === 'closed') done(false) }
      const t = setTimeout(() => done(c.state === 'running'), ms)
      c.addEventListener('statechange', see)
    })
  }
  private async build(ctx: AudioContext) {
    await ctx.audioWorklet.addModule(workletUrl)
    if (this.life.ctx !== ctx) return
    const node = new AudioWorkletNode(ctx, 'synth-01', {
      numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 1], processorOptions: { score: this.getScore() },
    })
    node.port.onmessage = (e: MessageEvent<FromKernel>) => { if (this.node === node) this.receive(e.data) }
    node.onprocessorerror = () => { if (this.node === node) this.life.fail('The sound engine stopped.') }
    this.node = node
    this.bus = new GainNode(ctx)
    this.scope = new AnalyserNode(ctx, { fftSize: 4096, smoothingTimeConstant: 0.72 })
    this.probe = new AnalyserNode(ctx, { fftSize: 4096, smoothingTimeConstant: 0.72 })
    node.connect(this.bus, 0)
    this.bus.connect(ctx.destination)
    this.bus.connect(this.scope)
    node.connect(this.probe, 1)
  }
  private close() {
    this.hush()
    this.node = this.scope = this.probe = this.bus = null
    this.teleCount = 0
    this.tele = new Float32Array(TELE.params + PARAMS.length)
    // A take that was running keeps what it has. The next engine knows nothing of it.
    if (this.tape) this.tape.cut = true
    if (this.tape?.done) this.finishTape()
    else if (this.tape) this.onTapeCut()
  }
  /** Highest sample on the output bus in the last 4096, as a level from 0 to 1. This is the digital signal, not what a speaker does with it. */
  peak(): number {
    if (!this.scope) return 0
    const x = new Float32Array(this.scope.fftSize)
    this.scope.getFloatTimeDomainData(x)
    let p = 0
    for (const v of x) p = Math.max(p, Math.abs(v))
    return p
  }
  /** Two soft tones made by the browser itself, past the instrument and its volume. Resolves with the highest level measured on the output bus. */
  async testSound(): Promise<number> {
    if (!(await this.start()) || !this.ctx || !this.bus) return 0
    const ctx = this.ctx, bus = this.bus, t = ctx.currentTime + 0.05
    for (const [i, hz] of [523.25, 783.99].entries()) {
      const o = new OscillatorNode(ctx, { type: 'triangle', frequency: hz }), g = new GainNode(ctx, { gain: 0 }), at = t + i * 0.28
      g.gain.setValueAtTime(0, at)
      g.gain.linearRampToValueAtTime(0.32, at + 0.012)
      g.gain.setTargetAtTime(0, at + 0.09, 0.12)
      o.connect(g).connect(bus)
      o.start(at)
      o.stop(at + 0.9)
      o.onended = () => g.disconnect()
    }
    let top = 0
    for (let i = 0; i < 24; i++) {
      await new Promise((r) => setTimeout(r, 50))
      top = Math.max(top, this.peak())
    }
    this.life.note(`test sound measured ${top.toFixed(3)} on the output bus`)
    return top
  }
  /**
   * Plays a stretch of a recording as it is, past the instrument and its effects, so it is in no recording and no export. Needs a running
   * context. A new one takes the place of the last; `ended` is only called for one that came to its end by itself.
   */
  listen(data: readonly Float32Array[], rate: number, o: { from: number; to: number; loop?: boolean; level: number }, ended: () => void): boolean {
    this.hush()
    const ctx = this.ctx, from = Math.max(0, Math.round(o.from)), to = Math.min(data[0]?.length ?? 0, Math.round(o.to)), n = to - from
    if (!ctx || !this.bus || n < 1) return false
    // Browsers must take buffers from 8 to 96 kHz. Others are played as one of those, at the speed that makes up for it.
    const as = Math.min(96000, Math.max(8000, rate)), buffer = new AudioBuffer({ length: n, numberOfChannels: Math.min(2, data.length), sampleRate: as })
    for (let c = 0; c < buffer.numberOfChannels; c++) { const ch = buffer.getChannelData(c); ch.set(data[c].subarray(from, to)); if (!o.loop) soften(ch, rate * FADE) }
    const node = new AudioBufferSourceNode(ctx, { buffer, loop: !!o.loop, playbackRate: rate / as }), gain = new GainNode(ctx, { gain: 0 }), t = ctx.currentTime + 0.01
    // A stretch may begin and end anywhere in a wave, and a short fade keeps that from clicking. What is heard once carries its fades in
    // itself: a browser that starts it late would otherwise play it while the volume has already gone down. A loop only needs the first.
    if (o.loop) { gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(o.level, t + FADE) } else gain.gain.value = o.level
    node.connect(gain).connect(this.bus)
    const ear = { node, gain, from, frames: n, loop: !!o.loop, speed: rate, at: t }
    node.onended = () => { gain.disconnect(); if (this.ear === ear) { this.ear = null; ended() } }
    this.ear = ear
    node.start(t)
    return true
  }
  /** Ends it within some milliseconds. */
  hush() {
    const e = this.ear
    this.ear = null
    if (!e) return
    const t = e.gain.context.currentTime
    try {
      e.gain.gain.cancelScheduledValues(t)
      e.gain.gain.setTargetAtTime(0, t, 0.004)
      e.node.stop(t + 0.03)
    } catch { e.gain.disconnect() }
  }
  /** The frame of the recording that is heard at this moment, or -1. */
  listening(): number {
    const e = this.ear
    if (!e || !this.ctx) return -1
    const n = Math.max(0, (this.ctx.currentTime - this.latency - e.at) * e.speed)
    return e.from + (e.loop ? n % e.frames : Math.min(n, e.frames))
  }
  send(m: ToKernel, transfer: Transferable[] = []) {
    if (m.t === 'play' && m.from !== null && !this.tele[TELE.playing]) this.begins = m.from - m.countIn
    if (m.t === 'stop') this.begins = null
    this.node?.port.postMessage(m, transfer)
  }
  private receive(m: FromKernel) {
    if (m.t === 'tele') {
      const old = this.tele
      this.tele = m.buf
      this.teleAt = performance.now()
      if (m.buf[TELE.playing]) this.begins = null
      if (this.teleCount++ > 0) this.node?.port.postMessage({ t: 'recycle', buf: old } satisfies ToKernel, [old.buffer])
      for (const f of this.frames) f()
    } else if (m.t === 'ended') this.onEnded()
    else if (m.t === 'previewed') this.onPreviewed(m.id)
    else if (this.tape) {
      this.tape.l.push(m.l)
      this.tape.r.push(m.r)
      this.tape.n += m.l.length
      if (m.last) this.finishTape()
      else if (this.tapeSeconds >= TAPE_LIMIT && !this.tape.full) { this.tape.full = true; this.onTapeFull() }
    }
  }
  private finishTape() {
    const t = this.tape
    this.tape = null
    t?.done?.({ l: t.l, r: t.r, rate: t.rate })
  }
  /** The tempo of another machine that leads, and the speed that keeps the song on its beat. */
  lead: { tempo: number; speed: number } | null = null
  /** Song position the listener hears now, in sixteenths. */
  position(own: number): number {
    const tempo = this.lead?.speed ?? own
    const b = this.tele
    if (!b[TELE.playing]) return this.begins ?? b[TELE.pos]
    const ahead = (performance.now() - this.teleAt) / 1000 - this.latency
    return b[TELE.countIn] > 0 ? b[TELE.pos] - b[TELE.countIn] : Math.max(0, b[TELE.pos] + Math.min(0.1, ahead) * (tempo / 15))
  }
  jack(output: number) {
    return this.tele[TELE.jacks + output] ?? 0
  }
  param(index: number) {
    return this.tele[TELE.params + index]
  }

  startTape() {
    this.tape = { l: [], r: [], n: 0, rate: this.rate, full: false, cut: false, done: null }
    this.send({ t: 'capture', on: true })
  }
  stopTape(): Promise<Take> {
    return new Promise((resolve) => {
      if (!this.tape) return resolve({ l: [], r: [], rate: this.rate })
      this.tape.done = resolve
      if (this.node && !this.tape.cut) this.send({ t: 'capture', on: false })
      else this.finishTape()
    })
  }
  get tapeSeconds() {
    return this.tape ? this.tape.n / this.tape.rate : 0
  }

  // ---- background work --------------------------------------------------------

  /** Abandons the export in progress. */
  cancelRender() {
    this.renderer.stop(new DOMException('Cancelled', 'AbortError'))
  }
  sample(index: number): Promise<SampleData | null> {
    if (index === USER_SAMPLE) return Promise.resolve(null)
    let p = this.samples.get(index)
    if (!p) {
      p = this.helper.run({ t: 'sample', index }).then((r) => (r.t === 'sample' ? r.sample : null))
      p.catch(() => this.samples.delete(index))
      this.samples.set(index, p)
    }
    return p
  }
  async render(job: RenderJob, shape: Shape, progress?: (f: number) => void): Promise<Rendered> {
    const r = await this.renderer.run({ t: 'render', job, shape }, progress, buffersOf(job))
    if (r.t === 'sound') return { ...r.sound, data: r.data }
    if (r.t === 'aside') return { ...r.sound, aside: r.aside }
    throw new Error('Unexpected reply')
  }
  /** Joins the pieces of a live recording and puts it aside. `t` is empty afterwards. */
  async gather(t: Take): Promise<Sound & { aside: Blob[] }> {
    const l = t.l as Float32Array<ArrayBuffer>[], right = t.r as Float32Array<ArrayBuffer>[]
    const r = await this.helper.run({ t: 'take', l, r: right, rate: t.rate }, undefined, [...l, ...right].map((x) => x.buffer))
    if (r.t !== 'aside') throw new Error('Unexpected reply')
    return { ...r.sound, aside: r.aside }
  }
  /** Takes up again what was put aside: as long as `frames`, as loud as wanted, in one channel or two. `keep` is for recordings, which no cancelled export may end. */
  async polish(aside: Blob[], o: Polish, keep = false): Promise<{ data: Float32Array<ArrayBuffer>[]; gain: number }> {
    const r = await (keep ? this.helper : this.renderer).run({ t: 'polish', aside, ...o })
    if (r.t !== 'polished') throw new Error('Unexpected reply')
    return r
  }
  /** Turns the bytes of a file into a Blob with its checksum, for an archive. */
  async seal(bytes: Uint8Array<ArrayBuffer>, type: string): Promise<{ blob: Blob; sum: number }> {
    const r = await this.renderer.run({ t: 'seal', bytes, type }, undefined, [bytes.buffer])
    if (r.t !== 'sealed') throw new Error('Unexpected reply')
    return r
  }
}
export const host = new AudioHost()
