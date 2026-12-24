import { USER_SAMPLE } from '../dsp/samples.ts'
import type { Score } from '../dsp/score.ts'
import type { SampleData } from '../dsp/voice.ts'
import { PARAMS } from '../spec/instrument.ts'
import { type FromKernel, TELE, type ToKernel } from './protocol.ts'
import type { RenderJob } from './render.ts'
import type { WavFormat } from './wav.ts'
import type { Job, Reply } from './worker.ts'
import workletUrl from './worklet.ts?worker&url'

/** Reading outputLatency in Firefox can deadlock the whole tab while an AudioWorklet starts, so a typical value stands in for it. */
export const FIREFOX = typeof window !== 'undefined' && 'mozInnerScreenX' in window

export type AudioState = 'off' | 'starting' | 'running' | 'suspended' | 'unsupported' | 'error'
/** Longest live recording. Fifteen minutes of raw stereo is already about 350 MB. */
export const TAPE_LIMIT = 900
type Pending = { resolve: (r: Reply) => void; reject: (e: Error) => void; progress?: (f: number) => void }
type JobBody = Job extends infer J ? (J extends { id: number } ? Omit<J, 'id'> : never) : never

/** A live recording in the pieces the audio thread sent. */
export interface Take { l: Float32Array[]; r: Float32Array[]; rate: number }
export interface Rendered {
  bytes: Uint8Array<ArrayBuffer>
  seconds: number
  peak: number
}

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
      w.onerror = () => this.stop(new Error('The background worker failed.'))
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
  state: AudioState = 'off'
  error = ''
  ctx: AudioContext | null = null
  /** Latest telemetry. Read it inside a frame; it is replaced, never mutated. */
  tele: Float32Array = new Float32Array(TELE.params + PARAMS.length)
  teleAt = 0
  teleCount = 0
  scope: AnalyserNode | null = null
  probe: AnalyserNode | null = null
  onEnded: () => void = () => {}
  private node: AudioWorkletNode | null = null
  private watchers = new Set<() => void>()
  private frames = new Set<() => void>()
  /** Samples and live recordings. Never cancelled, so stopping an export cannot lose a take. */
  private helper = new Crew()
  private renderer = new Crew()
  private booting: Promise<boolean> | null = null
  private samples = new Map<number, Promise<SampleData | null>>()
  private tape: (Take & { n: number; full: boolean; cut: boolean; done: ((x: Take) => void) | null }) | null = null
  private getScore: () => Score = () => { throw new Error('No project') }
  private onReady: () => void = () => {}
  private onFailed: () => void = () => {}
  /** Called once when a recording reaches its limit. */
  onTapeFull: () => void = () => {}

  configure(o: { score: () => Score; ready: () => void; failed: () => void }) {
    this.getScore = o.score
    this.onReady = o.ready
    this.onFailed = o.failed
    // A finger going down does not count as a user gesture, only lifting it does. So a page whose
    // first touch is a key starts its sound here.
    const wake = () => this.wake()
    for (const t of ['pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(t, wake, { capture: true, passive: true })
  }
  private wake() {
    if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume().catch(() => {})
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
  private set(s: AudioState, error = '') {
    this.state = s
    this.error = error
    for (const f of this.watchers) f()
  }
  get rate() {
    return this.ctx?.sampleRate ?? 48000
  }
  /** Round-trip from kernel to speaker as the browser reports it, in seconds. */
  get latency() {
    return this.ctx ? this.ctx.baseLatency + (FIREFOX ? 0.05 : this.ctx.outputLatency || 0) : 0
  }

  /**
   * Call from a user gesture. Resolves true once the sound engine takes messages, which may be before
   * the browser lets it be heard; every caller during start-up shares the same attempt.
   */
  start(): Promise<boolean> {
    this.wake()
    if (this.booting) return this.booting
    if (this.node) return Promise.resolve(true)
    this.booting = this.boot().finally(() => { this.booting = null })
    return this.booting
  }
  private async boot(): Promise<boolean> {
    if (typeof AudioContext === 'undefined' || typeof AudioWorkletNode === 'undefined') {
      this.set('unsupported', 'This browser cannot run live audio here. Open the page over localhost or HTTPS in a current browser. WAV and MIDI export still work.')
      return false
    }
    this.set('starting')
    try {
      const ctx = new AudioContext({ latencyHint: 'interactive' })
      this.ctx = ctx
      this.wake()
      await ctx.audioWorklet.addModule(workletUrl)
      const node = new AudioWorkletNode(ctx, 'synth-01', {
        numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 1], processorOptions: { score: this.getScore() },
      })
      node.port.onmessage = (e: MessageEvent<FromKernel>) => this.receive(e.data)
      node.onprocessorerror = () => {
        if (this.node !== node) return
        this.close()
        this.set('error', 'The sound engine stopped. Press Play to start it again.')
        this.onFailed()
      }
      this.node = node
      this.scope = new AnalyserNode(ctx, { fftSize: 4096, smoothingTimeConstant: 0.72 })
      this.probe = new AnalyserNode(ctx, { fftSize: 4096, smoothingTimeConstant: 0.72 })
      node.connect(ctx.destination, 0)
      node.connect(this.scope, 0)
      node.connect(this.probe, 1)
      ctx.onstatechange = () => { if (this.ctx === ctx) this.set(ctx.state === 'running' ? 'running' : 'suspended') }
      if (ctx.state === 'running') this.set('running')
      // Resuming takes a moment even when allowed, so only call it paused if it stays that way.
      else setTimeout(() => { if (this.ctx === ctx && this.state === 'starting') this.set(ctx.state === 'running' ? 'running' : 'suspended') }, 600)
      this.onReady()
      return true
    } catch (e) {
      this.close()
      this.set('error', `Audio could not start: ${e instanceof Error ? e.message : String(e)}`)
      return false
    }
  }
  private close() {
    void this.ctx?.close().catch(() => {})
    this.ctx = this.node = this.scope = this.probe = null
    this.teleCount = 0
    this.tele = new Float32Array(TELE.params + PARAMS.length)
    // A take that was running keeps what it has. The next engine knows nothing of it.
    if (this.tape) this.tape.cut = true
    if (this.tape?.done) this.finishTape()
  }
  send(m: ToKernel) {
    this.node?.port.postMessage(m)
  }
  private receive(m: FromKernel) {
    if (m.t === 'tele') {
      const old = this.tele
      this.tele = m.buf
      this.teleAt = performance.now()
      if (this.teleCount++ > 0) this.node?.port.postMessage({ t: 'recycle', buf: old } satisfies ToKernel, [old.buffer])
      for (const f of this.frames) f()
    } else if (m.t === 'ended') this.onEnded()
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
  /** Song position the listener hears now, in sixteenths. */
  position(tempo: number): number {
    const b = this.tele
    if (!b[TELE.playing]) return b[TELE.pos]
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
  async render(job: RenderJob, bits: WavFormat, progress?: (f: number) => void): Promise<Rendered> {
    const r = await this.renderer.run({ t: 'wav', job, bits }, progress)
    if (r.t !== 'wav') throw new Error('Unexpected reply')
    return r
  }
  async encode(t: Take, bits: WavFormat): Promise<Rendered> {
    const x = await this.helper.run({ t: 'encode', ...t, bits }, undefined, [...t.l, ...t.r].map((x) => x.buffer))
    if (x.t !== 'wav') throw new Error('Unexpected reply')
    return x
  }
}
export const host = new AudioHost()
