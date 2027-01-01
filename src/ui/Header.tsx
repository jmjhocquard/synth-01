import { ArrowClockwise } from '@phosphor-icons/react/dist/csr/ArrowClockwise'
import { ArrowCounterClockwise } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { Check } from '@phosphor-icons/react/dist/csr/Check'
import { CircleDashed } from '@phosphor-icons/react/dist/csr/CircleDashed'
import { FolderOpen } from '@phosphor-icons/react/dist/csr/FolderOpen'
import { Layout as LayoutIcon } from '@phosphor-icons/react/dist/csr/Layout'
import { GridFour } from '@phosphor-icons/react/dist/csr/GridFour'
import { PianoKeys } from '@phosphor-icons/react/dist/csr/PianoKeys'
import { Plugs } from '@phosphor-icons/react/dist/csr/Plugs'
import { SlidersHorizontal } from '@phosphor-icons/react/dist/csr/SlidersHorizontal'
import { type Mode, redo, setState, state, undo, useStore } from '../state/store.ts'
import { Menu } from './Menu.tsx'
import { SoundTrouble } from './Sound.tsx'
import { Parts } from './Instruments.tsx'
import { Go, Panic, Transport } from './Transport.tsx'
import { Panels } from './Workspace.tsx'
import { MidiLight } from './midi/Light.tsx'
import { landOn, openDialog, useNarrow } from './ui.ts'

export const MODES: { id: Mode; name: string; icon: typeof Plugs }[] = [{ id: 'perform', name: 'Perform', icon: PianoKeys }, { id: 'shape', name: 'Shape', icon: SlidersHorizontal }, { id: 'patch', name: 'Patch', icon: Plugs }, { id: 'sequence', name: 'Sequence', icon: GridFour }, { id: 'studio', name: 'Studio', icon: LayoutIcon }]

/** Whatever scrolls in this layout: the page, the view, or a part of it. */
export const toTop = () => { scrollTo(0, 0); for (const el of document.querySelectorAll('#main, #main .sequence, #main .shape')) el.scrollTo(0, 0) }
export function Modes() {
  const mode = useStore((s) => s.mode), narrow = useNarrow()
  return <nav className="modes" aria-label="Views">{MODES.filter((m) => !narrow || m.id !== 'studio').map(({ id, name, icon: Icon }) => <button key={id} type="button" aria-current={mode === id ? 'page' : undefined} onClick={() => { setState({ mode: id, pending: null, announce: `${name} view` }); toTop() }}><Icon size={20} />{name}</button>)}</nav>
}
/** Bottom bar on small screens: Play, Stop and the views. */
export const Dock = () => <div className="dock"><Go /><Modes /></div>
export function Header() {
  const name = useStore((s) => s.project.name), saved = useStore((s) => s.saved), told = useStore((s) => s.told && s.saved === 'clean'), stored = useStore((s) => !!s.projectId), past = useStore((s) => s.past.length > 0), future = useStore((s) => s.future.length > 0), narrow = useNarrow()
  return (
    <header className="top">
      <div className="top-row">
        <Menu />
        <h1>SYNTH-01 <small>MK II</small></h1>
        <button type="button" className="proj" onClick={() => openDialog('projects')}><FolderOpen size={20} /><span><span className="sr">Project: </span>{name.trim() || 'Untitled'}</span><small className={saved === 'failed' ? 'bad' : told ? 'told' : undefined}>{saved === 'failed' ? 'Not saved' : saved !== 'clean' ? 'Saving' : stored ? 'Saved' : ''}</small>{!narrow && <i className="kept" title={saved === 'failed' ? 'Not saved' : saved !== 'clean' ? 'Saving' : stored ? 'Saved' : undefined}>{saved === 'clean' && stored ? <Check size={16} weight="bold" /> : saved === 'saving' || saved === 'pending' ? <CircleDashed size={16} weight="bold" /> : null}</i>}</button>
        {!narrow && <Transport />}
        <div className="tools">
          <button type="button" className="icon" aria-label="Undo" title="Undo (Ctrl Z)" disabled={!past} onClick={(e) => { undo(); if (!state().past.length) landOn(e, '[aria-label="Redo"]', '.proj') }}><ArrowCounterClockwise size={20} /></button>
          <button type="button" className="icon redo" aria-label="Redo" title="Redo (Ctrl Shift Z)" disabled={!future} onClick={(e) => { redo(); if (!state().future.length) landOn(e, '[aria-label="Undo"]') }}><ArrowClockwise size={20} /></button>
          {!narrow && <MidiLight />}
          <Panic />
          <SoundTrouble />
        </div>
      </div>
      <div className="top-row second">{!narrow && <><Modes /><Panels /></>}<Parts /></div>
    </header>
  )
}
