import { Books } from '@phosphor-icons/react/dist/csr/Books'
import { FileAudio } from '@phosphor-icons/react/dist/csr/FileAudio'
import { FilePlus } from '@phosphor-icons/react/dist/csr/FilePlus'
import { FolderOpen } from '@phosphor-icons/react/dist/csr/FolderOpen'
import { GraduationCap } from '@phosphor-icons/react/dist/csr/GraduationCap'
import { MusicNotes } from '@phosphor-icons/react/dist/csr/MusicNotes'
import { PianoKeys } from '@phosphor-icons/react/dist/csr/PianoKeys'
import { Waveform } from '@phosphor-icons/react/dist/csr/Waveform'
import { ArrowSquareOut } from '@phosphor-icons/react/dist/csr/ArrowSquareOut'
import { type ReactNode, useEffect, useRef } from 'react'
import { stopPreview } from '../state/engine.ts'
import { type State, called, setFocus, setState, state, useStore } from '../state/store.ts'
import type { PanelId } from '../workspace/layout.ts'
import { Glyph } from './Glyph.tsx'
import { letter } from './library.ts'
import { setUi } from './ui.ts'
import { goTo, showPanel } from './work.ts'

/** The places of the library. The first five change the open project; the others open another one. */
export const PLACES = {
  sounds: { name: 'Sounds', here: true, icon: <Waveform size={20} /> }, samples: { name: 'Samples', here: true, icon: <FileAudio size={20} /> }, phrases: { name: 'Phrases', here: true, icon: <PianoKeys size={20} /> }, rhythms: { name: 'Rhythms', here: true, icon: <Glyph name="Drums" /> }, motion: { name: 'Motion', here: true, icon: <Glyph name="lfo1" /> },
  songs: { name: 'Songs', here: false, icon: <MusicNotes size={20} /> }, projects: { name: 'Projects', here: false, icon: <FolderOpen size={20} /> }, new: { name: 'New', here: false, icon: <FilePlus size={20} /> }, lessons: { name: 'Lessons', here: false, icon: <GraduationCap size={20} /> },
} as const satisfies Record<string, { name: string; here: boolean; icon: ReactNode }>
export type Place = keyof typeof PLACES
export const goPlace = (at: Place) => setUi(at === 'sounds' ? { dialog: 'presets' } : at === 'projects' ? { dialog: 'projects' } : { dialog: 'explore', explore: at })
export const placeOf = (dialog: string | null, explore: Exclude<Place, 'sounds' | 'projects'>): Place => (dialog === 'presets' ? 'sounds' : dialog === 'projects' ? 'projects' : explore)

/** From the list of sounds in its panel to the rest of the library, which opens in a window. So these are buttons, set apart, and not tabs of the panel. */
export const MorePlaces = () => <nav className="more-places" aria-label="Library, other places">
  <p><ArrowSquareOut size={16} /> More of the library</p>
  {Object.entries(PLACES).filter(([k]) => k !== 'sounds').map(([k, p]) => <button key={k} type="button" className="small" aria-haspopup="dialog" onClick={() => goPlace(k as Place)}>{p.name}</button>)}
</nav>
/** Every place, one press away from every other. `at` is the open one. On a small screen they are one row that slides, and the open one is always in it. */
export function Places({ at, label }: { at: Place; label: string }) {
  const row = useRef<HTMLElement>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: another place is another button to bring into the row
  useEffect(() => {
    // The window around it opens after this has run, and only then has the row a width.
    const r = row.current!, w = new ResizeObserver(() => { const b = r.querySelector<HTMLElement>('[aria-current]'); if (b && r.scrollWidth > r.clientWidth) r.scrollLeft = b.offsetLeft - r.offsetLeft - (r.clientWidth - b.offsetWidth) / 2 })
    w.observe(r)
    return () => w.disconnect()
  }, [at])
  const focus = useStore((s) => s.focus), go = (here: boolean) => Object.entries(PLACES).filter(([, p]) => p.here === here).map(([k, p]) => <button key={k} type="button" aria-current={k === at ? 'page' : undefined} onClick={() => { if (k !== at) goPlace(k as Place) }}>{p.icon}<span>{called(p)}</span></button>)
  return <nav ref={row} className="places" aria-label={label}>
    <p className="places-of"><Books size={16} /> For instrument {letter(focus)}</p>{go(true)}
    <p className="places-of">Opens a project</p>{go(false)}
  </nav>
}
/** Which instrument the choice is for. Choosing another here is the same as choosing it at the top of the page. */
export function Target() {
  const parts = useStore((s) => s.project.parts), focus = useStore((s) => s.focus)
  return <div className="target" role="group" aria-label="Instrument">{parts.map((p, i) => <button key={i} type="button" className="small" aria-pressed={i === focus} title={called(p)} onClick={() => { if (i !== state().focus) { stopPreview(); setFocus(i) } }}><b>{letter(i)}</b> <span>{p.name}</span></button>)}</div>
}
/** A preview ends when the button that stops it goes away. */
export const useEndWithout = (id: string, shown = true) => useEffect(() => (shown ? () => { if (state().previewing === id) stopPreview() } : undefined), [id, shown])
/** Whatever is heard here ends with the page. */
export const useQuietEnd = () => useEffect(() => stopPreview, [])
/** What has just been opened is seen whole, also when it was at the lower edge or something above it closed. */
export const intoView = (e: HTMLElement | null) => { if (e) requestAnimationFrame(() => e.scrollIntoView({ block: 'nearest' })) }
/** To where the result can be seen and changed. Studio has every panel, so whoever works there stays there. */
export function reveal(view: 'sequence' | 'patch' | 'shape', panel: PanelId, more: Partial<State> = {}) {
  if (state().mode !== 'studio') goTo(view, more)
  else if (Object.keys(more).length) setState(more)
  showPanel(panel, state().mode)
}
