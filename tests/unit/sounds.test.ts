import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ToKernel } from '../../src/audio/protocol.ts'

/** The way to the audio thread, which takes memory along as a real one does. */
const wire = vi.hoisted(() => ({ sent: [] as unknown[], parts: null as null | { ready(): void }, job: null as unknown }))
vi.mock('../../src/audio/host.ts', () => ({
  FIREFOX: false,
  host: {
    state: 'running', tele: new Float32Array(300), position: () => 0, onTele: () => () => {}, onEnded() {}, onPreviewed(_: number) {}, hush() {}, watch() {},
    sample: async () => ({ data: new Float32Array(100), rate: 44100, root: 0 }), configure(p: { ready(): void }) { wire.parts = p }, start: async () => true, heard: async () => true,
    send: (m: unknown, transfer: Transferable[] = []) => void wire.sent.push(structuredClone(m, { transfer })), render: async (job: unknown) => { wire.job = job; return {} },
  },
}))
for (const t of ['window', 'document']) vi.stubGlobal(t, { addEventListener() {}, setTimeout, visibilityState: 'visible' })
vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} })
const engine = await import('../../src/state/engine.ts'), { host } = await import('../../src/audio/host.ts')
const { editPart, loadPatch, openProject, part, setParam, setState, state, undo } = await import('../../src/state/store.ts')
const { playWith, roomLeft, setSampling } = await import('../../src/state/sampling.ts')
const { addRecording, recordings } = await import('../../src/state/recordings.ts')
const recordingsModule = await import('../../src/state/recordings.ts')
const { newProject } = await import('../../src/project/schema.ts')
const { COMPUTER, PHONE, kitOf, roomFor, wholeZone } = await import('../../src/sampling/zone.ts')
const { Rack } = await import('../../src/dsp/rack.ts')
const { storeSample } = await import('../../src/state/db.ts')
const { USER_SAMPLE } = await import('../../src/dsp/samples.ts')
await engine.boot(() => newProject())

const all = () => wire.sent as ToKernel[]
const of = <T extends ToKernel['t']>(t: T) => all().filter((m): m is Extract<ToKernel, { t: T }> => m.t === t)
const zonesNow = () => of('zones').at(-1)?.zones, brought = () => of('sounds').flatMap((m) => m.add ?? []), dropped = () => of('sounds').flatMap((m) => m.drop ?? [])
const settle = async () => { for (let i = 0; i < 25; i++) await new Promise((r) => setTimeout(r)) }
let n = 0
/** A new recording each time, so that no test finds the one of another. */
const record = async (name: string, channels = 1) => { const by = 3 + ++n / 7, d = Float32Array.from({ length: 3000 }, (_, i) => Math.round(Math.sin(i / by) * 20000) / 32768); return (await addRecording(Array.from({ length: channels }, () => d), 44100, name)).recording }
const errors = () => state().notices.filter((x) => x.kind === 'error').map((x) => x.text)
beforeEach(async () => {
  openProject(newProject(), null)
  wire.parts!.ready()
  await settle()
  setState({ notices: [] })
  wire.sent.length = 0
})

describe('recordings on their way to the engine', () => {
  it('go before the zones that name them, with their copies, and play there', async () => {
    const a = await record('A'), b = await record('B', 2)
    playWith([a, b], 'kit')
    await settle()
    expect(brought().map((s) => [s.rate, s.levels[0].length, s.levels[1].length])).toEqual([[44100, 3000, 1500], [44100, 3000, 1500]])
    const z = zonesNow()!
    expect(z.zones.map((x) => x.sound)).toEqual(brought().map((s) => s.id))
    expect(JSON.stringify(z)).not.toContain(a.key)
    expect(all().findLastIndex((m) => m.t === 'sounds')).toBeLessThan(all().findLastIndex((m) => m.t === 'zones'))
    const r = new Rack(24000, state().project)
    for (const m of all()) if (m.t === 'sounds') r.addSounds(m.add ?? []); else if (m.t === 'zones') r.setZones(m.part, m.zones, true)
    r.parts[0].noteOn(37, 1, 0)
    let top = 0
    for (let i = 0; i < 60; i++) { r.render(); top = Math.max(top, ...r.L.map(Math.abs)) }
    expect(top).toBeGreaterThan(0.02)
  })
  it('moving an edge sends the zones at once and no sound', async () => {
    const a = await record('A')
    playWith([a], 'keyboard')
    await settle()
    wire.sent.length = 0
    const z = part().sampling!.zones[0]
    for (const to of [2500, 2000]) setSampling({ pick: 'turn', zones: [{ ...z, to }] }, 'edge')
    expect(all().map((m) => m.t)).toEqual(['zones', 'zones'])
    expect(zonesNow()!.zones[0].to).toBe(2000)
    undo()
    expect(all().filter((m) => m.t !== 'zones' && m.t !== 'arrange')).toEqual([])
    expect(zonesNow()!.zones[0].to).toBe(3000)
  })
  it('one that two zones and two instruments play is loaded and sent once, and dropped when the last lets go', async () => {
    const a = await record('A'), load = vi.spyOn(recordings.sound, 'get'), p = newProject()
    p.parts = [p.parts[0], { ...p.parts[0], slot: 1 }].map((x) => ({ ...x, params: { ...x.params, 'sampler.sample': USER_SAMPLE, 'mixer.sampler': 1 }, sampling: { pick: 'turn' as const, zones: [wholeZone(a), wholeZone(a, { id: 1 })] } }))
    openProject(p, null)
    await settle()
    expect([load.mock.calls.length, brought().length, of('zones').filter((m) => m.zones).map((m) => m.part)]).toEqual([1, 1, [0, 1]])
    load.mockRestore()
    setParam('sampler.sample', 0)
    await settle()
    expect([dropped(), of('zones').at(-1)]).toEqual([[], { t: 'zones', part: 0, zones: null }])
    expect(of('sample').at(-1)).toMatchObject({ part: 0, rate: 44100 })
    editPart('', (x) => ({ ...x, params: { ...x.params, 'sampler.sample': 0 } }), 1)
    await settle()
    expect(dropped()).toEqual([brought()[0].id])
  })
  it('are all sent again to a new engine', async () => {
    playWith([await record('A')], 'keyboard')
    await settle()
    wire.sent.length = 0
    wire.parts!.ready()
    await settle()
    expect([brought().length, zonesNow()!.zones.length]).toEqual([1, 1])
  })
  it('another project takes the old zones out before it brings its own', async () => {
    playWith([await record('A')], 'keyboard')
    await settle()
    const [old] = brought()
    wire.sent.length = 0
    openProject(newProject(), null)
    await settle()
    expect(of('zones')).toEqual([{ t: 'zones', part: 0, zones: null }])
    expect(dropped()).toEqual([old.id])
  })
  it('a sound with zones waits for them, and one with the same zones does not', async () => {
    const a = await record('A'), sampling = kitOf([a]), params = { ...part().params, 'sampler.sample': USER_SAMPLE, 'mixer.sampler': 1 }
    loadPatch({ name: 'Kit', params, cables: [], sampling })
    expect(of('swap').at(-1)).toMatchObject({ waits: true })
    await settle()
    expect(zonesNow()!.zones).toHaveLength(1)
    editPart('', (p) => ({ ...p, name: 'Kit, brighter', params: { ...p.params, 'filter.cutoff': 9000 } }))
    expect(of('swap').at(-1)).toMatchObject({ waits: false })
  })
})

describe('a recording that is not here', () => {
  it('is named once, and the others play', async () => {
    const a = await record('A'), lost = { key: 'f'.repeat(64), name: 'Rain on tin', frames: 900 }
    playWith([lost, a], 'kit')
    await settle()
    expect(zonesNow()!.zones.map((x) => x.id)).toEqual([1])
    expect(errors()).toEqual([expect.stringMatching(/^Rain on tin is not stored in this browser/)])
    setState({ notices: [] })
    const load = vi.spyOn(recordings.sound, 'get'), s = part().sampling!
    for (const gain of [1, 2, 3]) setSampling({ ...s, zones: s.zones.map((x) => ({ ...x, gain })) }, 'gain')
    await settle()
    expect([errors(), load.mock.calls.length, zonesNow()!.zones.map((x) => x.gain)]).toEqual([[], 0, [3]])
    load.mockRestore()
  })
  it('plays as soon as it is stored after all', async () => {
    const a = await record('A'), bytes = (await recordingsModule.bytesOf(a.key))!
    await recordings.sound.delete(a.key)
    playWith([a], 'keyboard')
    await settle()
    expect(zonesNow()!.zones).toEqual([])
    await recordingsModule.takeIn(bytes, 'A')
    await settle()
    expect(zonesNow()!.zones).toHaveLength(1)
  })
})

describe('memory', () => {
  afterEach(() => { vi.unstubAllGlobals(); for (const t of ['window', 'document']) vi.stubGlobal(t, { addEventListener() {}, setTimeout, visibilityState: 'visible' }) })
  const long = async (name: string, minutes: number) => { const r = await record(name); await recordings.list.update(r.key, { frames: minutes * 60 * 48000 }); return r }
  const two = (a: { key: string; name: string; frames: number }, b: typeof a) => {
    const p = newProject()
    p.parts = [a, b].map((x, slot) => ({ ...p.parts[0], slot, params: { ...p.parts[0].params, 'sampler.sample': USER_SAMPLE, 'mixer.sampler': 1 }, sampling: { pick: 'turn' as const, zones: [wholeZone(x)] } }))
    return p
  }
  it('of a phone does not take a project made on a computer whole: what fits plays, and what does not is named once', async () => {
    const p = two(await long('Rain', 3), await long('Waves', 3))
    openProject(p, null)
    await settle()
    expect([brought().length, errors()]).toEqual([2, []])
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)' })
    openProject(newProject(), null)
    await settle()
    wire.sent.length = 0
    openProject(p, null)
    await settle()
    expect(brought()).toHaveLength(1)
    expect(errors()).toEqual([expect.stringMatching(/^Waves does not fit in the memory of this device/)])
    await engine.renderSound(p, { rate: 44100, loops: 1, solo: -1 }, { end: 'tail', skip: 0, channels: 2, peak: null, limit: true }, () => {})
    expect((wire.job as { samples: { sounds: unknown[] }[] }).samples.map((x) => x.sounds.length)).toEqual([1, 0])
  })
  it('that is left is told to whoever imports, less what the project plays and without what is replaced', async () => {
    const a = await long('Rain', 4), b = await long('Waves', 13)
    expect(await roomLeft(newProject())).toBe(COMPUTER.one)
    expect(await roomLeft(two(a, a))).toBe(COMPUTER.one)
    expect(await roomLeft(two(a, b))).toBe(3 * 60 * 48000)
    expect(await roomLeft(two(a, b), [b.key])).toBe(COMPUTER.one)
    expect([roomFor(0, PHONE), roomFor(4 * 60 * 48000, PHONE), roomFor(9e9, PHONE)]).toEqual([PHONE.one, 60 * 48000, 0])
  })
})

describe('previews and exports', () => {
  it('a preview brings its recordings, waits for all of them, and lets them go', async () => {
    const a = await record('A'), b = await record('B'), params = { ...part().params, 'sampler.sample': USER_SAMPLE, 'mixer.sampler': 1 }
    await engine.preview('own:1', { params, cables: [], level: 1, tempo: 120, notes: [{ at: 0, length: 1, note: 60, velocity: 1 }] }, { sampling: kitOf([a, b]) })
    const [{ job }] = of('preview'), sent = of('previewZones')
    expect([job.sample, sent.length, sent[0].id, sent[0].zones.zones.length]).toEqual([true, 1, job.id, 2])
    expect(dropped()).toEqual([])
    host.onPreviewed(job.id)
    expect(dropped()).toHaveLength(2)
  })
  it('an export carries the same zones, and one recording for all who play it', async () => {
    const a = await record('A'), p = newProject()
    p.parts = [p.parts[0], { ...p.parts[0], slot: 1 }].map((x) => ({ ...x, params: { ...x.params, 'sampler.sample': USER_SAMPLE, 'mixer.sampler': 1 }, sampling: { pick: 'chance' as const, zones: [wholeZone(a, { gain: -3 })] } }))
    openProject(p, null)
    await settle()
    await engine.renderSound(p, { rate: 44100, loops: 1, solo: -1 }, { end: 'tail', skip: 0, channels: 2, peak: null, limit: true }, () => {})
    const { samples: [x, y] } = wire.job as { samples: { zones: unknown; pick: string; sounds: unknown[] }[] }
    expect({ pick: x.pick, zones: x.zones }).toEqual(zonesNow())
    expect(x.sounds[0]).toBe(y.sounds[0])
  })
  it('audio from before 2.3 plays as it did, on every key', async () => {
    const key = await storeSample('old.wav', { data: new Float32Array(500).fill(0.25), rate: 22050, root: 0 })
    editPart('', (p) => ({ ...p, sampleKey: key, sampleName: 'old.wav', params: { ...p.params, 'sampler.sample': USER_SAMPLE, 'mixer.sampler': 1 } }))
    await settle()
    expect(of('sample').at(-1)).toMatchObject({ rate: 22050, root: 0 })
    expect([of('sample').at(-1)!.data!.length, of('zones')]).toEqual([500, []])
  })
})
