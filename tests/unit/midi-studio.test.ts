/** What a device does to the instrument and to a recording: one path for hardware, mouse and project. */
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TELE } from '../../src/audio/protocol.ts'
import type { Score } from '../../src/dsp/score.ts'

const wire = vi.hoisted(() => ({ tele: new Float32Array(300), hear: [] as (() => void)[], sent: [] as Record<string, unknown>[] }))
vi.mock('../../src/audio/host.ts', () => ({
  FIREFOX: false,
  host: { state: 'running', tele: wire.tele, position: () => wire.tele[0], configure() {}, sample: async () => null, watch: () => () => {}, onTele: (f: () => void) => { wire.hear.push(f); return () => {} }, hush() {}, onEnded() {}, onPreviewed() {}, start: async () => true, heard: async () => true, send: (m: Record<string, unknown>) => void wire.sent.push(m) },
}))
vi.stubGlobal('window', globalThis)
vi.stubGlobal('addEventListener', () => {})
vi.stubGlobal('document', { addEventListener() {}, visibilityState: 'visible' })
const E = await import('../../src/state/engine.ts'), S = await import('../../src/state/store.ts'), { newPart, newProject } = await import('../../src/project/schema.ts'), M = await import('../../src/input/midi.ts')
const { mapping, newConfig, route } = await import('../../src/input/midi/config.ts'), { useMidi } = await import('../../src/input/midi/state.ts'), { PRESETS } = await import('../../src/content/presets.ts')
const { state } = S
E.boot(() => newProject('I'))
await vi.waitFor(() => { if (state().loads < 1) throw new Error('not yet') })

const CC = 0xb0
const at = (pos: number) => { wire.tele[TELE.playing] = 1; wire.tele[TELE.pos] = pos; for (const f of wire.hear) f() }
const told = () => state().notices.map((n) => n.text)
/** Level and place of an instrument as the engine was told last. */
const mix = async (i = 0) => {
  await new Promise((r) => setTimeout(r, 30))
  const p = (wire.sent.filter((m) => m.t === 'arrange' || m.t === 'score').at(-1)?.score as Score | undefined)?.parts[i]
  return p && [p.level, p.pan]
}
beforeEach(() => {
  M.disconnectMidi(); E.panic()
  const p = newProject('T')
  p.parts = ['A', 'B'].map((x, i) => newPart(i, x))
  p.parts[0].level = 0.8; p.parts[0].pan = 0.5
  S.openProject(p, null); S.setState({ midi: newConfig(), learn: null, notices: [], chord: 'off', hold: false })
  wire.tele.fill(0); wire.sent.length = 0
})

describe('a volume fader, an expression pedal and a pan knob', () => {
  it('are heard at once on the saved mix, and never written into the project or into Undo', async () => {
    const was = state().project
    M.receive('k', [CC, 7, 64]); M.receive('k', [CC, 11, 64])
    const now = (await mix())!
    expect([now[0].toFixed(9), now[1]]).toEqual([(0.8 * (64 / 127) ** 2).toFixed(9), 0.5])
    M.receive('k', [CC, 10, 0])
    expect((await mix())![1]).toBe(-1)
    M.receive('k', [CC, 10, 127])
    expect((await mix())![1]).toBe(1)
    expect(state().project).toBe(was)
    expect([...useMidi.getState().rides.keys()]).toEqual([0])
    for (const cc of [7, 11]) M.receive('k', [CC, cc, 127])
    M.receive('k', [CC, 10, 64])
    expect(await mix()).toEqual([0.8, 0.5])
    expect(useMidi.getState().rides.size).toBe(0)
  })
  it('go back to the saved mix with reset controllers, when the device goes, with Stop all sound and with another project', async () => {
    const ends: (() => void)[] = [() => M.receive('k', [CC, 121, 0]), () => M.setMidi({ device: 'other' }), () => E.panic(), () => M.disconnectMidi()]
    for (const end of ends) {
      S.setState({ midi: newConfig() })
      M.receive('k', [CC, 7, 0])
      expect((await mix())![0]).toBe(0)
      end()
      expect(await mix(), String(end)).toEqual([0.8, 0.5])
    }
    S.setState({ midi: newConfig() })
    M.receive('k', [CC, 7, 0])
    S.openProject(structuredClone(state().project), null)
    expect((await mix())![0]).toBe(0.8)
  })
  it('each instrument keeps its own, a row sends them elsewhere, and the one that is not played stays as it is', async () => {
    M.receive('k', [CC, 7, 0])
    S.setFocus(1)
    M.receive('k', [CC, 7, 64])
    expect([(await mix(0))![0], (await mix(1))![0]]).toEqual([0, state().project.parts[1].level * (64 / 127)])
    M.receive('k', [CC, 121, 0]); S.setFocus(0)
    M.setMidi({ routes: [route({ id: 1, to: 1 })] })
    M.receive('k', [CC, 7, 0])
    expect([(await mix(0))![0], (await mix(1))![0]]).toEqual([0.8, 0])
  })
  it('an assignment takes the fader over, and leaves nothing behind', async () => {
    M.receive('k', [CC, 7, 0])
    M.setMidi({ mappings: [mapping({ number: 7, to: 'filter.cutoff' })] })
    expect((await mix())![0]).toBe(0.8)
    M.receive('k', [CC, 7, 127])
    expect([(await mix())![0], S.spotOf(S.part(), 'filter.cutoff')]).toEqual([0.8, 1])
    M.setMidi({ mappings: [] })
    M.receive('k', [CC, 11, 0])
    S.setState({ learn: 'filter.res' })
    M.receive('k', [CC, 11, 9])
    expect((await mix())![0]).toBe(0.8)
  })
  it('an instrument that is deleted takes them along', async () => {
    S.setFocus(1); M.receive('k', [CC, 7, 0]); S.deleteInstrument(1)
    await new Promise((r) => setTimeout(r, 5))
    expect(useMidi.getState().rides.size).toBe(0)
  })
  it('without a device the engine is told the project itself, to the bit', async () => {
    S.edit('', (p) => ({ ...p, tempo: 99 }))
    const [level, pan] = (await mix())!
    expect([Object.is(level, state().project.parts[0].level), Object.is(pan, state().project.parts[0].pan)]).toEqual([true, true])
  })
})
describe('what is recorded', () => {
  it('a knob of a device is written into the pattern as automation, step by step, like one turned with the mouse', async () => {
    M.setMidi({ mappings: [mapping({ number: 21, to: 'filter.cutoff' }), mapping({ number: 22, to: 'filter.res', how: 'twos' })] })
    await E.record()
    for (const [step, v] of [[2, 127], [5, 0]]) { at(step); M.receive('k', [CC, 21, v]) }
    at(6); M.receive('k', [CC, 22, 1])
    at(7); S.setParam('filter.drive', 1)
    const { lanes } = S.part().patterns[0], lane = (id: string) => lanes.find((l) => l.param === id)!.values
    expect(lanes.map((l) => l.param).sort()).toEqual(['filter.cutoff', 'filter.drive', 'filter.res'])
    expect([lane('filter.cutoff')[2], lane('filter.cutoff')[5]]).toEqual([1, 0])
    expect(told().join()).toContain('What you turn is recorded too')
    E.stop()
  })
  it('a note of a device is written with its touch; bend, wheel, volume and pedals are heard but not written', async () => {
    await E.record()
    at(1); M.receive('k', [0x90, 60, 127]); for (const m of [[0xe0, 127, 127], [CC, 1, 99], [CC, 7, 50], [CC, 64, 127]]) M.receive('k', m)
    at(3); M.receive('k', [0x80, 60, 0]); M.receive('k', [CC, 64, 0])
    const { lanes, notes } = S.part().patterns[0]
    expect([lanes, notes.map((n) => [n.pitch, n.start, n.velocity])]).toEqual([[], [[60, 1, 1]]])
    E.stop()
  })
})
describe('program change', () => {
  it('takes the sound of that number whatever bank was named, and says so when there is none', () => {
    M.receive('k', [CC, 0, 1]); M.receive('k', [CC, 32, 2]); M.receive('k', [0xc0, 5])
    expect(S.part().name).toBe(PRESETS[5].name)
    M.receive('k', [0xc0, 127])
    expect(S.part().name).toBe(PRESETS[5].name)
    expect(told().join()).toContain(`asked for sound 128. The library has ${PRESETS.length}`)
  })
})
describe('a knob without an end', () => {
  it('is known after two clicks, moves from where the control stands, and can be one of Undo', () => {
    S.setState({ learn: 'filter.cutoff' })
    const from = S.spotOf(S.part(), 'filter.cutoff')
    for (const t of [0, 20, 40]) M.receive('k', [CC, 30, 65], t)
    expect(state().midi.mappings.map((m) => [m.number, m.to, m.how])).toEqual([[30, 'filter.cutoff', 'offset']])
    expect(S.spotOf(S.part(), 'filter.cutoff')).toBeCloseTo(from + 2 / 127, 3)
  })
})
