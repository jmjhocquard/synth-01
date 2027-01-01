import { useMidi } from '../../input/midi/state.ts'
import { useStore } from '../../state/store.ts'
import { openDialog } from '../ui.ts'

/** What the button in the header and the menu say about MIDI. */
export function useMidiWords() {
  const status = useMidi((s) => s.status), n = useMidi((s) => s.inputs.length), clock = useMidi((s) => s.clock), led = useStore((s) => !!s.midi.clock.from)
  const on = { off: 'off', asking: 'waiting for permission', on: n ? `on, ${n === 1 ? '1 device' : `${n} devices`}` : 'on, no device plugged in', denied: 'refused by the browser', unsupported: 'not in this browser', failed: 'could not be opened' }[status]
  return { status, on, state: clock.state, clock: status === 'on' && led ? { none: 'no clock yet', waiting: 'waiting for the clock', locked: `follows ${clock.tempo.toFixed(1)}`, lost: 'clock lost' }[clock.state] : '', lost: led && clock.state === 'lost', tempo: clock.state === 'locked' ? Math.round(clock.tempo) : 0 }
}
/** Lit while MIDI is on, and it blinks with what arrives. */
export function MidiLight() {
  const { status, on, clock, lost, state } = useMidiWords(), none = useMidi((s) => s.status === 'on' && !s.inputs.length), beat = useMidi((s) => s.beat)
  return <button type="button" className="midi-light" data-state={lost ? 'lost' : none ? 'alone' : status} aria-label={`MIDI: ${on}${clock ? `, ${clock}` : ''}`} title={`MIDI: ${on}${clock ? `, ${clock}` : ''}`} onClick={() => openDialog('midi')}>
    <i key={beat} className={status === 'on' ? 'lamp on' : 'lamp'} data-hit={beat > 0 || undefined} aria-hidden="true" /><span>MIDI</span>{clock && <small>{state === 'locked' ? <><span>follows </span>{clock.slice(8)}</> : state === 'lost' ? <><span>clock </span>lost</> : 'waiting'}</small>}
  </button>
}
