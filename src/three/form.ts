import { useSyncExternalStore } from 'react'
import { isKit } from '../music/kit.ts'
import { degree, isScale } from '../music/theory.ts'
import { DECK } from '../spec/plan.ts'
import type { State } from '../state/store.ts'

/** What stands at the front of the instrument: the keys, or sixteen pads in their place. Chosen by the player alone, never by the MIDI device that is plugged in. */
export type Form = 'keys' | 'pads'
const heard = new Set<() => void>()
const read = (): Form => { try { return localStorage.getItem('form') === 'pads' ? 'pads' : 'keys' } catch { return 'keys' } }
let form = read()
export const formNow = () => form
export function setForm(f: Form) {
  form = f
  try { localStorage.setItem('form', f) } catch { /* Storage is blocked: the choice lasts until the page closes. */ }
  for (const h of heard) h()
}
export const onForm = (h: () => void) => { heard.add(h); return () => { heard.delete(h) } }
export const useForm = () => useSyncExternalStore(onForm, formNow)

/** A kit has twelve drums, six across as on the page. The two columns left over at the right repeat what a hand plays most: kick and snare, closed and open hat. */
const KIT = [60, 61, 62, 63, 64, 65, 60, 62, 66, 67, 68, 69, 70, 71, 66, 70]
/** The note of each pad, the first at the left in front: those of the pads on the page. */
export function padNotes(s: Pick<State, 'project' | 'focus' | 'octave'>): number[] {
  if (isKit(s.project.parts[s.focus])) return KIT
  const { key, scale: raw } = s.project, scale = isScale(raw) ? raw : 'chromatic', from = Math.max(0, Math.min(108, 48 + s.octave * 12)), root = from + (((key - from) % 12) + 12) % 12
  return Array.from({ length: DECK.pads.count }, (_, i) => degree(root, i, key, scale))
}
