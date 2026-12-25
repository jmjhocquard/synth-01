import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** The audio thread, replaced by a list of what it was sent. */
const wire = vi.hoisted(() => ({ sent: [] as Record<string, unknown>[], state: 'running', start: async (): Promise<boolean> => true, heard: async (_ms?: number): Promise<boolean> => true }))
vi.mock('../../src/audio/host.ts', () => ({
  FIREFOX: false,
  host: {
    get state() { return wire.state },
    tele: new Float32Array(300), position: () => 0, configure() {}, sample: async () => null, onTele: () => () => {},
    start: () => wire.start(), heard: (ms?: number) => wire.heard(ms), send: (m: Record<string, unknown>) => void wire.sent.push(m),
  },
}))
const { chooseMidi, connectMidi, disconnectMidi, receive } = await import('../../src/input/midi.ts')
const engine = await import('../../src/state/engine.ts')
const { newProject } = await import('../../src/project/schema.ts')
const { openProject, part, setFocus, setState, state } = await import('../../src/state/store.ts')
const { useUi } = await import('../../src/ui/ui.ts')

const notes = () => wire.sent.filter((m) => m.t === 'on' || m.t === 'off').map((m) => `${m.t} ${m.part}:${m.note}`)
/** Notes the audio thread would still be sounding. */
const ringing = () => {
  const on = new Set<string>()
  for (const m of wire.sent) if (m.t === 'on') on.add(`${m.part}:${m.note}`); else if (m.t === 'off') on.delete(`${m.part}:${m.note}`); else if (m.t === 'panic') on.clear()
  return [...on]
}
const ON = 0x90, OFF = 0x80, CC = 0xb0
beforeEach(() => { openProject(newProject('T'), null); wire.state = 'running'; wire.start = async () => true; wire.heard = async () => true; setState({ ccMap: {}, learn: null, chord: 'off', lock: false, hold: false } as never); engine.panic(); wire.sent.length = 0 })

describe('held notes', () => {
  it('a note that is let go before the sound has started never hangs', async () => {
    let ready = (_: boolean) => {}
    wire.state = 'off'
    wire.start = () => new Promise((r) => { ready = r })
    engine.noteOn('touch:1', 60, 0.8)
    engine.noteOff('touch:1')
    engine.noteOn('touch:2', 64, 0.8)
    ready(true)
    await new Promise((r) => setTimeout(r))
    expect(ringing()).toEqual(['0:64'])
    engine.noteOff('touch:2')
    expect(ringing()).toEqual([])
  })
  it('a slow start plays the key that is still down, and nothing that was let go or stopped', async () => {
    let ready = (_: boolean) => {}
    const slow = () => { wire.state = 'suspended'; wire.heard = (ms) => (ms ? new Promise((r) => { ready = r }) : Promise.resolve(false)) }, wait = () => new Promise((r) => setTimeout(r))
    slow()
    engine.noteOn('midi:k:0:60', 60, 0.8)
    await wait()
    expect(ringing()).toEqual([])
    ready(true)
    await wait()
    expect(ringing()).toEqual(['0:60'])
    engine.noteOff('midi:k:0:60')
    for (const end of [() => engine.noteOff('midi:k:0:62'), () => engine.panic()]) {
      engine.noteOn('midi:k:0:62', 62, 0.8)
      await wait()
      wire.sent.length = 0
      end()
      const late = performance.now() + 2000, clock = vi.spyOn(performance, 'now').mockReturnValue(late)
      ready(true)
      await wait()
      clock.mockRestore()
      expect(notes().filter((x) => x.startsWith('on'))).toEqual([])
    }
  })
  it.each(['Hold', 'the pedal'])('a slow start does not play a key that only %s keeps, with no finger on it', async (by) => {
    let ready = (_: boolean) => {}
    wire.state = 'suspended'
    wire.heard = (ms) => (ms ? new Promise((r) => { ready = r }) : Promise.resolve(false))
    // Let go before the first wait is over, and in the middle of the long one.
    for (const early of [true, false]) {
      if (by === 'Hold') engine.setHold(true); else receive('k', [CC, 64, 127])
      const source = by === 'Hold' ? 'kb:1' : 'midi:k:0:62'
      if (by === 'Hold') engine.noteOn(source, 62, 0.8); else receive('k', [ON, 62, 90])
      const up = () => { if (by === 'Hold') engine.noteOff(source); else receive('k', [OFF, 62, 0]) }
      if (early) up()
      await new Promise((r) => setTimeout(r))
      if (!early) up()
      ready(true)
      await new Promise((r) => setTimeout(r))
      expect(ringing()).toEqual([])
      // Nor does it stay lit, as if it were sounding.
      expect([...engine.soundingNotes()]).toEqual([])
      if (by === 'Hold') engine.setHold(false); else receive('k', [CC, 64, 0])
    }
  })
  it('a key still held when the sound could not start is not kept by Hold when it is let go', async () => {
    let ready = (_: boolean) => {}
    wire.state = 'suspended'
    wire.heard = (ms) => (ms ? new Promise((r) => { ready = r }) : Promise.resolve(false))
    engine.setHold(true)
    engine.noteOn('kb:1', 62, 0.8)
    await new Promise((r) => setTimeout(r))
    ready(false)
    await new Promise((r) => setTimeout(r))
    engine.noteOff('kb:1')
    expect([...engine.soundingNotes()]).toEqual([])
    engine.setHold(false)
  })
  it('sliding over keys before the sound has started leaves only the last one sounding', async () => {
    let ready = (_: boolean) => {}
    wire.state = 'off'
    wire.start = () => new Promise((r) => { const was = ready; ready = (ok) => { was(ok); r(ok) } })
    for (const n of [60, 62, 64]) engine.noteOn('flat:1', n, 0.8)
    ready(true)
    await new Promise((r) => setTimeout(r))
    expect(ringing()).toEqual(['0:64'])
    engine.noteOff('flat:1')
    expect(ringing()).toEqual([])
  })
  it('a quick first tap, over before the sound has started, is still played', async () => {
    let ready = (_: boolean) => {}
    wire.state = 'off'
    wire.start = () => new Promise((r) => { ready = r })
    engine.noteOn('flat:1', 60, 0.8)
    engine.noteOff('flat:1')
    wire.sent.length = 0
    ready(true)
    await new Promise((r) => setTimeout(r))
    expect(notes()).toEqual(['on 0:60', 'off 0:60'])
  })
  it('a note ends in the part it began in, even after another part is chosen', () => {
    engine.noteOn('kb:KeyA', 60, 0.8)
    setFocus(2)
    engine.noteOff('kb:KeyA')
    expect(notes()).toEqual(['on 0:60', 'off 0:60'])
  })
  it('a pitch held twice rings until both hands let go', () => {
    engine.noteOn('kb:KeyA', 60, 0.8)
    engine.noteOn('3d:1', 60, 0.8)
    engine.noteOff('kb:KeyA')
    expect(ringing()).toEqual(['0:60'])
    engine.noteOff('3d:1')
    expect(ringing()).toEqual([])
  })
  it('Hold keeps what was played until the next press, from every kind of key', () => {
    engine.setHold(true)
    for (const [a, b] of [['kb:KeyA', 'kb:KeyS'], ['3d:1', 'flat:2'], ['midi:x:0:60', 'kb:KeyD']]) {
      engine.noteOn(a, 60, 0.8)
      engine.noteOn(b, 64, 0.8)
      engine.noteOff(a)
      engine.noteOff(b)
      expect(ringing(), a).toEqual(['0:60', '0:64'])
      // A short preview of a note in the editors neither ends the chord nor stays.
      engine.noteOn('edit:1', 72, 0.8)
      engine.noteOff('edit:1')
      expect(ringing(), a).toEqual(['0:60', '0:64'])
      engine.noteOn(a, 67, 0.8)
      expect(ringing(), a).toEqual(['0:67'])
      engine.noteOff(a)
      engine.setHold(false)
      expect(ringing(), a).toEqual([])
      engine.setHold(true)
    }
    // Sliding from key to key leaves no trail behind.
    engine.noteOn('flat:9', 60, 0.8)
    engine.noteOn('flat:9', 62, 0.8)
    expect(ringing()).toEqual(['0:62'])
    engine.noteOff('flat:9')
    engine.releaseSources('')
    expect(ringing()).toEqual([])
  })
  it('losing the window releases the letter keys and nothing else', () => {
    engine.noteOn('kb:KeyA', 60, 0.8)
    engine.noteOn('midi:x:0:64', 64, 0.8)
    engine.releaseSources('kb:')
    expect(ringing()).toEqual(['0:64'])
  })
})
describe('MIDI input', () => {
  it('listens to one channel when asked, but always lets notes go', () => {
    receive('x', [ON | 2, 60, 100])
    chooseMidi({ midiChannel: 2 })
    expect(ringing()).toEqual([])
    receive('x', [ON | 2, 61, 100])
    receive('x', [CC | 2, 1, 127])
    expect(wire.sent.filter((m) => m.t === 'wheel')).toEqual([])
    receive('x', [ON | 1, 62, 100])
    expect(ringing()).toEqual(['0:62'])
    receive('x', [OFF | 1, 62, 0])
    expect(ringing()).toEqual([])
    chooseMidi({ midiChannel: 0 })
  })
  it('assigns pressure on the keys and a controller to a control and a macro, and a program change picks a sound', async () => {
    const { PRESETS } = await import('../../src/content/presets.ts')
    receive('x', [0xd0, 100])
    expect(part().params).toEqual(newProject().parts[0].params)
    setState({ learn: 'oscA.fm' })
    receive('x', [0xd0, 100])
    setState({ learn: 'macro:3' })
    receive('x', [CC, 21, 5])
    expect(state().ccMap).toEqual({ 128: 'oscA.fm', 21: 'macro:3' })
    receive('x', [0xd0, 127])
    receive('x', [CC, 21, 127])
    expect(part().params['oscA.fm']).toBe(1)
    expect(part().macros![3].value).toBe(1)
    expect(part().params['reverb.on']).toBe(1)
    receive('x', [0xc0, 3])
    expect(part().name).toBe(PRESETS[3].name)
    receive('x', [0xc0, 127])
    expect(part().name).toBe(PRESETS[3].name)
  })
  it('says what arrives while the settings are open', () => {
    useUi.setState({ dialog: 'settings', midiHeard: '' })
    receive('x', [ON | 9, 60, 100])
    receive('x', [OFF | 9, 60, 0])
    expect(useUi.getState().midiHeard).toBe('note C4, channel 10')
    useUi.setState({ dialog: null, midiHeard: '' })
  })
  it('plays and releases, with a silent note-on as a release', () => {
    receive('x', [ON, 60, 100])
    receive('x', [ON, 62, 1])
    receive('x', [ON, 60, 0])
    receive('x', [OFF, 62, 64])
    expect(notes()).toEqual(['on 0:60', 'on 0:62', 'off 0:60', 'off 0:62'])
  })
  it('the pedal keeps lifted keys sounding, not those still held', () => {
    receive('x', [CC, 64, 127])
    receive('x', [ON, 60, 100])
    receive('x', [ON, 64, 100])
    receive('x', [OFF, 60, 0])
    expect(ringing()).toEqual(['0:60', '0:64'])
    receive('x', [CC, 64, 0])
    expect(ringing()).toEqual(['0:64'])
    receive('x', [OFF, 64, 0])
    expect(ringing()).toEqual([])
  })
  it('a key struck again under the pedal is held by the finger, not by the pedal', () => {
    receive('x', [CC, 64, 127])
    receive('x', [ON, 60, 100])
    receive('x', [OFF, 60, 0])
    receive('x', [ON, 60, 100])
    receive('x', [CC, 64, 0])
    expect(ringing()).toEqual(['0:60'])
    receive('x', [OFF, 60, 0])
    expect(ringing()).toEqual([])
  })
  it('channels and devices do not release each other', () => {
    receive('x', [ON, 60, 100])
    receive('y', [ON, 64, 100])
    receive('x', [ON | 1, 67, 100])
    receive('y', [OFF, 60, 0])
    receive('x', [OFF, 67, 0])
    expect(ringing()).toEqual(['0:60', '0:64', '0:67'])
  })
  it('learns a controller, moves the control and gives it up to a new one', () => {
    setState({ learn: 'filter.res' })
    receive('x', [CC, 21, 64])
    expect(state().ccMap).toEqual({ 21: 'filter.res' })
    receive('x', [CC, 21, 127])
    expect(part().params['filter.res']).toBe(1)
    setState({ learn: 'filter.res' })
    receive('x', [CC, 22, 0])
    expect(state().ccMap).toEqual({ 22: 'filter.res' })
  })
  it('the mod wheel and the pedal cannot be learned by accident', () => {
    setState({ learn: 'filter.res' })
    receive('x', [CC, 1, 64])
    receive('x', [CC, 64, 0])
    expect([state().ccMap, state().learn]).toEqual([{}, 'filter.res'])
  })
  it('ignores broken, partial and unknown messages', () => {
    for (const m of [[], [ON], [ON, 60], [0xf8], [0xff], [0xf0, 1, 2, 0xf7], [60, 100]]) expect(() => receive('x', m)).not.toThrow()
    expect(ringing()).toEqual([])
  })
})
describe('MIDI devices', () => {
  afterEach(() => { disconnectMidi(); vi.unstubAllGlobals() })
  const plugIn = async (...ids: string[]) => {
    const inputs = new Map(ids.map((id) => [id, { id, name: `Keys ${id}`, state: 'connected', onmidimessage: null as ((e: { data: Uint8Array }) => void) | null }]))
    const access = { inputs, onstatechange: null as (() => void) | null }
    vi.stubGlobal('navigator', { requestMIDIAccess: async () => access })
    await connectMidi()
    return { inputs, access, play: (id: string, ...m: number[]) => inputs.get(id)!.onmidimessage!({ data: Uint8Array.from(m) }) }
  }
  it.each(['marked as gone', 'dropped from the list'])('unplugging a keyboard (%s) releases its notes, pedal included', async (how) => {
    const d = await plugIn('a', 'b')
    expect(useUi.getState().midiInputs).toEqual(['Keys a', 'Keys b'])
    d.play('a', CC, 64, 127)
    d.play('a', ON, 60, 100)
    d.play('a', OFF, 60, 0)
    d.play('a', ON, 62, 100)
    d.play('b', ON, 64, 100)
    if (how === 'marked as gone') d.inputs.get('a')!.state = 'disconnected'
    else d.inputs.delete('a')
    d.access.onstatechange!()
    expect(ringing()).toEqual(['0:64'])
    expect(useUi.getState().midiInputs).toEqual(['Keys b'])
  })
  it('switching MIDI off releases everything and stops listening', async () => {
    const d = await plugIn('a')
    d.play('a', ON, 60, 100)
    disconnectMidi()
    expect(ringing()).toEqual([])
    expect(d.inputs.get('a')!.onmidimessage).toBeNull()
  })
  it('a refusal is reported, not thrown', async () => {
    vi.stubGlobal('navigator', { requestMIDIAccess: async () => { throw new Error('no') } })
    await connectMidi()
    expect(useUi.getState().midi).toBe('denied')
  })
})
