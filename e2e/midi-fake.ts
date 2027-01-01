import type { Page } from '@playwright/test'

interface Fake {
  send(id: string, ...data: number[]): void
  /** Sends messages with times of their own, in ms from now. */
  at(id: string, ms: number, ...data: number[]): void
  plug(id: string, name: string, out?: boolean): void
  unplug(id: string): void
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
    Object.assign(window, { midi: { sent, at, send: (id: string, ...d: number[]) => at(id, 0, ...d), plug: (id: string, name: string, out?: boolean) => { add(id, name, out); access.onstatechange?.() }, unplug: (id: string) => { inputs.delete(id); outputs.delete(`${id}-out`); access.onstatechange?.() } } })
    Object.defineProperty(navigator, 'requestMIDIAccess', { configurable: true, value: async () => access })
    const query = navigator.permissions.query.bind(navigator.permissions)
    navigator.permissions.query = (d) => ((d.name as string) === 'midi' ? Promise.resolve({ state: granted ? 'granted' : 'prompt' } as PermissionStatus) : query(d))
  }, { devices, granted })
  const call = <K extends Exclude<keyof Fake, 'sent'>>(what: K) => (...a: Parameters<Fake[K]>) => page.evaluate(({ what, a }) => ((window as unknown as { midi: Record<string, (...x: unknown[]) => void> }).midi[what])(...a), { what: what as string, a: a as unknown[] })
  return {
    send: call('send'), at: call('at'), plug: call('plug'), unplug: call('unplug'),
    sent: () => page.evaluate(() => (window as unknown as { midi: Fake }).midi.sent),
    /** Pulses of a clock, sent in real time by the page itself. */
    clock: (id: string, bpm: number, beats: number) => page.evaluate(({ id, bpm, beats }) => new Promise<void>((done) => {
      const { midi } = window as unknown as { midi: Fake }, gap = 2500 / bpm, from = performance.now(), all = beats * 24
      let k = 0
      const go = () => { while (k < all && performance.now() >= from + k * gap) { midi.at(id, from + k * gap - performance.now(), 0xf8); k++ } if (k < all) setTimeout(go, 4); else done() }
      go()
    }), { id, bpm, beats }),
  }
}
