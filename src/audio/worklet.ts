/// <reference types="@types/audioworklet" />
import { BLOCK } from '../dsp/math.ts'
import { Rack } from '../dsp/rack.ts'
import { MAX_PARTS, type Score, slotOf } from '../dsp/score.ts'
import { warmTables } from '../dsp/tables.ts'
import { OUTPUTS, PARAMS } from '../spec/instrument.ts'
import { type FromKernel, TELE, type ToKernel, fill } from './protocol.ts'

const TELE_SIZE = TELE.params + PARAMS.length
const CAPTURE = 8192

class Synth01 extends AudioWorkletProcessor {
  private rack: Rack
  private pool: Float32Array[] = []
  private since = 0
  private interval = Math.round(sampleRate / 60)
  private busy = 0
  private span = 0
  private load = 0
  private capL: Float32Array | null = null
  private capR: Float32Array | null = null
  private capN = 0
  /** Frames of the engine's present block that the browser has had. */
  private given = BLOCK
  /** The preview last reported to be in progress. */
  private previewed = 0
  private now: () => number

  constructor(o?: AudioWorkletNodeOptions) {
    super()
    warmTables()
    this.rack = new Rack(sampleRate, (o!.processorOptions as { score: Score }).score, MAX_PARTS)
    for (let i = 0; i < 4; i++) this.pool.push(new Float32Array(TELE_SIZE))
    const perf = (globalThis as { performance?: { now(): number } }).performance
    // Safari and Firefox have no clock finer than Date here; averaged over a second it is still fair.
    this.now = perf ? () => perf.now() : () => Date.now()
    this.port.onmessage = (e: MessageEvent<ToKernel>) => this.receive(e.data)
  }
  private send(m: FromKernel, transfer: Transferable[] = []) {
    this.port.postMessage(m, transfer)
  }
  private sampleOf(m: Extract<ToKernel, { t: 'sample' | 'previewSample' }>) {
    return m.data ? { data: m.data, rate: m.rate, root: m.root, ...(m.slices ? { slices: m.slices } : {}) } : null
  }
  private receive(m: ToKernel) {
    const r = this.rack
    switch (m.t) {
      case 'score': r.setScore(m.score, m.instant); break
      case 'arrange': r.setArrangement(fill(m.score, r.score)); break
      case 'cue': r.setCue(m.cue); break
      case 'cables': r.parts[m.part].setCables(m); break
      case 'param': r.parts[m.part].setParam(m.index, m.value); break
      case 'sample': r.setSample(m.part, this.sampleOf(m)); break
      case 'sounds':
        if (m.drop) r.dropSounds(m.drop)
        if (m.add) r.addSounds(m.add)
        break
      case 'zones': r.setZones(m.part, m.zones); break
      case 'swap': r.swap(m.part, m); break
      case 'on': r.liveOn(m.part, m.note, m.vel, m.touch); break
      case 'touch': r.touch(m.part, m.note, m.touch); break
      case 'cut': r.liveCut(m.part, m.note); break
      case 'follow': r.follow = m.lead; break
      case 'off': r.liveOff(m.part, m.note); break
      case 'skip': r.skip(m.part, m.pattern, m.id, m.at); break
      case 'bend': r.parts[m.part].bend = m.value; break
      case 'wheel': r.parts[m.part].wheel = m.value; break
      case 'play': r.play(m.from ?? undefined, m.countIn); break
      case 'stop': r.stop(); break
      case 'panic': r.panic(); break
      case 'click':
        if (!m.settings.on) r.metronome.hush()
        r.metronome.settings = m.settings
        break
      case 'mute': r.muted = m.on; break
      case 'preview': r.preview.start(m.job); break
      case 'previewSample': r.preview.setSample(m.id, this.sampleOf(m)); break
      case 'previewZones': r.previewZones(m.id, m.zones); break
      case 'previewLevel': r.preview.setLevel(m.level); break
      case 'previewStop': r.preview.stop(); break
      case 'focus': r.focus = m.part; r.parts[m.part].peaks.fill(0); break
      case 'probe': r.probe = m.output; break
      case 'capture':
        if (m.on) { this.capL = new Float32Array(CAPTURE); this.capR = new Float32Array(CAPTURE); this.capN = 0 } else this.flush(true)
        break
      case 'recycle': if (m.buf.length === TELE_SIZE && this.pool.length < 8) this.pool.push(m.buf)
    }
  }
  private flush(last: boolean) {
    if (!this.capL || !this.capR) return
    const l = last ? this.capL.slice(0, this.capN) : this.capL, r = last ? this.capR.slice(0, this.capN) : this.capR
    this.send({ t: 'capture', l, r, last }, [l.buffer, r.buffer])
    this.capL = last ? null : new Float32Array(CAPTURE)
    this.capR = last ? null : new Float32Array(CAPTURE)
    this.capN = 0
  }
  /** Makes one block, and puts it on the tape while a recording runs. */
  private next() {
    const r = this.rack
    r.render(true)
    if (!this.capL || !this.capR) return
    this.capL.set(r.L, this.capN)
    this.capR.set(r.R, this.capN)
    this.capN += BLOCK
    if (this.capN >= CAPTURE) this.flush(false)
  }
  process(_in: Float32Array[][], outputs: Float32Array[][]): boolean {
    const t0 = this.now()
    const [main, probe] = outputs
    const n = main[0].length, r = this.rack
    // The engine makes blocks of its own size. What the browser did not ask for yet waits in them for the next time.
    for (let at = 0; at < n;) {
      if (this.given === BLOCK) { this.next(); this.given = 0 }
      const from = this.given, many = Math.min(BLOCK - from, n - at), right = main[1] ?? main[0], tap = probe && r.tap()
      if (many === BLOCK) {
        main[0].set(r.outL, at)
        right.set(r.outR, at)
        if (tap) probe[0].set(tap, at)
      } else for (let i = 0; i < many; i++) {
        main[0][at + i] = r.outL[from + i]
        right[at + i] = r.outR[from + i]
        if (tap) probe[0][at + i] = tap[from + i]
      }
      this.given += many
      at += many
    }
    if (r.ended) { r.ended = false; this.send({ t: 'ended' }) }
    if (r.preview.id !== this.previewed) {
      if (this.previewed) this.send({ t: 'previewed', id: this.previewed })
      this.previewed = r.preview.id
    }
    this.since += n
    this.span += n
    if (this.since >= this.interval) this.report()
    this.busy += this.now() - t0
    if (this.span >= sampleRate) {
      this.load = this.busy / ((this.span / sampleRate) * 1000)
      this.busy = this.span = 0
    }
    return true
  }
  private report() {
    this.since = 0
    const b = this.pool.pop()
    if (!b) return
    const r = this.rack, f = r.parts[r.focus]
    b[TELE.pos] = r.pos
    b[TELE.playing] = r.playing ? 1 : 0
    b[TELE.clock] = r.clock % 1024
    b[TELE.peakL] = r.peak[0]
    b[TELE.peakR] = r.peak[1]
    b[TELE.reduction] = r.limiter.reduction
    b[TELE.voices] = f.voiceCount
    b[TELE.load] = this.load
    b[TELE.scene] = r.score.mode === 'song' ? r.sceneAt(r.pos).index : -1
    b[TELE.countIn] = r.remainingCountIn
    b[TELE.allVoices] = r.parts.reduce((n, p) => n + p.voiceCount, r.preview.part.voiceCount)
    b[TELE.held] = r.parts.reduce((n, p) => n + p.heldCount, 0)
    b[TELE.preview] = r.preview.id
    f.reads(b, TELE.zone)
    r.peak.fill(0)
    r.limiter.reduction = 1
    for (let k = 0; k < MAX_PARTS; k++) b[TELE.parts + k] = k < r.score.parts.length ? r.partPeak[slotOf(r.score, k)] : 0
    r.partPeak.fill(0)
    for (let i = 0; i < OUTPUTS.length; i++) { b[TELE.jacks + i] = f.peaks[i]; f.peaks[i] = 0 }
    for (let i = 0; i < PARAMS.length; i++) b[TELE.params + i] = f.value(i)
    this.send({ t: 'tele', buf: b }, [b.buffer])
  }
}
registerProcessor('synth-01', Synth01)
