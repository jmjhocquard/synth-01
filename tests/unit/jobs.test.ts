import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { gainTo, loudest, scale } from '../../src/audio/finish.ts'
import { OUT, type Out } from '../../src/audio/plan.ts'
import type { Which } from '../../src/audio/render.ts'
import type { Polish, Shape } from '../../src/audio/worker.ts'
import { crc, unzip } from '../../src/files/zip.ts'

/** The threads are left out: what they do is done here, on short tones. How long and how loud an instrument is stands in `tones`. */
const tones: Record<number, [number, number]> = {}
let hold: Promise<void> | null = null, rate = 48000, fail = ''
const stops: string[] = [], renders: { solo: Which; shape: Shape; open?: boolean; from?: number }[] = []
const tone = (n: number, level: number) => Float32Array.from({ length: n }, (_, i) => level * Math.cos(i / 5)) as Float32Array<ArrayBuffer>
/** Waits where a thread would be busy, and ends as a stopped thread does. */
const busy = async (what: string) => { if (hold) await Promise.race([hold, new Promise<never>((_, no) => { stop = () => { stops.push(what); no(new DOMException('Cancelled', 'AbortError')) } })]) }
let stop = () => {}
const host = {
  state: 'running', tele: new Float32Array(300), position: () => 0, configure() {}, sample: async () => null, onTele: () => () => {}, start: async () => true, heard: async () => true, send() {},
  get rate() { return rate },
  cancelRender: () => stop(),
  async render(job: { solo: Which; rate: number; open?: boolean; from?: number }, shape: Shape) {
    renders.push({ solo: job.solo, shape, ...(job.open === undefined ? {} : { open: job.open }), ...(job.from === undefined ? {} : { from: job.from }) })
    await busy('render')
    const [n, level] = tones[typeof job.solo === 'number' ? job.solo : -1] ?? [4800, 0.5], data = Array.from({ length: shape.channels }, () => tone(n, level)), gain = gainTo(level, shape.peak)
    scale(data, gain)
    const sound = { rate: job.rate, frames: n, peak: level * gain, gain, held: 1 }
    return shape.aside ? { ...sound, aside: data.map((d) => new Blob([d])) } : { ...sound, data }
  },
  async polish(aside: Blob[], o: Polish) {
    const data = await Promise.all(aside.map(async (b) => { const d = new Float32Array(o.frames); d.set(new Float32Array(await b.arrayBuffer())); return d })), gain = o.gain ?? gainTo(o.peak === null ? 0 : loudest(data), o.peak)
    scale(data, gain)
    return { data, gain }
  },
  async seal(bytes: Uint8Array<ArrayBuffer>) { await busy('seal'); return { blob: new Blob([bytes]), sum: crc(bytes) } },
  startTape() {}, stopTape: async () => ({ l: [tone(4800, 0.4)], r: [tone(4800, 0.4)], rate }),
  gather: async (t: { l: Float32Array<ArrayBuffer>[]; r: Float32Array<ArrayBuffer>[]; rate: number }) => ({ rate: t.rate, frames: 4800, peak: 0.4, gain: 1, held: 1, aside: [new Blob([t.l[0]]), new Blob([t.r[0]])] }),
}
vi.mock('../../src/audio/host.ts', () => ({ FIREFOX: false, host }))
vi.mock('../../src/files/files.ts', async () => {
  const { write } = await import('../../src/files/write.ts'), { FileProblem } = await import('../../src/files/problem.ts')
  const { pack } = await import('../../src/files/exact.ts')
  return { packSound: (d: Float32Array[], r: number) => pack(d, r), writeFile: async (d: Float32Array[], r: number, goal: { format: string }, w?: { signal?: AbortSignal }) => {
    if (fail === goal.format) throw new FileProblem('refused', 'The writer broke.')
    if (hold) await Promise.race([hold, new Promise((_, no) => w?.signal?.addEventListener('abort', () => { stops.push('write'); no(new DOMException('Stopped', 'AbortError')) }))])
    return write(d, r, goal as never)
  } }
})
const saved: { name: string; blob: Blob }[] = []
const { cancelExport, dropTake, exportSound, saveTake, tape } = await import('../../src/ui/jobs.ts')
const { setUi, useUi } = await import('../../src/ui/ui.ts')
const { openProject, setState, state } = await import('../../src/state/store.ts')
const { newPart, newProject } = await import('../../src/project/schema.ts')
const { addRecording, allRecordings, recordings } = await import('../../src/state/recordings.ts')
const { wholeZone } = await import('../../src/sampling/zone.ts')
const { USER_SAMPLE } = await import('../../src/dsp/samples.ts')
const { readAiff } = await import('../../src/files/pcm.ts')
Object.assign(globalThis, { document: { createElement: () => { const a = { href: '', download: '', click() { saved.push({ name: a.download, blob: last! }) } }; return a } } })
let last: Blob | null = null
URL.createObjectURL = (b) => { last = b as Blob; return 'blob:x' }

const ui = () => useUi.getState(), told = () => state().notices.map((n) => n.text).join(' | ')
const order = (out: Partial<Out> = {}, more: object = {}) => ({ out: { ...OUT, ...out }, stretch: { of: 'pattern' as const }, which: [0, 1, 2], at: 0, pitch: 57, keep: { name: '', tag: 'export', into: 'none' as const }, ...more })
const until = async (what: () => boolean) => { for (let i = 0; i < 400; i++) { if (what()) return; await new Promise((r) => setTimeout(r, 5)) } throw new Error('It never came.') }
/** Samples of a 32-bit WAV, one channel after another left out. */
const floats = async (b: Blob) => { const v = new DataView(await b.arrayBuffer()), n = v.getUint32(54, true) / 4; return Float32Array.from({ length: n / 2 }, (_, i) => v.getFloat32(58 + i * 8, true)) }

beforeEach(async () => {
  const p = newProject('Three'), notes = [{ id: 1, start: 0, length: 4, pitch: 60, velocity: 0.8, accent: false, probability: 1 }]
  p.parts = ['Bass', 'Lead', 'Pad'].map((name, i) => ({ ...newPart(i, name), patterns: [{ length: 16, lanes: [], notes }] }))
  p.scenes = [{ steps: 32, patterns: [0, 0, 0] }, { steps: 16, patterns: [0, 0, 0] }]
  openProject(p, null)
  setState({ notices: [] })
  dropTake()
  setUi({ exported: '', silent: null, out: OUT, dialog: 'export', taping: false, keeping: false })
  for (const k in tones) delete tones[k]
  saved.length = stops.length = renders.length = 0
  hold = null; rate = 48000; fail = ''; stop = () => {}
  await recordings.list.clear(); await recordings.sound.clear()
})

describe('an instrument that plays recordings', () => {
  const plays = (key: string) => { const p = state().project, a = p.parts[0]; openProject({ ...p, parts: [{ ...a, params: { ...a.params, 'sampler.sample': USER_SAMPLE, 'mixer.sampler': 1, 'mixer.a': 0, 'mixer.b': 0, 'mixer.sub': 0, 'mixer.noise': 0, 'mixer.grains': 0 }, cables: [], sampling: { pick: 'turn', zones: [wholeZone({ key, name: 'Rain', frames: 4410 })] } }], scenes: [{ steps: 16, patterns: [0] }] }, null) }
  it('is not rendered for nothing when its recording is missing, and says so', async () => {
    plays('a'.repeat(64))
    await exportSound(order())
    expect(ui().silent?.why.join()).toMatch(/recording it plays is not stored here/)
    expect(renders).toHaveLength(0)
    await exportSound(order(), true)
    expect(renders).toHaveLength(1)
  })
  it('is rendered when it is there, once, however often the button is pressed', async () => {
    const { recording } = await addRecording([new Float32Array(4410).fill(0.3)], 44100, 'Rain')
    plays(recording.key)
    await Promise.all([exportSound(order()), exportSound(order())])
    expect([renders.length, saved.length, ui().silent]).toEqual([1, 1, null])
  })
})
describe('files', () => {
  it('for single instruments are as long as the longest and changed by the same amount', async () => {
    Object.assign(tones, { 0: [4800, 0.5], 1: [9600, 0.25], 2: [2400, 0.1] })
    await exportSound(order({ what: 'stems', bits: 32, peak: 0 }))
    const all = await Promise.all(saved.map((s) => floats(s.blob)))
    expect(saved.map((s) => s.name)).toEqual(['three-a-bass.wav', 'three-b-lead.wav', 'three-c-pad.wav'])
    expect(all.map((x) => x.length)).toEqual([9600, 9600, 9600])
    expect(all.map((x) => Number(loudest([x]).toFixed(4)))).toEqual([1, 0.5, 0.2])
    expect(ui().exported).toContain('raised by 6.0 dB')
    expect(renders.every((r) => r.open)).toBe(true)
    expect(ui().exporting).toBeNull()
  })
  it('go into one ZIP file, under the endings of what they hold', async () => {
    await exportSound(order({ what: 'stems', format: 'aiff', zip: true }))
    expect(saved.map((s) => s.name)).toEqual(['three-instruments.zip'])
    const inside = await unzip(saved[0].blob, 1e8)
    expect(inside.map((e) => e.name)).toEqual(['three-a-bass.aiff', 'three-b-lead.aiff', 'three-c-pad.aiff'])
    expect(await readAiff(new Blob([await inside[1].bytes()]))).toMatchObject({ rate: 48000, channels: 2, frames: 4800 })
  })
  it('a loop is rendered without the limiter from its own beginning, a plain stretch from the start of the song', async () => {
    const stretch = { of: 'bars', from: 2, to: 2 } as const
    await exportSound(order({ end: 'loop' }, { stretch }))
    await exportSound(order({ end: 'cut' }, { stretch }))
    expect(renders).toMatchObject([{ from: 16, open: true, shape: { end: 'loop', skip: 0, limit: true } }, { open: false, shape: { end: 'cut', skip: 16 } }])
    expect(renders[1].from).toBeUndefined()
    expect(saved.map((s) => s.name)).toEqual(['three-bars-2-2-loop.wav', 'three-bars-2-2.wav'])
  })
  it('one that would hold no sound is held back until it is asked for', async () => {
    tones[-1] = [4800, 0]
    await exportSound(order())
    expect([saved.length, ui().silent?.why]).toEqual([0, ['The finished file holds no sound.']])
    await exportSound(ui().silent!.order, true)
    expect(saved).toHaveLength(1)
  })
  it.each([['render', { what: 'mix' }, 'Rendering'], ['write', { what: 'mix', format: 'flac' }, 'Writing FLAC'], ['seal', { what: 'stems', zip: true, even: false }, 'Packing']] as [string, Partial<Out>, string][])('cancelling while it is busy with "%s" ends it, saves nothing, and the next one works', async (at, out, phase) => {
    let go = () => {}
    const wait = new Promise<void>((r) => { go = r })
    // Phases before the one that is looked at pass.
    const real = useUi.subscribe((u) => u.phase, (p) => { if (p.startsWith(phase)) hold = wait })
    const run = exportSound(order(out))
    await until(() => ui().phase.startsWith(phase))
    await new Promise((r) => setTimeout(r, 10))
    cancelExport()
    await run
    real(); go()
    expect(stops).toEqual([at])
    expect([ui().exporting, ui().phase, ui().exported, saved.length, told()]).toEqual([null, '', 'Export cancelled.', 0, ''])
    hold = null
    await exportSound(order())
    expect(saved).toHaveLength(1)
  })
})
describe('into the recordings', () => {
  it('a note goes on into a new instrument, on its own key and with nothing beside it', async () => {
    await exportSound(order({ what: 'note', to: 'library' }, { keep: { name: 'My note', tag: 'export', into: 'new' } }))
    const [r] = await allRecordings(), p = state().project, x = p.parts[3]
    expect(r).toMatchObject({ name: 'My note', tags: ['export'], rate: 48000, channels: 2, frames: 4800 })
    expect(x.sampling?.zones).toMatchObject([{ key: r.key, root: 57, from: 0, to: 4800, lo: 0, hi: 127 }])
    expect([x.params['mixer.a'], x.params['mixer.sampler'] > 0]).toEqual([0, true])
    expect([saved.length, ui().exported]).toEqual([0, expect.stringContaining('instrument D plays it')])
  })
  it('a closed loop goes round in the instrument it is given to, and the same sound is kept once', async () => {
    const o = order({ to: 'library', end: 'loop' }, { keep: { name: 'Round', tag: '', into: 1 } })
    await exportSound(o)
    await exportSound(o)
    expect(state().project.parts[1].sampling?.zones[0].loop).toEqual({ from: 0, to: 4800, fade: 0, way: 'round' })
    expect(await allRecordings()).toHaveLength(1)
    expect(ui().exported).toContain('already, as Round')
  })
  it('one that is too long is refused before it is rendered', async () => {
    state().project.tempo = 40
    await exportSound(order({ to: 'library', loops: 16 }, { stretch: { of: 'pattern' } }))
    expect(renders).toHaveLength(1)
    openProject({ ...state().project, scenes: [{ steps: 1000, patterns: [0, 0, 0] }] }, null)
    await exportSound(order({ to: 'library' }, { stretch: { of: 'song' } }))
    expect(renders).toHaveLength(1)
    expect(told()).toContain('Recordings are kept up to 5 min.')
  })
  it('so is one in which a long recording would ring past the limit', async () => {
    const z = { ...wholeZone({ key: 'a'.repeat(64), name: 'Tide', frames: 48000 * 299 }), whole: true }, p = state().project
    openProject({ ...p, parts: [{ ...p.parts[0], params: { ...p.parts[0].params, 'sampler.sample': USER_SAMPLE, 'mixer.sampler': 1 }, sampling: { pick: 'turn', zones: [z] }, patterns: [{ length: 16, lanes: [], notes: [{ id: 1, start: 12, length: 1, pitch: z.root, velocity: 0.8, accent: false, probability: 1 }] }] }] }, null)
    const n = renders.length
    await exportSound(order({ to: 'library', end: 'tail', loops: 1 }, { stretch: { of: 'pattern' } }), true)
    expect(renders).toHaveLength(n)
    expect(told()).toContain('Recordings are kept up to 5 min.')
  })
})
describe('a take', () => {
  const how = (out: Partial<Out>) => ({ out: { ...OUT, ...out }, keep: { name: '', tag: 'take', into: 'none' as const } })
  it('is saved the way that was chosen when it began', async () => {
    await tape(how({ format: 'aiff', bits: 16 }))
    setUi({ out: { ...OUT, format: 'mp3' } })
    await tape()
    expect(saved.map((s) => s.name)).toEqual(['three-live.aiff'])
  })
  it('that cannot be saved is still there, keeps the next one from beginning, and can be saved as WAV', async () => {
    fail = 'flac'
    await tape(how({ format: 'flac' }))
    await tape()
    expect([saved.length, ui().stranded, ui().keeping]).toEqual([0, 'The writer broke.', false])
    expect(told()).toContain('not lost')
    await tape(how({}))
    expect(ui().taping).toBe(false)
    await saveTake({ to: 'file', format: 'wav' })
    expect([saved.map((s) => s.name), ui().stranded]).toEqual([['three-live.wav'], null])
    await tape(how({}))
    expect(ui().taping).toBe(true)
  })
  it('does not begin in a format that cannot hold the rate of the device', async () => {
    rate = 96000
    await tape(how({ format: 'mp3' }))
    expect([ui().taping, told()]).toEqual([false, expect.stringContaining('96 kHz, which MP3 files cannot hold')])
    await tape(how({ format: 'mp3', to: 'library' }))
    await tape()
    expect(await allRecordings()).toMatchObject([{ name: 'Three, live', rate: 96000, tags: ['take'] }])
  })
})
