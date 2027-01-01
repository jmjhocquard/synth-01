import { useMidi } from '../../input/midi/state.ts'
import { sourceName } from '../../input/midi/words.ts'
import { setState, useStore } from '../../state/store.ts'

/** Waits for a knob or button of a MIDI device, which from then on moves `id`. Shows what does so already. */
export function Learn({ id, name }: { id: string; name: string }) {
  const on = useStore((s) => s.learn === id), midi = useMidi((s) => s.status === 'on'), by = useStore((s) => { const m = s.midi.mappings.find((x) => x.to === id); return m ? sourceName(m) : '' })
  const shown = on ? 'Move it' : by || 'Assign'
  return midi && <button type="button" className="learn" aria-pressed={on} aria-label={`${shown === 'Assign' ? '' : `${shown}. `}Assign a MIDI controller to ${name}`} onClick={() => setState({ learn: on ? null : id })}>{shown}</button>
}
