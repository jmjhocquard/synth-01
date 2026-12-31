/** Findings of the second look at MIDI: messages that come back, settings from another computer, and leaving. */
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TELE } from '../../src/audio/protocol.ts'

const wire = vi.hoisted(() => ({ sent: [] as { t: string; note?: number }[], tele: new Float32Array(300), hear: [] as (() => void)[], page: {} as Record<string, () => void> }))
vi.mock('../../src/audio/host.ts', () => ({
  FIREFOX: false,
  host: { state: 'running', tele: wire.tele, position: () => wire.tele[0], configure() {}, sample: async () => null, onTele: (f: () => void) => { wire.hear.push(f); return () => {} }, start: async () => true, heard: async () => true, send: (m: { t: string }) => void wire.sent.push(m) },
}))
vi.stubGlobal('addEventListener', (t: string, f: () => void) => { wire.page[t] = f })
const M = await import('../../src/input/midi.ts'), { bringIn, configFromFile, configToFile, mapping, newConfig } = await import('../../src/input/midi/config.ts')
const E = await import('../../src/state/engine.ts'), S = await import('../../src/state/store.ts'), { newProject } = await import('../../src/project/schema.ts')
const { Echo } = await import('../../src/input/midi/echo.ts')

type Port = { id: string; name: string; manufacturer: string; state: string; onmidimessage?: ((e: { data: Uint8Array }) => void) | null; send?: (b: number[]) => void }
let out: number[][] = []
/** A device `k`, and an output whose messages come back at the inputs `back` after a moment. */
async function plug(ins: Record<string, string>, outName: string, back: string[] = [], delay = 2) {
  const inputs = new Map<string, Port>(Object.entries(ins).map(([id, name]) => [id, { id, name, manufacturer: '', state: 'connected' }]))
  const outputs = new Map<string, Port>([['o', { id: 'o', name: outName, manufacturer: '', state: 'connected', send: (b) => { out.push([...b]); for (const id of back) setTimeout(() => play(id, ...b), delay) } }]])
  const play = (id: string, ...b: number[]) => inputs.get(id)!.onmidimessage?.({ data: Uint8Array.from(b) })
  vi.stubGlobal('navigator', { requestMIDIAccess: async () => ({ inputs, outputs, onstatechange: null }) })
  await M.connectMidi()
  M.setMidi({ out: { device: 'o', channel: 1, notes: true, clock: true } })
  return { play, inputs, outputs }
}
const struck = () => wire.sent.filter((m) => m.t === 'on').length, rest = (ms: number) => new Promise((r) => setTimeout(r, ms))
beforeEach(() => { M.disconnectMidi(); S.openProject(newProject('T'), null); S.setState({ midi: newConfig(), chord: 'off', hold: false } as never); E.stop(); wire.tele.fill(0); wire.sent.length = 0; out = [] })

describe('messages that come back', () => {
  it('a key of the screen sounds once, and its echo is neither played nor sent again', async () => {
    await plug({ loop: 'Cable in' }, 'Cable out', ['loop'])
    E.noteOn('flat:1', 60, 0.8); await rest(60); E.noteOff('flat:1'); await rest(60)
    expect([struck(), out.length]).toEqual([1, 2])
  })
  it('a key of a keyboard sounds once, whether another input brings the echo or its own', async () => {
    for (const back of ['loop', 'k']) {
      const d = await plug({ k: 'Keys', loop: 'Cable in' }, 'Cable out', [back])
      wire.sent.length = 0; out = []
      for (let i = 0; i < 4; i++) { d.play('k', 0x90, 60, 100); await rest(25); d.play('k', 0x80, 60, 0); await rest(15) }
      expect([back, struck(), out.filter((b) => b[0] === 0x90).length]).toEqual([back, 4, 4])
      M.disconnectMidi()
    }
  })
  it('without an echo, the same note struck again and again at one force is always played', async () => {
    const d = await plug({ k: 'Keys', pads: 'Pads' }, 'Sound box')
    for (let i = 0; i < 20; i++) { d.play('k', 0x90, 60, 100); d.play('k', 0x80, 60, 0) }
    expect(struck()).toBe(20)
  })
  it('the own Start does not start the song a second time', async () => {
    const d = await plug({ loop: 'Cable in' }, 'Cable out', ['loop'])
    await E.play()
    const plays = () => wire.sent.filter((m) => m.t === 'play').length
    wire.tele[TELE.playing] = 1
    for (const f of wire.hear) f()
    await rest(30)
    expect([out[0], plays()]).toEqual([[0xfa], 1])
    d.play('loop', 0xfa)
    await rest(5)
    expect(plays()).toBe(2)
  })
  it('forgets that a device sends things back once it no longer does', () => {
    const e = new Echo(() => true), on = [0x90, 60, 100]
    e.told(on, 'midi:k:0:60', 0)
    expect(e.is('k', on, 5)).toBe(true)
    e.told(on, 'midi:k:0:60', 1000)
    expect(e.is('k', on, 1150)).toBe(true)
    e.told(on, 'midi:k:0:60', 2000)
    e.told(on, 'midi:k:0:60', 3000)
    expect(e.is('k', on, 3150)).toBe(false)
  })
  it('two devices of one model are told apart: the second hears what the first plays', async () => {
    const d = await plug({ a: 'Box', b: 'Box' }, 'Box')
    d.play('a', 0x90, 60, 100); d.play('b', 0x90, 62, 100)
    expect(out).toEqual([[0x90, 62, 100]])
  })
})
describe('leaving', () => {
  it('ends the notes and the song of the other device when the page goes, and starts nothing again', async () => {
    await plug({ k: 'Keys' }, 'Sound box')
    await E.play(); wire.tele[TELE.playing] = 1; for (const f of wire.hear) f()
    E.noteOn('flat:1', 60, 0.8)
    out = []
    wire.page.pagehide()
    for (const f of wire.hear) f()
    expect(out).toEqual([[0x80, 60, 0], [0xfc]])
    wire.page.pageshow()
  })
  it('sends Stop as soon as the song has stopped here, for whatever reason', async () => {
    await plug({ k: 'Keys' }, 'Sound box')
    await E.play(); wire.tele[TELE.playing] = 1; for (const f of wire.hear) f()
    S.setState({ playing: false })
    for (const f of wire.hear) f()
    expect(out.at(-1)).toEqual([0xfc])
  })
  it('a button held while its device goes, or while its row is removed, does not stay pressed', async () => {
    const d = await plug({ k: 'Keys' }, 'Sound box'), m = mapping({ number: 22, to: 'filter.cutoff', how: 'momentary' }), at = () => S.spotOf(S.part(), 'filter.cutoff')
    for (const go of [() => M.disconnectMidi(), () => M.setMidi({ mappings: [] })]) {
      M.setMidi({ mappings: [m] })
      d.play('k', 0xb0, 22, 127)
      expect(at()).toBeCloseTo(1)
      const { inputs, outputs } = d
      go()
      expect(at()).toBeCloseTo(0)
      vi.stubGlobal('navigator', { requestMIDIAccess: async () => ({ inputs, outputs, onstatechange: null }) })
      await M.connectMidi()
    }
  })
})
describe('settings from another computer', () => {
  const file = (device: string) => configFromFile(configToFile({ ...newConfig(), device, mappings: [mapping({ device, number: 1, to: 'filter.res' })], devices: [{ id: 'there', name: 'Keys', maker: 'M' }, { id: 'old', name: 'Keys', maker: 'M' }] }))
  it('find the same keyboard here, though it is known already', () => {
    const c = bringIn(file('there'), [{ id: 'here', name: 'Keys', maker: 'M' }], new Set(['here']))
    expect([c.device, c.mappings[0].device]).toEqual(['here', 'here'])
    expect(c.devices.some((d) => d.id === 'there')).toBe(false)
  })
  it('prefer the one plugged in, and never guess between two', () => {
    const two = [{ id: 'a', name: 'Keys', maker: 'M' }, { id: 'b', name: 'Keys', maker: 'M' }]
    expect(bringIn(file('there'), two, new Set(['b'])).device).toBe('b')
    expect(bringIn(file('there'), two, new Set(['a', 'b'])).device).toBe('there')
    expect(bringIn(file('there'), [], new Set()).devices.map((d) => d.id)).toEqual(['there', 'old'])
  })
})
