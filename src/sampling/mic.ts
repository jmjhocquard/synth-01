/**
 * The microphone, open only between `open` and `close`. What it takes in goes nowhere but into the take: it is not played back and not stored
 * until somebody keeps it. Everything of the browser comes in through `Ways`, so that the tests can be a device that is refused, missing or pulled out.
 */
import workletUrl from './mic.worklet.ts?worker&url'

/** Seconds after which a take ends by itself. */
export const MIC_LIMIT = 180
/** Frames in a whole block; see mic.worklet.ts. */
const BLOCK_FRAMES = 2048
export type MicProblem = 'refused' | 'missing' | 'busy' | 'unsupported' | 'failed'
export interface Treat { echo: boolean; noise: boolean; gain: boolean }
/** What browsers do to a voice in a call. It harms music, so all of it is off until it is asked for. */
export const PLAIN: Treat = { echo: false, noise: false, gain: false }
export interface Take { data: Float32Array<ArrayBuffer>[]; rate: number }
/** Why a microphone let go by itself. */
export type Ended = 'limit' | 'unplugged' | 'hidden'
export interface Ways {
  ask(c: MediaStreamConstraints): Promise<MediaStream>
  /** Starts handing over blocks of one or two channels, and says at which rate. `back` returns the arrays of a block that was read; `rest` asks for what has come in since, which arrives as a shorter one. */
  listen(s: MediaStream, block: (d: Float32Array[]) => void): Promise<{ rate: number; back: (d: Float32Array[]) => void; rest: () => void; end: () => void }>
}
export const problemOf = (e: unknown): MicProblem => {
  const n = (e as Error)?.name
  return n === 'NotAllowedError' || n === 'SecurityError' ? 'refused' : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'missing' : n === 'NotReadableError' || n === 'AbortError' ? 'busy' : n === 'NotSupportedError' || n === 'TypeError' ? 'unsupported' : 'failed'
}
export const SAYS: Record<MicProblem, string> = {
  refused: 'The browser does not let this page use the microphone. Allow it in the site settings, beside the address of the page, then try again.',
  missing: 'No microphone was found. Plug one in, or choose another, then try again.',
  busy: 'The microphone is there, but it does not answer. Another program may be using it. Close that program, then try again.',
  unsupported: 'This browser cannot record from a microphone on this page. An up-to-date browser over a secure connection can.',
  failed: 'The microphone could not be opened. Try again, or load the page again.',
}

interface Session { type: string }
const session = () => (navigator as Navigator & { audioSession?: Session }).audioSession
const browser: Ways = {
  ask(c) {
    if (!navigator.mediaDevices?.getUserMedia) return Promise.reject(new DOMException('', 'NotSupportedError'))
    return navigator.mediaDevices.getUserMedia(c)
  },
  async listen(stream, block) {
    const rate = stream.getAudioTracks()[0]?.getSettings().sampleRate
    // At the rate of the microphone nothing has to be converted. Where that is not allowed, the browser converts.
    let ctx: AudioContext
    try { ctx = new AudioContext(rate ? { sampleRate: rate } : undefined) } catch { ctx = new AudioContext() }
    try {
      await ctx.audioWorklet.addModule(workletUrl)
      if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 3000))])
      let from: MediaStreamAudioSourceNode
      try { from = ctx.createMediaStreamSource(stream) } catch (e) {
        // Firefox takes a microphone only at the rate of its output.
        void ctx.close()
        ctx = new AudioContext()
        await ctx.audioWorklet.addModule(workletUrl)
        if (ctx.sampleRate === rate) throw e
        from = ctx.createMediaStreamSource(stream)
      }
      const node = new AudioWorkletNode(ctx, 'synth-01-mic', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 2, channelCountMode: 'max' })
      node.port.onmessage = (e: MessageEvent<Float32Array[]>) => block(e.data)
      from.connect(node).connect(ctx.destination)
      return { rate: ctx.sampleRate, back: (d) => node.port.postMessage(d, d.map((x) => x.buffer)), rest: () => node.port.postMessage('rest'), end: () => { node.port.onmessage = null; from.disconnect(); node.disconnect(); void ctx.close().catch(() => {}) } }
    } catch (e) { void ctx.close().catch(() => {}); throw e }
  },
}

export class Mic {
  private stream: MediaStream | null = null
  private line: Awaited<ReturnType<Ways['listen']>> | null = null
  private blocks: Float32Array[][] | null = null
  private frames = 0
  private top = 0
  private turn = 0
  private rested: (() => void) | null = null
  private was: string | null = null
  /** Called when it lets go by itself. The take made up to then comes along, if one was being made. */
  onEnd: (why: Ended, take: Take | null) => void = () => {}
  private readonly ways: Ways
  constructor(ways: Ways = browser) { this.ways = ways }
  get opened() { return !!this.line }
  get recording() { return !!this.blocks }
  get seconds() { return this.line ? this.frames / this.line.rate : 0 }
  /** The highest level since it was last asked for, 0 to 1. */
  level(): number { const v = this.top; this.top = 0; return v }
  /** The name of the microphone in use, and its id. Browsers tell them only while one is open. */
  get device() { const t = this.stream?.getAudioTracks()[0]; return t ? { name: t.label, id: t.getSettings?.().deviceId ?? '' } : null }

  /** Asks for the microphone and opens it. Null when it is open, and otherwise why it is not. A later `open` or `close` overtakes it: then false. */
  async open(treat: Treat = PLAIN, device = ''): Promise<MicProblem | null | false> {
    this.close()
    const mine = ++this.turn, s = session()
    let stream: MediaStream | null = null
    try {
      if (s) { this.was = s.type; s.type = 'play-and-record' }
      stream = await this.ways.ask({ audio: { echoCancellation: treat.echo, noiseSuppression: treat.noise, autoGainControl: treat.gain, channelCount: { ideal: 2 }, ...(device ? { deviceId: { exact: device } } : {}) } })
      // Closed while the browser was still asking: whatever it gives now is let go at once.
      if (mine !== this.turn) { drop(stream); return false }
      this.stream = stream
      const line = await this.ways.listen(stream, (d) => this.take(d))
      if (mine !== this.turn) { line.end(); drop(stream); return false }
      this.line = line
      for (const t of stream.getAudioTracks()) t.onended = () => this.end('unplugged')
      return null
    } catch (e) {
      if (stream) drop(stream)
      if (mine !== this.turn) return false
      this.close()
      return problemOf(e)
    }
  }
  private take(d: Float32Array[]) {
    // Shorter than the others: the answer to `rest`. Its memory is not wanted back.
    const last = d[0].length < BLOCK_FRAMES
    let top = 0
    for (const x of d) for (const v of x) { const a = Math.abs(v); if (a > top) top = a }
    this.top = Math.max(this.top, top)
    if (!this.blocks) return void (last || this.line?.back(d))
    if (d[0].length) this.blocks.push(d)
    this.frames += d[0].length
    if (last) this.rested?.()
    if (this.seconds >= MIC_LIMIT) this.end('limit')
  }
  record() {
    if (!this.line) return
    this.blocks = []
    this.frames = 0
  }
  /** Ends the take and hands it over. The microphone stays open for another one until `close`. Null when nothing arrived. */
  stop(): Take | null {
    const { blocks, line, frames } = this
    this.blocks = null
    this.frames = 0
    if (!blocks?.length || !line) return null
    const data = blocks[0].map((_, c) => { const x = new Float32Array(frames); let at = 0; for (const b of blocks) { x.set(b[c], at); at += b[c].length } return x })
    // A microphone with one channel arrives as two that are the same.
    const [l, r] = data
    return { data: r && l.some((v, i) => v !== r[i]) ? data : [l], rate: line.rate }
  }
  /** As `stop`, with the last few milliseconds that are still on their way. The microphone may be let go meanwhile; the take is then what had arrived. */
  async finish(): Promise<Take | null> {
    if (this.line && this.blocks) {
      let timer: ReturnType<typeof setTimeout> | undefined
      const line = this.line
      await new Promise<void>((done) => { this.rested = done; line.rest(); timer = setTimeout(done, 250) })
      clearTimeout(timer)
      this.rested = null
    }
    return this.stop()
  }
  /** Lets go of the microphone at once. A take under way is lost, so whoever wants it calls `stop` first. */
  close() {
    this.turn++
    this.blocks = null
    this.frames = this.top = 0
    this.line?.end()
    this.line = null
    if (this.stream) drop(this.stream)
    this.stream = null
    const s = session()
    if (s && this.was !== null) { try { s.type = this.was } catch { /* The next tap asks for playback again. */ } this.was = null }
  }
  /** Ends because of something that happened, not because somebody pressed Stop. */
  end(why: Ended) {
    if (!this.stream) return
    const take = this.stop()
    this.close()
    this.onEnd(why, take)
  }
}
function drop(s: MediaStream) { for (const t of s.getTracks()) { t.onended = null; t.stop() } }
