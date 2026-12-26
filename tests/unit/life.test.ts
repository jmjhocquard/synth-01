import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Life } from '../../src/audio/life.ts'

/** Stands in for the browser's context. Tests decide how it misbehaves. */
class FakeContext {
  static made: FakeContext[] = []
  /** Whether resume() is allowed, and whether it ever answers. */
  static allow = true
  static answer = true
  /** Contexts made while this is set report "running" with a clock that stands still. */
  static freeze = false
  state = 'suspended'
  sampleRate = 48000
  onstatechange: (() => void) | null = null
  frozen = FakeContext.freeze
  calls: string[] = []
  private base = 0
  private since = 0
  constructor() { FakeContext.made.push(this) }
  get currentTime() { return this.state === 'running' && !this.frozen ? this.base + (performance.now() - this.since) / 1000 : this.base }
  to(state: string) {
    this.base = this.currentTime
    this.since = performance.now()
    this.state = state
    this.onstatechange?.()
  }
  resume() {
    this.calls.push('resume')
    if (!FakeContext.answer) return new Promise<void>(() => {})
    if (!FakeContext.allow) return Promise.reject(Object.assign(new Error('no'), { name: 'InvalidStateError' }))
    if (this.state !== 'running') this.to('running')
    return Promise.resolve()
  }
  suspend() { this.calls.push('suspend'); this.to('suspended'); return Promise.resolve() }
  close() { this.calls.push('close'); this.state = 'closed'; return Promise.resolve() }
}
type Listener = () => void
let on: Map<string, Listener[]>, life: Life, seen: string[], ready: boolean[], failed: number, load: () => Promise<void>, talking: boolean, audioSession: { type: string } | undefined
const fire = (t: string) => { for (const f of on.get(t) ?? []) f() }
const tap = () => { for (const t of ['pointerup', 'touchend', 'click']) fire(t) }
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const last = () => FakeContext.made.at(-1)!
const page = { visibilityState: 'visible', baseURI: 'https://example.test/', addEventListener: (t: string, f: Listener) => on.set(t, [...(on.get(t) ?? []), f]) }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] })
  on = new Map(); seen = []; ready = []; failed = 0; talking = true; audioSession = { type: 'auto' }
  load = () => Promise.resolve()
  Object.assign(FakeContext, { made: [], allow: true, answer: true, freeze: false })
  page.visibilityState = 'visible'
  vi.stubGlobal('window', page)
  vi.stubGlobal('document', page)
  vi.stubGlobal('navigator', { userAgent: 'iPhone', maxTouchPoints: 5, get audioSession() { return audioSession } })
  vi.stubGlobal('AudioContext', FakeContext)
  vi.stubGlobal('AudioWorkletNode', class {})
  life = new Life({
    build: () => load(), drop: () => {}, ready: (again) => ready.push(again), failed: () => failed++,
    // The engine reports about 60 times a second while the clock moves.
    reports: () => (talking && life.ctx ? Math.floor(life.ctx.currentTime * 60) : 0),
    changed: () => seen.push(life.state),
  })
  life.listen()
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

it('says running only once the clock moves and the engine reports', async () => {
  const ok = life.start()
  expect(life.state).toBe('starting')
  expect(await ok).toBe(true)
  expect(last().state).toBe('running')
  expect(life.state).toBe('starting')
  await wait(600)
  expect(life.state).toBe('running')
  expect(seen).toEqual(['starting', 'running'])
})
it('asks iOS for media playback before the context exists, so the silent switch does not mute it', async () => {
  let at = ''
  const Fake = class extends FakeContext { constructor() { super(); at = audioSession!.type } }
  vi.stubGlobal('AudioContext', Fake)
  await life.start()
  expect(at).toBe('playback')
  audioSession!.type = 'auto'
  fire('pageshow')
  expect(audioSession!.type).toBe('playback')
})
it('leaves the audio session alone while the microphone is open, and asks for playback again afterwards', async () => {
  await life.start()
  audioSession!.type = 'play-and-record'
  tap()
  fire('pageshow')
  expect(audioSession!.type).toBe('play-and-record')
  // The microphone puts back what was there. Whatever that was, coming back to the page asks for playback.
  audioSession!.type = 'auto'
  fire('pageshow')
  expect(audioSession!.type).toBe('playback')
})
it('plays a silent media element on iOS versions that have no audio session', async () => {
  audioSession = undefined
  const played: string[] = []
  vi.stubGlobal('Audio', class { paused = true; loop = false; src: string; constructor(src: string) { this.src = src } setAttribute() {} pause() { this.paused = true } play() { this.paused = false; played.push(this.src); return Promise.resolve() } })
  await life.start()
  expect(played).toEqual(['https://example.test/silence.wav'])
  expect(life.route.how).toBe('element')
})
it('asks again for media playback when the first press was no user activation, and when a call stopped it', async () => {
  audioSession = undefined
  let allowed = false, playing = 0
  const made: { paused: boolean }[] = []
  vi.stubGlobal('Audio', class { paused = true; loop = false; constructor() { made.push(this) } setAttribute() {} pause() { this.paused = true } play() { if (!allowed) return Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' })); this.paused = false; playing++; return Promise.resolve() } })
  // Putting a finger on a piano key starts the sound, but only lifting it counts as a gesture.
  await life.start()
  await wait(600)
  expect([life.state, playing]).toEqual(['running', 0])
  allowed = true
  tap()
  expect(playing).toBe(1)
  made[0].paused = true
  tap()
  expect([playing, made.length]).toEqual([2, 1])
})
it('falls back to the media element when the audio session cannot be changed', async () => {
  audioSession = Object.freeze({ type: 'ambient' })
  let playing = 0
  vi.stubGlobal('Audio', class { paused = true; setAttribute() {} pause() {} play() { this.paused = false; playing++; return Promise.resolve() } })
  await life.start()
  expect([life.route.how, playing]).toEqual(['element', 1])
})
it('starts one context however many times it is asked', async () => {
  let done = () => {}
  load = () => new Promise((r) => { done = r })
  const all = [life.start(), life.start(), life.start()]
  tap()
  await wait(100)
  done()
  expect(await Promise.all(all)).toEqual([true, true, true])
  expect(await life.start()).toBe(true)
  expect(FakeContext.made).toHaveLength(1)
  expect(ready).toEqual([false])
})
it('a finger going down is refused, lifting it starts the sound', async () => {
  FakeContext.answer = false
  await life.start()
  await wait(1000)
  expect(life.state).toBe('suspended')
  FakeContext.answer = true
  tap()
  await wait(600)
  expect(life.state).toBe('running')
  expect(FakeContext.made).toHaveLength(1)
})
it('gives up on a download that hangs, and a second try works', async () => {
  load = () => new Promise(() => {})
  const first = life.start()
  await wait(15100)
  expect(await first).toBe(false)
  expect(life.state).toBe('error')
  expect(life.error).toContain('too long')
  expect(last().calls).toContain('close')
  load = () => Promise.resolve()
  expect(await life.start()).toBe(true)
  await wait(600)
  expect(life.state).toBe('running')
})
it('reports a failed download and can be started again', async () => {
  load = () => Promise.reject(new Error('404'))
  expect(await life.start()).toBe(false)
  expect([life.state, life.error, failed]).toEqual(['error', 'Sound could not start: 404', 1])
  load = () => Promise.resolve()
  expect(await life.start()).toBe(true)
})
it('tells an interruption from a pause, and comes back when the page does', async () => {
  await life.start()
  await wait(600)
  FakeContext.allow = false
  last().to('interrupted')
  expect(life.state).toBe('interrupted')
  FakeContext.allow = true
  fire('visibilitychange')
  await wait(600)
  expect(life.state).toBe('running')
  last().to('suspended')
  expect(life.state).toBe('suspended')
})
it('builds a new context when taps cannot wake the old one', async () => {
  await life.start()
  await wait(600)
  FakeContext.allow = false
  last().to('interrupted')
  tap()
  await wait(400)
  tap()
  expect(FakeContext.made).toHaveLength(1)
  await wait(1600)
  expect(life.log.some((x) => x.text === 'resume refused: InvalidStateError')).toBe(true)
  FakeContext.allow = true
  tap()
  await wait(600)
  expect(FakeContext.made).toHaveLength(2)
  expect(FakeContext.made[0].calls.at(-1)).toBe('close')
  expect(life.state).toBe('running')
  expect(ready).toEqual([false, true])
})
it('does the same when resume never answers', async () => {
  await life.start()
  await wait(600)
  FakeContext.answer = false
  last().to('interrupted')
  tap()
  await wait(1600)
  FakeContext.answer = true
  tap()
  await wait(600)
  expect([FakeContext.made.length, life.state]).toEqual([2, 'running'])
})
it('repairs a context that claims to run while its clock stands still', async () => {
  await life.start()
  await wait(600)
  const c = last(), suspend = c.suspend.bind(c)
  c.to('running')
  c.frozen = true
  c.suspend = () => { c.frozen = false; return suspend() }
  await wait(1250)
  expect(life.state).toBe('interrupted')
  await wait(1200)
  expect(life.state).toBe('running')
  expect([life.repairs, FakeContext.made.length]).toEqual([1, 1])
})
it('leaves a clock that stays frozen to the next tap, which builds a new context', async () => {
  await life.start()
  await wait(600)
  last().to('running')
  last().frozen = true
  await wait(6000)
  expect(life.state).toBe('interrupted')
  expect(life.repairs).toBe(1)
  expect(FakeContext.made).toHaveLength(1)
  tap()
  await wait(600)
  expect([FakeContext.made.length, life.state]).toEqual([2, 'running'])
})
it('does not ignore a tap that comes soon after a repair that failed', async () => {
  await life.start()
  await wait(600)
  last().to('running')
  last().frozen = true
  // Frozen for a second, then paused and resumed; the page has not given up on the repair yet.
  while (life.repairs === 0) await wait(50)
  await wait(240 + 650)
  expect(FakeContext.made).toHaveLength(1)
  tap()
  await wait(600)
  expect([FakeContext.made.length, life.state]).toEqual([2, 'running'])
})
it('notices an engine that stopped answering', async () => {
  await life.start()
  await wait(600)
  talking = false
  await wait(5000)
  expect([life.state, life.error, failed]).toEqual(['error', 'The sound engine stopped answering.', 1])
})
it('does not judge a page that is out of sight', async () => {
  await life.start()
  await wait(600)
  page.visibilityState = 'hidden'
  fire('visibilitychange')
  last().to('running')
  last().frozen = true
  await wait(20000)
  expect(life.repairs).toBe(0)
  last().frozen = false
  page.visibilityState = 'visible'
  fire('visibilitychange')
  await wait(600)
  expect(life.state).toBe('running')
})
it('says so when the browser has no live audio, and points to Lockdown Mode on iOS', async () => {
  vi.stubGlobal('AudioContext', undefined)
  expect(await life.start()).toBe(false)
  expect(life.state).toBe('unsupported')
  expect(life.error).toContain('Lockdown Mode')
})
