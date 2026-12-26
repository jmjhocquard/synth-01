import { type MidiMessage, parseMidi } from '../music/midi.ts'
import { noteName } from '../music/theory.ts'
import { PRESSURE, bend, ccName, controlChange, noteOff, noteOn, play, program, rest, resume, releaseSources, stop } from '../state/engine.ts'
import { notify } from '../state/store.ts'
import { setUi, useUi } from '../ui/ui.ts'

let access: MIDIAccess | null = null
const pedal = new Set<string>()
/** Keys lifted while the pedal was down, per device and channel. */
const waiting = new Map<string, Set<string>>()

let lastHeard = 0
/** Shows what arrives while the settings are open, which tells a silent cable from a wrong channel. */
function heard(m: MidiMessage) {
  const now = performance.now()
  if (now - lastHeard < 80) return
  lastHeard = now
  const what = { on: `note ${noteName(m.a)}`, off: `note ${noteName(m.a)} let go`, cc: ccName(m.a), pressure: 'aftertouch', program: `program ${m.a + 1}`, bend: 'pitch bend', start: 'start', continue: 'continue', stop: 'stop', clock: '' }[m.type]
  setUi({ midiHeard: ['start', 'continue', 'stop'].includes(m.type) ? what : `${what}, channel ${m.channel + 1}` })
}
export function receive(device: string, bytes: ArrayLike<number>) {
  const m = parseMidi(bytes)
  if (!m) return
  const { midiChannel, dialog } = useUi.getState()
  if (dialog === 'settings' && m.type !== 'clock') heard(m)
  // Letting go is always obeyed, so changing the channel cannot leave a note hanging. Transport messages have no channel.
  if (midiChannel && m.channel !== midiChannel - 1 && ['on', 'bend', 'cc', 'pressure', 'program'].includes(m.type)) return
  const line = `midi:${device}:${m.channel}`, src = `${line}:${m.a}`
  switch (m.type) {
    case 'on':
      waiting.get(line)?.delete(src)
      noteOn(src, m.a, Math.max(0.02, m.b))
      break
    case 'off':
      if (pedal.has(line)) { waiting.set(line, (waiting.get(line) ?? new Set()).add(src)); rest(src) }
      else noteOff(src)
      break
    case 'bend': bent = m.b ? device : ''; bend(m.b); break
    case 'cc':
      if (m.a === 64) {
        if (m.b >= 0.5) pedal.add(line)
        else { pedal.delete(line); for (const s of waiting.get(line) ?? []) noteOff(s); waiting.delete(line) }
      } else controlChange(m.a, m.b)
      break
    case 'pressure': controlChange(PRESSURE, m.b); break
    case 'program': program(m.a); break
    case 'start': void play(0); break
    case 'continue': void resume(); break
    case 'stop': stop(); break
  }
}
/** The device that holds the pitch bent, if any: it cannot let go of it once nobody listens. */
let bent = ''
function release(device: string) {
  if (bent === device) { bent = ''; bend(0) }
  releaseSources(`midi:${device}:`)
  for (const k of [...pedal]) if (k.startsWith(`midi:${device}:`)) { pedal.delete(k); waiting.delete(k) }
}
const known = new Set<string>()
function attach() {
  if (!access) return
  const names: string[] = []
  // Some browsers drop an unplugged device from the list instead of marking it.
  for (const id of known) if (!access.inputs.has(id)) { known.delete(id); release(id) }
  for (const i of access.inputs.values()) {
    if (i.state !== 'connected') { release(i.id); continue }
    names.push(i.name || 'MIDI input')
    known.add(i.id)
    const only = useUi.getState().midiDevice
    if (only && only !== (i.name || 'MIDI input')) { i.onmidimessage = null; release(i.id) } else i.onmidimessage = (e) => { if (e.data) receive(i.id, e.data) }
  }
  setUi({ midi: 'on', midiInputs: names })
}
/** Listens to one device or channel, or to all. Whatever is held ends first. */
export function chooseMidi(change: { midiChannel?: number; midiDevice?: string }) {
  releaseSources('midi:')
  if (bent) { bent = ''; bend(0) }
  pedal.clear()
  waiting.clear()
  setUi(change)
  attach()
}
export async function connectMidi() {
  if (!('requestMIDIAccess' in navigator)) return setUi({ midi: 'unsupported' })
  if (useUi.getState().midi === 'asking') return
  setUi({ midi: 'asking' })
  try {
    access = await navigator.requestMIDIAccess({ sysex: false })
    access.onstatechange = attach
    attach()
    const n = useUi.getState().midiInputs.length
    notify('info', n ? `Listening to ${useUi.getState().midiInputs.join(', ')}.` : 'MIDI is on. Plug in a keyboard and it will be picked up.')
  } catch {
    setUi({ midi: 'denied' })
  }
}
export function disconnectMidi() {
  if (access) for (const i of access.inputs.values()) { i.onmidimessage = null; release(i.id) }
  if (access) access.onstatechange = null
  access = null
  setUi({ midi: 'off', midiInputs: [], midiHeard: '' })
}
