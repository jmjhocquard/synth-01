import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'
import { four } from '../four.ts'

// The page can be used before the project of the last visit has come out of the database. What is pressed by then is meant for that project.
const wire = vi.hoisted(() => ({ sent: [] as Record<string, unknown>[], state: 'off', deliver: (_: unknown) => {} }))
vi.mock('../../src/audio/host.ts', () => ({
  FIREFOX: false,
  host: {
    get state() { return wire.state },
    tele: new Float32Array(300), position: () => 0, sample: async () => null, onTele: () => () => {}, onEnded() {}, hush() {}, onPreviewed() {}, configure() {}, watch() {},
    start: async () => true, heard: async () => true, send: (m: Record<string, unknown>) => void wire.sent.push(m),
  },
}))
vi.mock('../../src/state/db.ts', async (real) => ({ ...(await real<object>()), lastProject: () => new Promise((r) => { wire.deliver = r }) }))
for (const t of ['window', 'document']) vi.stubGlobal(t, { addEventListener() {}, setTimeout, visibilityState: 'visible' })
vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} })
const settle = () => new Promise((r) => setTimeout(r, 20)), sent = (t: string) => wire.sent.filter((m) => m.t === t)
let engine: typeof import('../../src/state/engine.ts'), store: typeof import('../../src/state/store.ts'), booted: Promise<unknown> | undefined
const arrives = async () => { wire.deliver({ id: 'p1', project: { ...four('Last'), tempo: 101 } }); await booted; await settle() }
beforeEach(async () => {
  vi.resetModules()
  wire.sent.length = 0
  wire.state = 'off'
  store = await import('../../src/state/store.ts')
  engine = await import('../../src/state/engine.ts')
  booted = engine.boot(() => four('Empty'))
  await settle()
})

it('Play waits for the project and plays it', async () => {
  void engine.play()
  await settle()
  expect(sent('play')).toHaveLength(0)
  await arrives()
  expect(store.state()).toMatchObject({ playing: true, project: { name: 'Last', tempo: 101 } })
  // The project is sent first, and nothing silences it afterwards.
  expect(wire.sent.map((m) => m.t).filter((t) => t === 'panic' || t === 'play')).toEqual(['panic', 'play'])
})
it('Stop takes that back', async () => {
  void engine.play()
  await settle()
  engine.stop()
  await arrives()
  expect(sent('play')).toHaveLength(0)
  expect(store.state().playing).toBe(false)
})
it('Record begins in the project that was opened', async () => {
  void engine.record()
  await arrives()
  expect(store.state()).toMatchObject({ recording: true, project: { name: 'Last' } })
})
it.each(['off', 'running'])('a key that is still down sounds once the project is there, with the sound %s', async (now) => {
  wire.state = now
  engine.noteOn('kb:a', 60, 0.8)
  await settle()
  expect(sent('on')).toHaveLength(0)
  await arrives()
  expect(sent('on')).toMatchObject([{ note: 60 }])
  engine.noteOff('kb:a')
  expect(sent('off').length).toBeGreaterThan(0)
})
it('what was opened by hand in the meantime stays', async () => {
  store.openProject(four('By hand'), null)
  await arrives()
  expect(store.state()).toMatchObject({ project: { name: 'By hand' }, projectId: null })
})
