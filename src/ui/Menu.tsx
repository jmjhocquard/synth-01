import { MASTER_TOP, decibels } from '../spec/values.ts'
import type * as React from 'react'
import { useId, useRef, useSyncExternalStore } from 'react'
import { version } from '../../package.json'
import { starter } from '../content/demos.ts'
import { mayLeave, saveByHand } from '../state/engine.ts'
import { edit, redo, useStore } from '../state/store.ts'
import { Slide } from './parts.tsx'
import { openNew } from './Projects.tsx'
import { round } from './focus.ts'
import { useMidiWords } from './midi/Light.tsx'
import { openDialog, setSkin, setUi, SKINS, useNarrow, usePlate, useUi } from './ui.ts'
import { ArrowClockwise, Blueprint, CornersOut, Cube, Ear, Export, FileAudio, FilePlus, FloppyDisk, FolderOpen, Gear, GraduationCap, List, MusicNotes, PianoKeys, PlugsConnected, Question, SpeakerHigh, SpeakerSlash, Star, WaveSine, Waveform, X } from './signs.tsx'

const REPO = 'https://github.com/jmjhocquard/synth-01'

/** The finishes, each as a small picture of the instrument in it: glass, a light plate, a dark one, the keys. */
export function Skins() {
  const skin = useUi((u) => u.skin), name = useId()
  return <fieldset className="skins"><legend>Colours</legend>{SKINS.map((k) => <label key={k.id}><input type="radio" name={name} className="sr" checked={skin === k.id} onChange={() => setSkin(k.id)} /><span className="swatch" data-skin={k.id} aria-hidden="true"><i /><i /><i /><i /></span>{k.name}</label>)}</fieldset>
}
/** Leaves the open project once it is safe on this device, or once the player accepts losing the latest changes. */
export async function away(go: () => void | Promise<void>) {
  if (await mayLeave()) await go()
}
const onFull = (f: () => void) => { document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f) }
/** What one may want now and then. On a wide screen the strip at the top and the line have the rest; a small one finds here first what its strip has no room for. */
export function Menu() {
  const { on: midi, status } = useMidiWords(), id = useId(), box = useRef<HTMLDivElement>(null), future = useStore((s) => s.future.length > 0), narrow = useNarrow(), plate = usePlate(), flat = useUi((u) => u.flat), stage = useUi((u) => u.stage), tries = useUi((u) => u.tries), muted = useUi((u) => u.muted), volume = useStore((s) => s.project.volume), name = useStore((s) => s.project.name), saved = useStore((s) => s.saved), stored = useStore((s) => !!s.projectId), full = useSyncExternalStore(onFull, () => !!document.fullscreenElement)
  const drawn = flat || stage === 'failed'
  const go = (f: () => void) => () => { box.current?.hidePopover?.(); f() }
  const item = (Icon: typeof X, text: string, f: () => void, keys?: string) => <button type="button" aria-label={text} onClick={go(f)}><Icon size={20} /><span>{text}</span>{keys && !narrow && <small aria-hidden="true">{keys}</small>}</button>
  const link = (text: string, href: string) => <a href={href} target="_blank" rel="noreferrer">{text}</a>
  const step = (e: React.KeyboardEvent) => {
    round(e, box.current!)
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' || (e.target as HTMLElement).matches('input, select')) return
    e.preventDefault()
    const all = [...box.current!.querySelectorAll<HTMLElement>('button:not(:disabled), a, input:checked')].filter((x) => x.checkVisibility()), i = all.indexOf(e.target as HTMLElement)
    all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus()
  }
  const now = narrow && <div className="menu-side">
    <div className="menu-now">
      <button type="button" className="now" aria-pressed={muted} aria-label="Mute" onClick={() => setUi({ muted: !muted })}><span className="sign-at">{muted ? <SpeakerSlash size={22} /> : <SpeakerHigh size={22} />}</span>Mute</button>
      <button type="button" className="now" aria-label="Redo" disabled={!future} onClick={go(redo)}><span className="sign-at"><ArrowClockwise size={22} /></span>Redo</button>
      <button type="button" className="now" aria-label="MIDI" onClick={go(() => openDialog('midi'))}><span className="sign-at"><PlugsConnected size={22} /></span><i className={status === 'on' ? 'lamp on' : 'lamp'} aria-hidden="true" />MIDI<small>{status === 'on' ? midi.replace('on, ', '').replace(' plugged in', '') : status === 'off' ? 'off' : ''}</small></button>
    </div>
    <div className="menu-vol"><Slide label="Volume" value={volume} min={0} max={1} step={0.01} text={decibels(volume, MASTER_TOP)} onChange={(v) => edit('volume', (p) => ({ ...p, volume: v }))} /></div>
  </div>
  const song = <section className="menu-list of-song"><h2>Song</h2>
      {item(FilePlus, 'New project', () => void openNew(starter))}
      {!narrow && item(FolderOpen, 'Projects', () => openDialog('projects'))}
      {item(FloppyDisk, 'Save now', () => void saveByHand(), 'Ctrl S')}
      {item(Export, 'Export and record', () => openDialog('export'))}
    </section>
  const library = <section className="menu-list"><h2>Library</h2>
      {item(Waveform, 'Sound library', () => openDialog('presets'))}
      {item(FileAudio, 'Samples', () => setUi({ dialog: 'explore', explore: 'samples' }))}
      {item(PianoKeys, 'Phrases and rhythms', () => setUi({ dialog: 'explore', explore: 'phrases' }))}
      {item(WaveSine, 'Motion', () => setUi({ dialog: 'explore', explore: 'motion' }))}
      {item(MusicNotes, 'Songs', () => setUi({ dialog: 'explore', explore: 'songs' }))}
      {item(GraduationCap, 'Lessons', () => setUi({ dialog: 'explore', explore: 'lessons' }))}
      {narrow && item(Star, 'Save this sound', () => openDialog('save'))}
    </section>
  const look = <section className="menu-list"><h2>Look</h2>
      <Skins />
      {document.fullscreenEnabled && item(CornersOut, full ? 'Leave full screen' : 'Full screen', () => void (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}))}
      {(narrow || !plate) && !flat && item(Cube, 'Look at the instrument in 3D', () => setUi({ look: true }))}
      {/* Without WebGL the drawing stands in for the 3D, so the word says what is on the screen: then the 3D is asked for again. */}
      {item(drawn ? Cube : Blueprint, drawn ? 'Show the 3D instrument' : 'Show the flat drawing', () => setUi(drawn ? { flat: false, ...(flat ? {} : { tries: tries + 1 }) } : { flat: true }))}
    </section>
  const help = <section className="menu-list"><h2>Set up and help</h2>
      {item(Gear, 'Settings', () => openDialog('settings'))}
      {item(Question, 'How to play', () => openDialog('help'))}
      {item(Ear, 'I hear nothing', () => openDialog('sound'))}
    </section>
  return <>
    <button type="button" className="icon burger" aria-label="Menu" title="Menu" popoverTarget={id}><List size={22} /></button>
    <div id={id} ref={box} popover="auto" className="menu" role="group" aria-label="Menu" onKeyDown={step} onToggle={(e) => { if (e.target === box.current && e.newState === 'open') box.current!.querySelector('button')!.focus() }}>
      <div className="menu-top"><button type="button" className="icon" aria-label="Close menu" onClick={go(() => {})}><X size={22} /></button><b>SYNTH-01</b><small>Version {version}</small></div>
      {narrow && <button type="button" className="menu-song" aria-label="Projects" onClick={go(() => openDialog('projects'))}><b>{name.trim() || 'Untitled'}</b><small className={saved === 'failed' ? 'bad' : undefined}>{saved === 'failed' ? 'Not saved' : saved !== 'clean' ? 'Saving' : stored ? 'Saved. All projects' : 'All projects'}</small></button>}
      {now}
      {narrow ? <><div className="menu-col">{song}{help}</div>{library}{look}</> : <>{song}{library}{look}{help}</>}
      <div className="menu-foot">{link('About SYNTH-01', './about.html')}{link('User guide', `${REPO}/blob/main/docs/USER_GUIDE.md`)}{link('Report a problem', `${REPO}/issues`)}{link('Licences', './third-party-notices.txt')}</div>
    </div>
  </>
}
