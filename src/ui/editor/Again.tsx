import { ArrowClockwise } from '@phosphor-icons/react/dist/csr/ArrowClockwise'
import { ArrowCounterClockwise } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { redo, undo, useStore } from '../../state/store.ts'

/** Undo and Redo inside the window, which covers the ones in the top bar. */
export function Again() {
  const past = useStore((q) => q.past.length > 0), future = useStore((q) => q.future.length > 0)
  return <span className="ed-undo"><button type="button" className="icon" aria-label="Undo" title="Undo (Ctrl Z)" disabled={!past} onClick={undo}><ArrowCounterClockwise size={20} /></button><button type="button" className="icon" aria-label="Redo" title="Redo (Ctrl Shift Z)" disabled={!future} onClick={redo}><ArrowClockwise size={20} /></button></span>
}
