import type * as React from 'react'
import { ArrowClockwise } from '@phosphor-icons/react/dist/csr/ArrowClockwise'
import { ArrowSquareOut } from '@phosphor-icons/react/dist/csr/ArrowSquareOut'
import { CornersOut } from '@phosphor-icons/react/dist/csr/CornersOut'
import { Blueprint } from '@phosphor-icons/react/dist/csr/Blueprint'
import { Cube } from '@phosphor-icons/react/dist/csr/Cube'
import { Ear } from '@phosphor-icons/react/dist/csr/Ear'
import { Export } from '@phosphor-icons/react/dist/csr/Export'
import { FileAudio } from '@phosphor-icons/react/dist/csr/FileAudio'
import { FilePlus } from '@phosphor-icons/react/dist/csr/FilePlus'
import { FloppyDisk } from '@phosphor-icons/react/dist/csr/FloppyDisk'
import { FolderOpen } from '@phosphor-icons/react/dist/csr/FolderOpen'
import { Gear } from '@phosphor-icons/react/dist/csr/Gear'
import { GraduationCap } from '@phosphor-icons/react/dist/csr/GraduationCap'
import { List } from '@phosphor-icons/react/dist/csr/List'
import { MusicNotes } from '@phosphor-icons/react/dist/csr/MusicNotes'
import { PianoKeys } from '@phosphor-icons/react/dist/csr/PianoKeys'
import { PlugsConnected } from '@phosphor-icons/react/dist/csr/PlugsConnected'
import { Question } from '@phosphor-icons/react/dist/csr/Question'
import { WaveSine } from '@phosphor-icons/react/dist/csr/WaveSine'
import { Waveform } from '@phosphor-icons/react/dist/csr/Waveform'
import { X } from '@phosphor-icons/react/dist/csr/X'
import { useId, useRef, useSyncExternalStore } from 'react'
import { version } from '../../package.json'
import { starter } from '../content/demos.ts'
import { mayLeave, saveByHand } from '../state/engine.ts'
import { edit, redo, useStore } from '../state/store.ts'
import { Slide } from './parts.tsx'
import { openNew } from './Projects.tsx'
import { Panic } from './Transport.tsx'
import { round } from './focus.ts'
import { useMidiWords } from './midi/Light.tsx'
import { openDialog, setSkin, setUi, SKINS, useNarrow, useUi } from './ui.ts'

const REPO = 'https://github.com/jmjhocquard/synth-01'

/** Colour schemes as small pictures of themselves. */
export function Skins() {
  const skin = useUi((u) => u.skin), name = useId()
  return <fieldset className="skins"><legend>Colours</legend>{SKINS.map((k) => <label key={k.id} data-skin={k.id}><input type="radio" name={name} className="sr" checked={skin === k.id} onChange={() => setSkin(k.id)} /><span className="swatch" aria-hidden="true"><i /><i /><i /><i /><i /></span>{k.name}</label>)}</fieldset>
}
/** Leaves the open project once it is safe on this device, or once the player accepts losing the latest changes. */
export async function away(go: () => void | Promise<void>) {
  if (await mayLeave()) await go()
}
const onFull = (f: () => void) => { document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f) }
/** Everything that is needed now and then, in a drawer at the side of the instrument. */
export function Menu() {
  const { on: midi } = useMidiWords(), id = useId(), box = useRef<HTMLDivElement>(null), future = useStore((s) => s.future.length > 0), narrow = useNarrow(), flat = useUi((u) => u.flat), volume = useStore((s) => s.project.volume), full = useSyncExternalStore(onFull, () => !!document.fullscreenElement)
  const go = (f: () => void) => () => { box.current?.hidePopover?.(); f() }
  const item = (Icon: typeof X, text: string, f: () => void, keys?: string, off?: boolean, now?: string) => <button type="button" disabled={off} aria-label={text} onClick={go(f)}><Icon size={20} /><span>{text}</span>{keys && !narrow && <small aria-hidden="true">{keys}</small>}{now && <small>{now}</small>}</button>
  const link = (text: string, href: string) => <a href={href} target="_blank" rel="noreferrer"><ArrowSquareOut size={20} /><span>{text}</span></a>
  const step = (e: React.KeyboardEvent) => {
    round(e, box.current!)
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' || (e.target as HTMLElement).matches('input')) return
    e.preventDefault()
    const all = [...box.current!.querySelectorAll<HTMLElement>('button:not(:disabled), a, input:checked')], i = all.indexOf(e.target as HTMLElement)
    all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus()
  }
  // On a phone help comes before the library, which has buttons of its own on every page; on a wide screen all four are seen at once.
  const library = <section><h2>Library</h2>
      {item(Waveform, 'Sound library', () => openDialog('presets'))}
      {item(FileAudio, 'Samples', () => setUi({ dialog: 'explore', explore: 'samples' }))}
      {item(PianoKeys, 'Phrases and rhythms', () => setUi({ dialog: 'explore', explore: 'phrases' }))}
      {item(WaveSine, 'Motion', () => setUi({ dialog: 'explore', explore: 'motion' }))}
      {item(MusicNotes, 'Songs', () => setUi({ dialog: 'explore', explore: 'songs' }))}
      {item(GraduationCap, 'Lessons', () => setUi({ dialog: 'explore', explore: 'lessons' }))}
      {item(FloppyDisk, 'Save this sound', () => openDialog('save'))}
    </section>
  const display = <section><h2>Display</h2>
      <Skins />
      {document.fullscreenEnabled && item(CornersOut, full ? 'Leave full screen' : 'Full screen', () => void (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}))}
      {narrow && !flat && item(Cube, 'Look at the instrument in 3D', () => setUi({ look: true }))}
      {item(flat ? Cube : Blueprint, flat ? 'Show the 3D instrument' : 'Show the flat drawing', () => setUi({ flat: !flat }))}
    </section>
  const help = <section><h2>Settings and help</h2>
      {item(Gear, 'Settings', () => openDialog('settings'))}
      {item(PlugsConnected, 'MIDI', () => openDialog('midi'), undefined, false, midi)}
      {item(Question, 'How to play', () => openDialog('help'))}
      {item(Ear, 'I hear nothing', () => openDialog('sound'))}
      {link('About SYNTH-01', './about.html')}
      {link('User guide', `${REPO}/blob/main/docs/USER_GUIDE.md`)}
      {link('Report a problem', `${REPO}/issues`)}
      {link('Licences', './third-party-notices.txt')}
    </section>
  return <>
    <button type="button" className="icon burger" aria-label="Menu" title="Menu" popoverTarget={id}><List size={22} /></button>
    <div id={id} ref={box} popover="auto" className="menu" role="group" aria-label="Menu" onKeyDown={step} onToggle={(e) => { if (e.newState === 'open') box.current!.querySelector('button')!.focus() }}>
      <div className="menu-top"><button type="button" className="icon" aria-label="Close menu" onClick={go(() => {})}><X size={20} /></button><b>SYNTH-01</b>{narrow && <Panic />}</div>
      {narrow && <div className="menu-vol"><Slide label="Volume" value={volume} min={0} max={1} step={0.01} text={`${Math.round(volume * 100)}%`} onChange={(v) => edit('volume', (p) => ({ ...p, volume: v }))} /></div>}
      <section><h2>Song</h2>
        {item(FilePlus, 'New project', () => void openNew(starter))}
        {item(FolderOpen, 'Projects', () => openDialog('projects'))}
        {item(FloppyDisk, 'Save now', () => void saveByHand(), 'Ctrl S')}
        {item(Export, 'Export and record', () => openDialog('export'))}
        {narrow && item(ArrowClockwise, 'Redo', redo, undefined, !future)}
      </section>
      {narrow ? <>{help}{library}{display}</> : <>{library}{display}{help}</>}
      <p>Version {version}</p>
    </div>
  </>
}
