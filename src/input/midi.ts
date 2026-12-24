import { parseMidi } from '../music/midi.ts'
import { bend, controlChange, noteOff, noteOn, play, releaseSources, stop } from '../state/engine.ts'
import { notify } from '../state/store.ts'
import { setUi, useUi } from '../ui/ui.ts'

let access: MIDIAccess | null = null
const pedal = new Set<string>()
/** Keys lifted while the pedal was down, per device and channel. */
const waiting = new Map<string, Set<string>>()

export function receive(device: string, bytes: ArrayLike<number>) {
  const m = parseMidi(bytes)
  if (!m) return
  const line = `midi:${device}:${m.channel}`, src = `${line}:${m.a}`
  switch (m.type) {
    case 'on':
      waiting.get(line)?.delete(src)
      noteOn(src, m.a, Math.max(0.02, m.b))
      break
    case 'off':
      if (pedal.has(line)) waiting.set(line, (waiting.get(line) ?? new Set()).add(src))
      else noteOff(src)
      break
    case 'bend': bend(m.b); break
    case 'cc':
      if (m.a === 64) {
        if (m.b >= 0.5) pedal.add(line)
        else { pedal.delete(line); for (const s of waiting.get(line) ?? []) noteOff(s); waiting.delete(line) }
      } else controlChange(m.a, m.b)
      break
    case 'start': void play(0); break
    case 'continue': void play(null); break
    case 'stop': stop(); break
  }
}
function release(device: string) {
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
    i.onmidimessage = (e) => { if (e.data) receive(i.id, e.data) }
  }
  setUi({ midi: 'on', midiInputs: names })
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
  setUi({ midi: 'off', midiInputs: [] })
}
