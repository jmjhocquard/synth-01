/** The places of the studio. A place is read from the view, the module and the section that were there before, and written to them, so that projects, MIDI, lessons and the undo history notice nothing. */
import { type Mode, setState, state, useStore } from '../state/store.ts'
import { GROUPS, type Ui, isNarrow, setUi, useUi } from './ui.ts'

/** In the order of the signal: what is played, where the sound begins, what shapes it, where all lines meet. */
export const PLACES = [
  { id: 'play', name: 'Play' }, { id: 'notes', name: 'Notes' }, { id: 'source', name: 'Source' }, { id: 'tone', name: 'Tone' }, { id: 'motion', name: 'Motion' }, { id: 'effects', name: 'Effects', short: 'FX' }, { id: 'mix', name: 'Mix' }, { id: 'song', name: 'Song' },
] as const
/** Off the line: the drawing of every cable, and the bench where panels stand as one likes. */
export type PlaceId = (typeof PLACES)[number]['id'] | 'cables' | 'studio'
export const nameOfPlace = (id: PlaceId) => PLACES.find((p) => p.id === id)?.name ?? (id === 'cables' ? 'Cables' : 'Studio')
export const isStage = (id: PlaceId) => GROUPS.some((g) => g.id === id)

export function placeOf(mode: Mode, module: string, section: Ui['section']): PlaceId {
  if (mode === 'shape') return (GROUPS.find((g) => (g.of as readonly string[]).includes(module)) ?? GROUPS[0]).id as PlaceId
  if (mode === 'sequence') return section === 'mix' ? 'mix' : section === 'song' ? 'song' : 'notes'
  return mode === 'perform' ? 'play' : mode === 'patch' ? 'cables' : 'studio'
}
export function usePlace(): PlaceId {
  const mode = useStore((s) => s.mode), module = useStore((s) => s.module), section = useUi((u) => u.section)
  return placeOf(mode, module, section)
}
export const placeNow = () => placeOf(state().mode, state().module, useUi.getState().section)

/** A stage opens at a module that is heard. The module that led each stage last, and how the notes were shown last: a place is found as it was left. */
const led: Record<string, string> = {}
let notes: Ui['section'] = 'roll'
export function goPlace(id: PlaceId) {
  const now = placeNow(), { module, project, focus } = state(), { params } = project.parts[focus], { section } = useUi.getState()
  if (isStage(now)) led[now] = module
  if (now === 'notes') notes = section
  const g = GROUPS.find((x) => x.id === id), to = { pending: null, announce: nameOfPlace(id) }
  if (g) setState({ ...to, mode: 'shape', module: led[id] ?? g.of.find((m) => (params[`${m}.on`] ?? 0) > 0.5) ?? g.of[0] })
  else if (id === 'notes' || id === 'mix' || id === 'song') { setUi({ section: id === 'notes' ? notes : id }); setState({ ...to, mode: 'sequence' }) }
  else setState({ ...to, mode: id === 'play' ? 'perform' : id === 'cables' ? 'patch' : isNarrow() ? 'perform' : 'studio' })
  document.getElementById('main')?.scrollTo(0, 0)
}
