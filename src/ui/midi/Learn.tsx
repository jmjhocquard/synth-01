import { targetName } from '../../input/midi.ts'
import { useMidi } from '../../input/midi/state.ts'
import { sourceName } from '../../input/midi/words.ts'
import { setState, state, useStore } from '../../state/store.ts'
import { landOn, setUi, useUi } from '../ui.ts'

/** Waits for a knob or button of a MIDI device, which from then on moves `id`. Seen while controls are being assigned; what moves `id` already is always named. */
export function Learn({ id, name }: { id: string; name: string }) {
  const on = useStore((s) => s.learn === id), midi = useMidi((s) => s.status === 'on'), mode = useUi((u) => u.assigning), by = useStore((s) => { const m = s.midi.mappings.find((x) => x.to === id); return m ? sourceName(m) : '' })
  const shown = on ? 'Move it' : by || 'Assign'
  return midi && (mode || on || by) && <button type="button" className="learn" data-by={by || undefined} aria-pressed={on} aria-label={`${shown === 'Assign' ? '' : `${shown}. `}Assign a MIDI controller to ${name}`} onClick={() => setState({ learn: on ? null : id })}>{shown}</button>
}
export const assign = (on: boolean) => { setUi({ assigning: on }); setState(on ? { notices: state().notices.filter((n) => n.kind === 'error') } : { learn: null }) }
/** What to do while every control offers to be assigned, and the way out. */
export function AssignBar() {
  const on = useUi((u) => u.assigning), midi = useMidi((s) => s.status === 'on'), to = useStore((s) => s.learn)
  if (!on || !midi) return null
  return <section className="lesson assigning" aria-label="Assign controllers">
    <p role="status">{to ? `Now move something on your device. It will move: ${targetName(to)}.` : 'Press Assign under a control in Perform or Shape, then move a knob on your device.'}</p>
    <div className="row"><button type="button" className="primary" onClick={(e) => { assign(false); landOn(e, '#main') }}>Done</button></div>
  </section>
}
