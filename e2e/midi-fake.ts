import type { Page } from '@playwright/test'
import { TELE } from '../src/audio/protocol.ts'
import { mustParam } from '../src/spec/instrument.ts'

interface Fake {
  send(id: string, ...data: number[]): void
  /** Sends messages with times of their own, in ms from now. */
  at(id: string, ms: number, ...data: number[]): void
  plug(id: string, name: string, out?: boolean): void
  /** Browsers differ: most take a device off the list, some leave it there and mark it as gone. */
  unplug(id: string, marked?: boolean): void
  sent: { id: string; data: number[]; at: number; now: number }[]
}
/** Puts devices in place of the browser's MIDI, before the page starts. Real devices are never touched. */
export async function fakeMidi(page: Page, devices: Record<string, string>, granted = false) {
  await page.addInitScript(({ devices, granted }) => {
    type In = { id: string; name: string; manufacturer: string; state: string; onmidimessage: ((e: { data: Uint8Array; timeStamp: number }) => void) | null }
    const inputs = new Map<string, In>(), outputs = new Map<string, unknown>(), sent: unknown[] = [], access = { inputs, outputs, onstatechange: null as null | (() => void) }
    const add = (id: string, name: string, out = true) => {
      inputs.set(id, { id, name, manufacturer: 'Fake', state: 'connected', onmidimessage: null })
      if (out) outputs.set(`${id}-out`, { id: `${id}-out`, name, manufacturer: 'Fake', state: 'connected', send: (data: number[], at = 0) => sent.push({ id, data: [...data], at, now: performance.now() }) })
    }
    for (const [id, name] of Object.entries(devices)) add(id, name)
    const at = (id: string, ms: number, ...data: number[]) => inputs.get(id)?.onmidimessage?.({ data: Uint8Array.from(data), timeStamp: performance.now() + ms })
    Object.assign(window, { midi: { sent, at, send: (id: string, ...d: number[]) => at(id, 0, ...d), plug: (id: string, name: string, out?: boolean) => { add(id, name, out); access.onstatechange?.() }, unplug: (id: string, marked = false) => {
      const gone = inputs.get(id)
      if (marked && gone) { gone.state = 'disconnected'; gone.onmidimessage = null } else inputs.delete(id)
      outputs.delete(`${id}-out`)
      access.onstatechange?.()
    } } })
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async () => access })
    const query = navigator.permissions.query.bind(navigator.permissions)
    navigator.permissions.query = (d) => ((d.name as string) === 'midi' ? Promise.resolve({ state: granted ? 'granted' : 'prompt' } as PermissionStatus) : query(d))
  }, { devices, granted })
  const call = <K extends Exclude<keyof Fake, 'sent'>>(what: K) => (...a: Parameters<Fake[K]>) => page.evaluate(({ what, a }) => ((window as unknown as { midi: Record<string, (...x: unknown[]) => void> }).midi[what])(...a), { what: what as string, a: a as unknown[] })
  return {
    send: call('send'), at: call('at'), plug: call('plug'), unplug: call('unplug'),
    sent: () => page.evaluate(() => (window as unknown as { midi: Fake }).midi.sent),
    /** Sends so many messages a second for a time. `of` is the message in JavaScript, with `i` for its number. Resolves with how many went out, and in how many ms. */
    flood: (id: string, perSecond: number, ms: number, of: string) => page.evaluate(({ id, perSecond, ms, of }) => new Promise<[number, number]>((done) => {
      // The page makes them itself: a thousand calls a second from outside would not arrive in time.
      const { midi } = window as unknown as { midi: Fake }, make = new Function('i', `return ${of}`) as (i: number) => number[], from = performance.now(), all = Math.round((perSecond * ms) / 1000)
      let i = 0
      const go = () => {
        while (i < all && performance.now() >= from + (i * 1000) / perSecond) midi.send(id, ...make(i++))
        if (i < all) setTimeout(go, 1); else done([i, performance.now() - from])
      }
      go()
    }), { id, perSecond, ms, of }),
    /** Pulses of a clock, sent in real time by the page itself. */
    clock: (id: string, bpm: number, beats: number) => page.evaluate(({ id, bpm, beats }) => new Promise<void>((done) => {
      const { midi } = window as unknown as { midi: Fake }, gap = 2500 / bpm, from = performance.now(), all = beats * 24
      let k = 0
      const go = () => { while (k < all && performance.now() >= from + k * gap) { midi.at(id, from + k * gap - performance.now(), 0xf8); k++ } if (k < all) setTimeout(go, 4); else done() }
      go()
    }), { id, bpm, beats }),
  }
}

/**
 * Listens at the door of the sound engine: what goes in, and what the audio thread itself reports of the keys it holds and of where its controls stand.
 * So a test knows what sounds without trusting what the page shows. To be called before the page opens.
 */
export async function engineEar(page: Page) {
  await page.addInitScript(() => {
    const ear = { sent: [] as { t: string; at: number; note?: number; part?: number; index?: number; value?: number }[], tele: new Float32Array(0), count: 0 }, Real = window.AudioWorkletNode
    Object.assign(window, { ear })
    if (!Real) return
    window.AudioWorkletNode = class extends Real {
      constructor(...a: ConstructorParameters<typeof AudioWorkletNode>) {
        super(...a)
        const post = this.port.postMessage.bind(this.port) as (m: unknown, x?: Transferable[]) => void
        this.port.addEventListener('message', (e) => { if (e.data.t === 'tele') { ear.tele = e.data.buf.slice(); ear.count++ } })
        this.port.postMessage = ((m: { t: string }, x?: Transferable[]) => { const { t, note, part, index, value } = m as (typeof ear.sent)[number]; if (t !== 'recycle') ear.sent.push({ t, note, part, index, value, at: performance.now() }); post(m, x ?? []) }) as MessagePort['postMessage']
      }
    }
  })
  type Ear = { sent: { t: string; at: number; note?: number; part?: number; index?: number; value?: number }[]; tele: Float32Array; count: number }
  const read = <T>(f: (e: Ear, n: number) => T, n = 0) => page.evaluate(`(${f})(window.ear, ${n})`) as Promise<T>
  return {
    /** Keys that the engine holds down. */
    held: () => read((e, n) => e.tele[n] ?? -1, TELE.held),
    /** Where a control of the chosen instrument stands on the audio thread. */
    param: (id: string) => read((e, n) => e.tele[n] ?? Number.NaN, TELE.params + mustParam(id).index),
    sent: () => read((e) => e.sent),
    clear: () => read((e) => { e.sent.length = 0 }),
  }
}

/**
 * Watches the 3D picture at the graphics card: every movable part is an entry in a list of places that the page uploads when the part has moved.
 * `moved` compares them with those of the last `mark`: which entries are elsewhere, by how many degrees round the axis of the part, and by how many millimetres.
 */
export async function sceneEye(page: Page) {
  await page.addInitScript(() => {
    const G = window.WebGL2RenderingContext?.prototype, now = new Map<number, Float32Array>(), ids = new WeakMap<WebGLBuffer, number>()
    let bound: WebGLBuffer | null = null, next = 0, was = new Map<number, Float32Array>()
    const places = (a: unknown): a is Float32Array => a instanceof Float32Array && a.length >= 16 && a.length % 16 === 0 && [3, 7, 11].every((k) => a[k] === 0) && a[15] === 1 && a[a.length - 1] === 1
    const keep = (a: unknown) => { if (!bound || !places(a)) return; if (!ids.has(bound)) ids.set(bound, next++); now.set(ids.get(bound)!, a.slice()) }
    Object.assign(window, { eye: {
      mark: () => { was = new Map(now) },
      moved: () => {
        const out: { part: string; turn: number; shift: number }[] = []
        for (const [id, a] of now) { const b = was.get(id); if (!b || b === a || b.length !== a.length) continue; for (let i = 0; i < a.length; i += 16) {
          const dot = (x: number, y: number) => a[i + x] * b[i + y] + a[i + x + 1] * b[i + y + 1] + a[i + x + 2] * b[i + y + 2]
          const shift = Math.hypot(a[i + 12] - b[i + 12], a[i + 13] - b[i + 13], a[i + 14] - b[i + 14]) * 1000
          // The most that any of its three axes has turned.
          const turn = Math.max(...[0, 4, 8].map((k) => (Math.acos(Math.max(-1, Math.min(1, dot(k, k)))) * 180) / Math.PI))
          if (turn > 0.2 || shift > 0.02) out.push({ part: `${id}:${i / 16}`, turn, shift })
        } }
        return out
      },
    } })
    if (!G) return
    const { bindBuffer, bufferData, bufferSubData } = G
    G.bindBuffer = function (t, b) { if (t === 0x8892) bound = b; bindBuffer.call(this, t, b) }
    G.bufferData = function (this: WebGL2RenderingContext, ...a: unknown[]) { if (a[0] === 0x8892) keep(a[1]); (bufferData as (...x: unknown[]) => void).apply(this, a) } as typeof bufferData
    G.bufferSubData = function (this: WebGL2RenderingContext, ...a: unknown[]) { if (a[0] === 0x8892) keep(a[2]); (bufferSubData as (...x: unknown[]) => void).apply(this, a) } as typeof bufferSubData
  })
  const call = <T>(what: string) => page.evaluate((what) => (window as unknown as { eye: Record<string, () => unknown> }).eye[what](), what) as Promise<T>
  return { mark: () => call<void>('mark'), moved: () => call<{ part: string; turn: number; shift: number }[]>('moved') }
}
