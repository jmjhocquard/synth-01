import workletUrl from '../../../src/audio/worklet.ts?worker&url'
import { type FromKernel, TELE, type ToKernel } from '../../../src/audio/protocol.ts'
import { DEMOS } from '../../../src/content/demos.ts'
import { presetById, wires } from '../../../src/content/presets.ts'
import { builtinSample } from '../../../src/dsp/samples.ts'
import type { Note, PartScore, Pattern, Score } from '../../../src/dsp/score.ts'
import { PARAMS, paramById } from '../../../src/spec/instrument.ts'

/** What can run on the page: the steps the reader sets, the instruments of a song together, or the whole song. */
export type Run = 'notes' | 'mix' | 'song'
export interface Meter { run: Run; /** In sixteenths from where it began. */ at: number; scene: number; levels: readonly number[] }

/** The bare voice that the knobs and switches of the page turn. It has a seat of its own behind the four of the song. */
const BARE = 4
const song = DEMOS[0].build(), init = presetById.get('init')!
const silent: Pattern = { length: 16, notes: [], lanes: [] }
const parts: (PartScore & { slot: number })[] = [
  ...song.parts.map((p, slot) => ({ ...p, slot })),
  { slot: BARE, params: { ...init.params, 'lfo1.depth': 0 }, cables: wires('lfo1.out>filter.cv'), patterns: [silent], active: 0, level: 0.62, pan: 0, mute: false, solo: false },
]
/** The instrument whose steps stand on the page, and its pitches. */
const LEAD = 2

/** The engine of the studio itself: the same worklet, told what to do in the same words. */
class Sound {
  private ctx: AudioContext | null = null
  private node: AudioWorkletNode | null = null
  private ready: Promise<void> | null = null
  private run: Run | null = null
  private steps: readonly Note[] = []
  private muted = new Set<number>()
  onMeter: (m: Meter | null) => void = () => {}

  /** Call from a press. The first one takes a moment: the engine is only loaded when somebody wants to hear it. */
  start(): Promise<void> {
    this.ctx ??= new AudioContext({ latencyHint: 'interactive' })
    void this.ctx.resume()
    return (this.ready ??= this.build(this.ctx).catch((e) => { this.ready = null; void this.ctx?.close(); this.ctx = null; throw e }))
  }
  private async build(ctx: AudioContext) {
    // The address in the joined page is relative to this file, while the browser would read it from the page.
    await ctx.audioWorklet.addModule(new URL(workletUrl, import.meta.url))
    const node = this.node = new AudioWorkletNode(ctx, 'synth-01', { numberOfInputs: 0, numberOfOutputs: 2, outputChannelCount: [2, 1], processorOptions: { score: this.score() } })
    node.port.onmessage = (e: MessageEvent<FromKernel>) => this.hear(e.data)
    node.connect(ctx.destination, 0)
    for (const p of parts) {
      const s = p.params['mixer.sampler'] > 0 || p.params['mixer.grains'] > 0 ? builtinSample(p.params['sampler.sample']) : null
      if (s) this.send({ t: 'sample', part: p.slot, data: s.data, rate: s.rate, root: s.root, ...(s.slices ? { slices: s.slices } : {}) })
    }
  }
  private send(m: ToKernel, transfer: Transferable[] = []) { this.node?.port.postMessage(m, transfer) }
  private score(): Score {
    const { run } = this
    return {
      tempo: song.tempo, swing: run === 'notes' ? 0.5 : song.swing, seed: song.seed, volume: song.volume, fine: true, mode: run === 'song' ? 'song' : 'pattern', loopSong: false,
      scenes: song.scenes.map((s) => ({ ...s, patterns: [...s.patterns, -1] })),
      parts: parts.map((p, i) => {
        const own = run === 'notes' && i === LEAD
        return { ...p, patterns: own ? [{ length: 16, notes: [...this.steps], lanes: [] }] : p.patterns, active: 0, mute: run === 'mix' ? this.muted.has(i) : run === 'notes' && (i === 0 || i === 1) }
      }),
    }
  }
  private hear(m: FromKernel) {
    if (m.t === 'ended') this.stop()
    if (m.t !== 'tele') return
    const b = m.buf
    if (this.run) this.onMeter({ run: this.run, at: b[TELE.pos], scene: b[TELE.scene], levels: parts.slice(0, BARE).map((_, i) => b[TELE.parts + i]) })
    this.send({ t: 'recycle', buf: b }, [b.buffer])
  }

  get running() { return this.run }
  play(run: Run) {
    this.send({ t: 'stop' })
    this.run = run
    this.send({ t: 'score', score: this.score(), instant: true })
    this.send({ t: 'play', from: 0, countIn: 0 })
  }
  stop() {
    this.run = null
    this.send({ t: 'stop' })
    this.onMeter(null)
  }
  /** The notes of the sixteen steps. They take their place at once, also while they play. */
  setSteps(pitches: readonly (number | null)[]) {
    this.steps = pitches.flatMap((pitch, i): Note[] => (pitch === null ? [] : [{ id: i + 1, start: i, length: 0.9, pitch, velocity: i % 4 ? 0.62 : 0.8, accent: false, probability: 1 }]))
    if (this.run === 'notes') this.send({ t: 'score', score: this.score(), instant: false })
  }
  mute(i: number, on: boolean) {
    if (on) this.muted.add(i); else this.muted.delete(i)
    if (this.run === 'mix') this.send({ t: 'score', score: this.score(), instant: false })
  }
  /** A control of the bare voice, by its name on the instrument and in its own unit. */
  param(id: string, value: number) {
    parts[BARE].params[id] = value
    this.send({ t: 'param', part: BARE, index: PARAMS.indexOf(paramById.get(id)!), value })
  }
  on(note: number, vel = 0.8, bare = false) { this.send({ t: 'on', part: bare ? BARE : 0, note, vel }) }
  off(note: number, bare = false) { this.send({ t: 'off', part: bare ? BARE : 0, note }) }
}
export const sound = new Sound()
