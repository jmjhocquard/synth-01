import { Copy } from '@phosphor-icons/react/dist/csr/Copy'
import { Trash } from '@phosphor-icons/react/dist/csr/Trash'
import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { host } from '../audio/host.ts'
import type { WavFormat } from '../audio/wav.ts'
import { chooseMidi, connectMidi, disconnectMidi } from '../input/midi.ts'
import { toMidi } from '../music/midi.ts'
import { newProject, patchJson, quickFor } from '../project/schema.ts'
import { type ProjectRow, db, deleteProject, duplicateProject, openStored } from '../state/db.ts'
import { ccName, download, fileName, openFile, saveCopy, saveNow } from '../state/engine.ts'
import { edit, endGesture, notify, openProject, part, say, setState, spotName, state, useStore } from '../state/store.ts'
import { refuse } from './library.ts'
import { away, Skins } from './Menu.tsx'
import { Dialog, Field, Import, Slide } from './parts.tsx'
import { Presets, SaveSound } from './Browser.tsx'
import { exportWav, tape } from './jobs.ts'
import { MacroDialog, SnapDialog } from './Live.tsx'
import { Explore } from './Explore.tsx'
import { SoundDialog } from './Sound.tsx'
import { landOn, openDialog, refocus, setUi, useCoarse, useUi } from './ui.ts'

function Projects() {
  const [rows, setRows] = useState<ProjectRow[]>([]), id = useStore((s) => s.projectId), name = useStore((s) => s.project.name), notes = useStore((s) => s.project.notes)
  const refresh = () => db.projects.orderBy('updated').reverse().toArray().then((all) => flushSync(() => setRows(all)), refuse)
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once on open
  useEffect(() => { void (state().saved === 'clean' ? refresh() : saveNow().then(refresh)) }, [])
  const leave = (go: () => void | Promise<void>) => away(async () => { await go(); openDialog(null) })
  const list = useRef<HTMLUListElement>(null)
  const remove = async (r: ProjectRow, i: number) => {
    if (!confirm(`Delete "${r.name}" from this device? This cannot be undone.`)) return
    try { await deleteProject(r.id, state().project) } catch { return refuse() }
    await refresh()
    say(`${r.name} deleted`)
    refocus(list.current, '.card', i)
  }
  return <Dialog title="Projects" wide>
    <div className="two">
      <div>
        <Field label="Name">{(x) => <input id={x} value={name} maxLength={80} onChange={(e) => edit('name', (p) => ({ ...p, name: e.target.value }))} onBlur={endGesture} />}</Field>
        <Field label="Notes">{(x) => <textarea id={x} rows={3} value={notes} maxLength={2000} onChange={(e) => edit('notes', (p) => ({ ...p, notes: e.target.value }))} onBlur={endGesture} />}</Field>
        <div className="row"><button type="button" onClick={() => void leave(() => openProject(newProject(), null))}>New project</button>
          <button type="button" onClick={() => void saveCopy().then((ok) => (ok ? refresh() : undefined))}>Save a copy</button>
          <Import label="Open a project or MIDI file" accept=".json,application/json,.mid,.midi,audio/midi" onFile={(f) => void leave(() => openFile(f))} />
          <button type="button" onClick={() => openDialog('explore')}>Songs, phrases and lessons</button></div>
      </div>
      <div><h3>On this device</h3>
        {rows.length ? <ul className="list" ref={list} tabIndex={-1} aria-label="Projects on this device">{rows.map((r, i) => <li key={r.id}>
          <button type="button" className={r.id === id ? 'card on' : 'card'} aria-pressed={r.id === id} onClick={() => void leave(async () => {
            try { const p = await openStored(r.id); if (p) openProject(p, r.id) } catch (e) { notify('error', e instanceof Error ? e.message : 'That project could not be opened.') }
          })}><b>{r.name || 'Untitled'}</b><span>{new Date(r.updated).toLocaleString()}</span></button>
          <button type="button" className="icon" aria-label={`Duplicate ${r.name}`} onClick={() => void duplicateProject(r.id).then(async (n) => { await refresh(); if (n) say(`${n} added`) }, refuse)}><Copy size={18} /></button>
          {r.id !== id && <button type="button" className="icon" aria-label={`Delete ${r.name}`} onClick={() => void remove(r, i)}><Trash size={18} /></button>}
        </li>)}</ul> : <p>Projects save themselves here as you work.</p>}
        <p className="help">Everything stays in this browser. Clearing site data removes it, so export anything you want to keep.</p>
      </div>
    </div>
  </Dialog>
}
function Exports() {
  const p = useStore((s) => s.project), taping = useUi((u) => u.taping), busy = useUi((u) => u.exporting), done = useUi((u) => u.exported), silent = useUi((u) => u.silent)
  const [bits, setBits] = useState<WavFormat>(24), [rate, setRate] = useState(48000), [loops, setLoops] = useState(2), [what, setWhat] = useState('mix')
  const base = fileName(p.name)
  const midi = () => { if (!p.parts.some((q) => q.patterns.some((x) => x.notes.length))) return notify('error', 'There are no notes to export yet.'); try { download(toMidi(p), `${base}.mid`, 'audio/midi') } catch (e) { notify('error', e instanceof Error ? e.message : 'The export failed.') } }
  const x = part()
  return <Dialog title="Export">
    <h3>Audio</h3>
    <div className="grid2">
      <Field label="What">{(id) => <select id={id} value={what} onChange={(e) => setWhat(e.target.value)}><option value="mix">Full mix</option><option value="stems">One file per part</option>{p.parts.map((q, i) => <option key={i} value={i}>{`Part ${'ABCD'[i]}, ${q.name}`}</option>)}</select>}</Field>
      <Field label="Format">{(id) => <select id={id} value={bits} onChange={(e) => setBits(Number(e.target.value) as WavFormat)}><option value={16}>16-bit</option><option value={24}>24-bit</option><option value={32}>32-bit float</option></select>}</Field>
      <Field label="Sample rate">{(id) => <select id={id} value={rate} onChange={(e) => setRate(Number(e.target.value))}><option value={44100}>44.1 kHz</option><option value={48000}>48 kHz</option><option value={96000}>96 kHz</option></select>}</Field>
      {p.mode === 'pattern' && <Field label="Repeats">{(id) => <select id={id} value={loops} onChange={(e) => setLoops(Number(e.target.value))}>{[1, 2, 4, 8, 16].map((n) => <option key={n}>{n}</option>)}</select>}</Field>}
    </div>
    {/* One button for both, so keyboard focus stays where it is when the export starts and ends. */}
    <div className="row">
      <button type="button" className={busy === null ? 'primary' : ''} onClick={() => (busy === null ? void exportWav({ bits, rate, loops, what }) : host.cancelRender())}>{busy === null ? 'Export WAV' : 'Cancel export'}</button>
      {busy !== null && <><progress value={busy} aria-label="Export progress" /><span>{Math.round(busy * 100)}%</span></>}
    </div>
    {silent && busy === null && <div className="warning" role="alert">
      <p><b>{done ? 'One of the files' : 'This export'} would be silent, so it was not saved.</b></p>
      <ul>{silent.why.map((w) => <li key={w}>{w}</li>)}</ul>
      <button type="button" onClick={() => void exportWav(silent.options, true)}>Export silence anyway</button>
    </div>}
    <p role="status">{done}</p>
    <h3>Record a performance</h3>
    <p className="help">Records the song and what you play, including knob moves. The metronome and previews are left out.</p>
    <button type="button" className={taping ? 'primary' : ''} aria-pressed={taping} onClick={() => void tape(bits)}>{taping ? 'Stop and save' : 'Start recording'}</button>
    <h3>Other files</h3>
    <div className="row">
      <button type="button" onClick={midi}>MIDI file</button>
      <button type="button" onClick={() => download(JSON.stringify(p, null, 1), `${base}.synth01.json`, 'application/json')}>Project file</button>
      <button type="button" onClick={() => download(patchJson({ name: x.name, params: x.params, cables: x.cables, quick: quickFor(x), ...(x.macros ? { macros: x.macros } : {}) }), `${fileName(x.name)}.patch.json`, 'application/json')}>Sound file</button>
    </div>
    {p.parts.some((q) => q.sampleKey) && <p className="help">Imported audio files are not included in the project file. Load them again on another device.</p>}
  </Dialog>
}
function Settings() {
  const u = useUi(), cc = useStore((s) => s.ccMap), vel = useStore((s) => s.touchVelocity), volume = useStore((s) => s.project.volume)
  const midi = { off: 'Not connected.', asking: 'Waiting for permission.', on: u.midiInputs.length ? `Listening to ${u.midiInputs.join(', ')}.` : 'On, but no device is plugged in.', denied: 'The browser refused access. Allow MIDI for this page in the site settings, then try again.', unsupported: 'This browser has no Web MIDI. Chrome, Edge, Opera and Firefox do; Safari does not.' }[u.midi]
  return <Dialog title="Settings and MIDI">
    <h3>MIDI keyboard</h3>
    <p role="status">{midi}</p>
    {u.midi === 'on' ? <button type="button" onClick={disconnectMidi}>Disconnect MIDI</button> : u.midi !== 'unsupported' && <button type="button" onClick={() => void connectMidi()}>Connect MIDI</button>}
    {u.midi === 'on' && <div className="grid2">
      <Field label="Device">{(id) => <select id={id} value={u.midiDevice} onChange={(e) => chooseMidi({ midiDevice: e.target.value })}><option value="">All devices</option>{[...new Set([...u.midiInputs, u.midiDevice].filter(Boolean))].map((n) => <option key={n}>{n}</option>)}</select>}</Field>
      <Field label="Channel">{(id) => <select id={id} value={u.midiChannel} onChange={(e) => chooseMidi({ midiChannel: Number(e.target.value) })}><option value={0}>All channels</option>{Array.from({ length: 16 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select>}</Field>
    </div>}
    {u.midi === 'on' && <p className="help">{u.midiHeard ? `Last received: ${u.midiHeard}.` : 'Nothing received yet. Press a key on your keyboard.'}</p>}
    {u.midi === 'on' && <p className="help">Close this and press Assign under a knob or a macro in Perform or Shape, then move something on your keyboard: a knob, a slider, or the keys themselves if they feel pressure. Program changes choose the built-in sounds in their order. MIDI clock and MPE are not followed.</p>}
    {Object.keys(cc).length > 0 && <ul className="list" id="controllers">{Object.entries(cc).map(([k, id]) => <li key={k}><span>{ccName(Number(k))} moves {spotName(part(), id)}</span><button type="button" aria-label={`Remove ${ccName(Number(k))} from ${spotName(part(), id)}`} onClick={(e) => { setState({ ccMap: Object.fromEntries(Object.entries(cc).filter(([q]) => q !== k)) }); landOn(e, '#controllers button', 'dialog[open] header button') }}>Remove</button></li>)}</ul>}
    <h3>Playing</h3>
    <div className="toggle"><label htmlFor="typing">Letter and number keys play notes and choose parts</label><input id="typing" type="checkbox" role="switch" checked={u.typing} onChange={(e) => setUi({ typing: e.target.checked })} /></div>
    <Slide label="Volume" value={volume} min={0} max={1} step={0.01} text={`${Math.round(volume * 100)}%`} onChange={(v) => edit('volume', (p) => ({ ...p, volume: v }))} />
    <div className="toggle"><label htmlFor="dynamic">Keys on the screen are louder nearer their front edge</label><input id="dynamic" type="checkbox" role="switch" checked={u.dynamic} onChange={(e) => setUi({ dynamic: e.target.checked })} /></div>
    <Slide label="Key velocity" value={vel} min={0.1} max={1} step={0.05} text={`${Math.round(vel * 127)}`} onChange={(touchVelocity) => setState({ touchVelocity })} />
    <h3>Display</h3>
    <Skins />
    <div className="toggle"><label htmlFor="flat">Use the flat drawing instead of 3D</label><input id="flat" type="checkbox" role="switch" checked={u.flat} onChange={(e) => setUi({ flat: e.target.checked })} /></div>
    <p className="help">Motion follows your system setting for reduced motion.</p>
    <h3>Advanced</h3>
    <button type="button" onClick={() => openDialog('sound')}>Sound check</button>
  </Dialog>
}
/** Words of the trade, in the order a sound meets them. */
const WORDS: [string, string][] = [
  ['Oscillator', 'Makes the raw tone. Its wave decides how bright it is.'], ['Filter', 'Takes part of the tone away. Low filters let the bass through.'], ['Cutoff', 'Where the filter begins to take away.'],
  ['Resonance', 'Stresses the tone right at the cutoff, up to a whistle.'], ['Envelope', 'A shape in time that begins with each note.'], ['Attack, decay', 'How long the envelope takes to rise, and then to fall to its sustain level.'],
  ['Sustain, release', 'The level while a key is down, and how long it fades after you let go.'], ['LFO', 'A slow wave that moves other controls: vibrato, tremolo, sweeps.'], ['Modulation', 'One thing moving another by itself.'],
  ['CV', 'Control voltage: a signal that moves something instead of being heard.'], ['Gate', 'Says that a key is down.'], ['Polyphony', 'Several notes at once. Mono plays one, and legato slides without starting again.'],
  ['Unison', 'Several voices on one note, slightly out of tune, for a wide sound.'], ['Glide', 'Slides from one note to the next.'], ['Arpeggio', 'The notes of a chord one after another.'], ['Swing', 'Delays every second step for a rolling beat.'],
  ['Repeats', 'Strikes one step several times. Also called a ratchet.'], ['FM', 'Frequency modulation: one oscillator shakes the pitch of another so fast that it changes the tone.'], ['VCA', 'The amplifier. It decides how loud a note is.'],
  ['Macro', 'One knob that turns several controls at once.'], ['Snapshot', 'All settings of a sound, put aside to come back to.'], ['Scene', 'One section of a song: which pattern each part plays, and for how long.'],
]
function Help() {
  const keys = useMemo(() => [['A to ; (piano layout, W E T Y U O P are black keys)', 'Play notes'], ['Z and X', 'Octave down and up'], ['Space', 'Play or stop'], ['Shift Space', 'Pause, and go on from there'], ['Shift T', 'Tap the tempo'], ['Shift C', 'Metronome'], ['Shift M', 'Mute the speakers'], ['1 to 4', 'Choose part A to D'], ['Shift 1 to 4', 'Perform, Shape, Patch, Sequence'], ['Shift R', 'Record notes'], ['Shift .', 'Stop all sound'], ['Ctrl or Cmd Z', 'Undo. Add Shift, or press Ctrl Y, to redo'], ['Ctrl or Cmd S', 'Save now'], ['Arrows on a knob', 'Turn it. Add Shift for bigger steps'], ['Enter on a knob', 'Type a value, such as 2.4k, 350 ms or 1/8'], ['Delete on a knob', 'Back to its default'], ['Escape', 'Put down a cable you are holding']], [])
  const roll = [['Arrows', 'Move the cursor'], ['Enter', 'Add a note, or select the one there'], ['Shift with arrows', 'Move the selected notes'], ['Delete', 'Remove the selected notes'], ['Ctrl or Cmd A, Ctrl or Cmd D', 'Select all, duplicate'], ['Ctrl or Cmd C, X, V', 'Copy, cut, paste at the cursor. It also works from one part or pattern to another']]
  const steps = [['Arrows', 'Move between steps'], ['Space or Enter', 'Note, then accent, then empty']]
  const lane = [['Left and Right', 'Choose a step'], ['Up and Down', 'Change its value'], ['Home and End', 'Lowest and highest'], ['Delete', 'Follow the knob again']]
  const table = (rows: string[][]) => <table><thead className="sr"><tr><th>Key</th><th>Action</th></tr></thead><tbody>{rows.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>
  const coarse = useCoarse(), typed = <>
    <h3>Keyboard</h3>
    {table(keys)}
    <p>Letter, number and Shift shortcuts can be switched off in Settings.</p>
    <h3>Step grid</h3>
    {table(steps)}
    <p className="help">After a mouse click, Space plays and stops the song. It edits steps once you have moved with the keyboard.</p>
    <h3>Piano roll</h3>
    {table(roll)}
    <h3>Automation</h3>
    {table(lane)}
  </>
  return <Dialog title="How to play">
    <ol className="how"><li>Press Play to hear the demo song, or play the keys on the instrument.</li><li>Drag a knob up or down, or sideways. {coarse ? 'Tap it for a panel with large buttons, where you can also type a value or go back to the default. A second finger on the screen makes the turn finer.' : 'Hold Shift for fine moves, press twice to reset it, and press its value to type one.'}</li><li>In Patch, press an output and then an input to connect them.</li><li>{coarse ? 'Drag beside the 3D instrument to turn it, and pinch to zoom.' : 'Drag beside the 3D instrument to turn it. Scroll to zoom.'}</li><li>Beside the display, choose macros, a pad or snapshots instead of the four knobs.</li><li>Songs, phrases and lessons in the menu are made to learn from.</li></ol>
    <details><summary>What the words mean</summary><dl className="words">{WORDS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></details>
    {coarse ? <details><summary>With a computer keyboard</summary>{typed}</details> : typed}
    <p className="help">SYNTH-01 is an original instrument. It sends nothing anywhere: no accounts, no tracking, no uploads. The code is free software under the MIT licence; its sounds, songs, pictures and 3D model are under CC BY 4.0. Music you make with it is yours. <a href="./third-party-notices.txt" target="_blank" rel="noreferrer">Licences and third-party notices</a></p>
  </Dialog>
}
export function Dialogs() {
  const d = useUi((u) => u.dialog)
  return d === 'presets' ? <Presets /> : d === 'projects' ? <Projects /> : d === 'export' ? <Exports /> : d === 'settings' ? <Settings /> : d === 'help' ? <Help /> : d === 'sound' ? <SoundDialog /> : d === 'save' ? <SaveSound /> : d === 'macros' ? <MacroDialog /> : d === 'snaps' ? <SnapDialog /> : d === 'explore' ? <Explore /> : null
}
