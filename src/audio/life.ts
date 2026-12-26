/**
 * Keeps one AudioContext alive and says truthfully whether it is. Phones stop, refuse and silently freeze contexts, and a
 * promise that resolved proves nothing, so "running" here means: the clock moves and the sound engine keeps reporting.
 */
export type AudioState = 'off' | 'starting' | 'running' | 'suspended' | 'interrupted' | 'unsupported' | 'error'

const LOOK = 250
/** Looks in a row without a moving clock before the context counts as frozen, and without a report before the engine does. */
const FROZEN = 4, MUTE = 16
/** A tap that did not bring the sound back within this many ms lets the next tap build a new context. */
const PATIENCE = 1500
const SETTLE = 600, LOAD_LIMIT = 15000

interface Session { type: string; state?: string }
const session = () => (navigator as Navigator & { audioSession?: Session }).audioSession
/** iPads say they are Macs, but no Mac has a touch screen. */
export const isIos = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

/**
 * iOS plays Web Audio as "ambient" sound, which the ring/silent switch mutes while everything still says it is running
 * (WebKit bugs 237322 and 251532). An instrument is media, so the page asks for media playback. Versions before 16.4 have no
 * way to ask; there, a silent looping media element beside the context has the same effect.
 */
class Route {
  private el: HTMLAudioElement | null = null
  how: 'session' | 'element' | 'none' = 'none'
  claim(note: (s: string) => void) {
    const s = session()
    if (s) {
      // While the microphone is open (sampling/mic.ts), asking for playback alone would end it.
      if (s.type === 'play-and-record') return
      if (this.how === 'session' && s.type === 'playback') return
      try { s.type = 'playback' } catch (e) { note(`audio session refused: ${e}`) }
      if (this.how !== 'element') note(`audio session is ${s.type}`)
      if (s.type === 'playback') { this.how = 'session'; return }
    }
    if (isIos()) {
      if (!this.el) {
        const el = new Audio(new URL('./silence.wav', document.baseURI).href)
        el.loop = true
        el.setAttribute('playsinline', '')
        el.disableRemotePlayback = true
        this.el = el
        this.how = 'element'
      }
      if (this.el.paused) this.el.play().then(() => note('media element plays'), (e: Error) => note(`media element refused: ${e.name}`))
    }
  }
  rest() { this.el?.pause() }
}

export interface LifeParts {
  /** Loads the engine into a new context. */
  build(ctx: AudioContext): Promise<void>
  /** Forgets everything that belonged to the context. */
  drop(): void
  /** Called once the engine takes messages. `again` when it replaces one that was in use. */
  ready(again: boolean): void
  /** How many reports the engine has sent so far. */
  reports(): number
  changed(): void
  failed(): void
}

export class Life {
  state: AudioState = 'off'
  error = ''
  ctx: AudioContext | null = null
  /** What happened, for the diagnostics page. Stays on the device. */
  readonly log: { at: number; text: string }[] = []
  starts = 0
  repairs = 0
  readonly route = new Route()
  private built = false
  private booting: Promise<boolean> | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private clock = -1
  private reports = -1
  private still = 0
  private mute = 0
  private asked = 0
  private bootAt = 0
  private mended = false
  /** Between the pause and the resume of a repair the browser's own state means nothing. */
  private mending = false
  private stuck = false

  private readonly parts: LifeParts
  constructor(parts: LifeParts) {
    this.parts = parts
  }

  note(text: string) {
    this.log.push({ at: Math.round(performance.now()), text })
    if (this.log.length > 60) this.log.shift()
  }
  private set(s: AudioState, error = '') {
    if (s === this.state && error === this.error) return
    this.note(error ? `${s}: ${error}` : s)
    this.state = s
    this.error = error
    this.parts.changed()
  }

  /** Listens for gestures and for the page coming back. */
  listen() {
    // Putting a finger down is no user activation, only lifting it is. Every such event gets a chance.
    for (const t of ['pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(t, () => this.gesture(), { capture: true, passive: true })
    const back = () => {
      if (document.visibilityState === 'hidden') { this.route.rest(); return }
      if (!this.ctx) return
      this.note('page is back')
      this.still = this.mute = 0
      this.mended = false
      this.route.claim((x) => this.note(x))
      if (this.ctx.state !== 'running') this.resume()
    }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('pageshow', back)
  }

  /** Call from a user gesture. Resolves true once the engine takes messages, which may be before it can be heard. */
  start(): Promise<boolean> {
    this.route.claim((x) => this.note(x))
    if (this.ctx && this.ctx.state !== 'running') this.resume()
    if (this.booting) return this.booting
    if (this.built) return Promise.resolve(true)
    this.booting = this.boot().finally(() => { this.booting = null })
    return this.booting
  }
  /** Throws the context away and builds a new one. Call from a user gesture. */
  restart(): Promise<boolean> {
    if (this.booting) return this.booting
    this.note('building a new context')
    this.close()
    return this.start()
  }

  /** Any tap or key while the sound should be running and is not. */
  gesture() {
    const c = this.ctx
    // The press that started the sound may have been no user activation, and a call can stop the element while the context goes on.
    if (c) this.route.claim((x) => this.note(x))
    if (!c || !this.built || (this.state === 'running' && c.state === 'running')) {
      if (c && c.state !== 'running') this.resume()
      return
    }
    // A repair that has had its moment and did not help is not worth another wait: whoever taps now wants sound now.
    const repaired = this.mended && !this.mending && this.state !== 'starting' && performance.now() - this.bootAt > SETTLE
    if (this.stuck || repaired) { void this.restart(); return }
    if (c.state === 'running') return
    if (this.asked && performance.now() - this.asked > PATIENCE) { void this.restart(); return }
    if (!this.asked) this.asked = performance.now()
    this.resume()
  }
  private resume() {
    const c = this.ctx
    if (!c || c.state === 'closed') return
    c.resume().catch((e: Error) => {
      if (this.ctx === c) this.note(`resume refused: ${e.name}`)
    })
  }

  private async boot(): Promise<boolean> {
    if (typeof AudioContext === 'undefined' || typeof AudioWorkletNode === 'undefined') {
      this.set('unsupported', typeof AudioContext === 'undefined' && isIos()
        ? 'This browser has no Web Audio. Lockdown Mode switches it off: allow this site in Settings, Privacy & Security, Lockdown Mode. WAV and MIDI export still work.'
        : 'This browser cannot run live audio here. Open the page over HTTPS in a current browser. WAV and MIDI export still work.')
      return false
    }
    this.set('starting')
    this.bootAt = performance.now()
    let limit: ReturnType<typeof setTimeout> | undefined
    try {
      const c = new AudioContext({ latencyHint: 'interactive' })
      this.ctx = c
      this.asked = this.still = this.mute = 0
      this.stuck = this.mended = this.mending = false
      this.clock = this.reports = -1
      this.note(`context made: ${c.state}, ${c.sampleRate} Hz`)
      c.onstatechange = () => { if (this.ctx === c) { this.note(`context ${c.state}`); this.look(true) } }
      if (c.state !== 'running') this.resume()
      await Promise.race([
        this.parts.build(c),
        new Promise((_, no) => { limit = setTimeout(() => no(new Error('loading took too long. Check the connection.')), LOAD_LIMIT) }),
      ])
      if (this.ctx !== c) return false
      this.built = true
      this.note(`engine loaded in ${Math.round(performance.now() - this.bootAt)} ms`)
      this.timer ??= setInterval(() => this.look(false), LOOK)
      this.parts.ready(this.starts++ > 0)
      return true
    } catch (e) {
      this.fail(`Sound could not start: ${e instanceof Error ? e.message : String(e)}`)
      return false
    } finally {
      clearTimeout(limit)
    }
  }

  /** Compares clock and reports with the last look. `quick` looks only follow the browser's own state. */
  private look(quick: boolean) {
    const c = this.ctx
    if (!c || !this.built || this.mending) return
    if (c.state === 'closed') return this.fail('The browser closed the sound output.')
    if (c.state !== 'running') {
      this.still = this.mute = 0
      this.clock = -1
      // Resuming takes a moment even when allowed, so it only counts as paused if it stays that way.
      if ((this.state === 'starting' || this.mended) && performance.now() - this.bootAt < SETTLE) return
      return this.set((c.state as string) === 'interrupted' ? 'interrupted' : 'suspended')
    }
    if (quick || document.visibilityState === 'hidden') return
    const t = c.currentTime, n = this.parts.reports(), moved = this.clock >= 0 && t !== this.clock, told = n !== this.reports
    const first = this.clock < 0
    this.clock = t
    this.reports = n
    if (first) return
    this.still = moved ? 0 : this.still + 1
    this.mute = told ? 0 : this.mute + 1
    if (moved && told) {
      this.asked = 0
      this.stuck = this.mended = false
      return this.set('running')
    }
    if (this.still >= FROZEN) return this.mend(c)
    if (moved && this.mute >= MUTE) this.fail('The sound engine stopped answering.')
  }
  /** The context says it runs but its clock stands still: pausing and resuming restarts the device. A tap must do it if that fails. */
  private mend(c: AudioContext) {
    this.still = 0
    this.set('interrupted')
    if (this.mended) { this.stuck = true; return }
    this.mended = this.mending = true
    this.repairs++
    this.note('clock frozen, pausing and resuming')
    c.suspend().catch(() => {})
    setTimeout(() => {
      if (this.ctx !== c) return
      this.mending = false
      this.bootAt = performance.now()
      this.resume()
    }, 240)
  }

  fail(why: string) {
    this.close()
    this.set('error', why)
    this.parts.failed()
  }
  private close() {
    const c = this.ctx
    this.ctx = null
    this.built = false
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    if (c) {
      c.onstatechange = null
      void c.close().catch(() => {})
    }
    this.parts.drop()
  }
}
