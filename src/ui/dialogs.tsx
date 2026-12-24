import { Trash } from '@phosphor-icons/react/dist/csr/Trash'
import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { host } from '../audio/host.ts'
import type { WavFormat } from '../audio/wav.ts'
import { DEMOS } from '../content/demos.ts'
import { CATEGORIES, PRESETS } from '../content/presets.ts'
import { connectMidi, disconnectMidi } from '../input/midi.ts'
import { toMidi } from '../music/midi.ts'
import { cleanCables } from '../patch/rules.ts'
import { cleanParams, newProject, patchJson } from '../project/schema.ts'
import { mustParam } from '../spec/instrument.ts'
import { type PatchRow, type ProjectRow, db, deleteProject, openStored } from '../state/db.ts'
import { download, fileName, importSample, noteOff, noteOn, openFile, power, saveNow } from '../state/engine.ts'
import { edit, endGesture, loadPatch, notify, openProject, part, say, setState, state, useStore } from '../state/store.ts'
import { Dialog, Field, Slide } from './parts.tsx'
import { exportWav, tape } from './jobs.ts'
import { openDialog, refocus, setUi, useUi } from './ui.ts'

const refuse = () => notify('error', 'This browser is blocking storage, so saved items are not available.')
let audition = 0
/** Plays the notes a patch was written for, over whatever is loaded now. */
async function hear(notes: readonly number[], together: boolean) {
  if (!(await power())) return
  const run = ++audition
  for (const [i, n] of notes.entries()) setTimeout(() => {
    if (run !== audition) return
    noteOn(`try:${run}:${i}`, n, 0.8)
    setTimeout(() => noteOff(`try:${run}:${i}`), together ? 1500 : 420)
  }, together ? 0 : i * 460)
}
function Presets() {
  const [q, setQ] = useState(''), [cat, setCat] = useState('All'), [mine, setMine] = useState<PatchRow[]>([]), [name, setName] = useState('')
  const current = useStore((s) => s.project.parts[s.focus].name), focus = useStore((s) => s.focus)
  // Drawn at once, so that focus moves within the new list and not onto a button about to go.
  const refresh = () => db.patches.orderBy('updated').reverse().toArray().then((all) => flushSync(() => setMine(all)), refuse)
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once on open
  useEffect(() => { void refresh(); return () => { audition++ } }, [])
  const find = q.trim().toLowerCase()
  const list = PRESETS.filter((p) => (cat === 'All' || p.category === cat) && (!find || `${p.name} ${p.about} ${p.category}`.toLowerCase().includes(find)))
  const shown = cat === 'All' || cat === 'Yours' ? mine.filter((m) => !find || m.name.toLowerCase().includes(find)) : [], cards = useRef<HTMLUListElement>(null)
  const remove = async (m: PatchRow, i: number) => {
    if (!confirm(`Delete the sound "${m.name}" from this device? This cannot be undone.`)) return
    try { await db.patches.delete(m.id) } catch { return refuse() }
    await refresh()
    say(`${m.name} deleted`)
    refocus(cards.current, '.icon', i)
  }
  const save = async () => {
    const p = part(), title = (name.trim() || p.name).slice(0, 40)
    try {
      await db.patches.put({ id: crypto.randomUUID(), name: title, updated: Date.now(), data: { name: title, params: p.params, cables: p.cables } })
      setName('')
      notify('info', `${title} saved on this device.`)
      await refresh()
    } catch { refuse() }
  }
  return <Dialog title={`Sounds for part ${'ABCD'[focus]}`} wide>
    <div className="bar"><Field label="Search">{(id) => <input id={id} type="search" value={q} onChange={(e) => setQ(e.target.value)} />}</Field>
      <div className="seg wrap" role="group" aria-label="Category">{['All', ...CATEGORIES, 'Yours'].map((c) => <button key={c} type="button" aria-pressed={c === cat} onClick={() => setCat(c)}>{c}</button>)}</div></div>
    <ul className="cards" ref={cards} tabIndex={-1} aria-label="Sounds">
      {shown.map((m, i) => <li key={m.id}>
        <button type="button" className="card" onClick={() => { loadPatch({ name: m.name, params: cleanParams(m.data.params ?? {}), cables: cleanCables(m.data.cables ?? []) }); void hear([48, 60, 64, 67], true) }}><b>{m.name}</b><span>Your sound</span></button>
        <button type="button" className="icon" aria-label={`Delete ${m.name}`} onClick={() => void remove(m, i)}><Trash size={18} /></button></li>)}
      {cat !== 'Yours' && list.map((p) => <li key={p.id}><button type="button" className={p.name === current ? 'card on' : 'card'} aria-pressed={p.name === current}
        onClick={() => { loadPatch(p); void hear(p.try, p.category === 'Pad' || p.category === 'Texture' || p.category === 'Keys' || p.params['arp.on'] > 0) }}><b>{p.name}</b><small>{p.category}</small><span>{p.about}</span></button></li>)}
    </ul>
    <p className="sr" role="status">{find && `${shown.length + (cat === 'Yours' ? 0 : list.length)} found`}</p>
    {find && !shown.length && (cat === 'Yours' || !list.length) ? <p>No sounds match “{q.trim()}”. Try fewer letters, or choose All.</p> : cat === 'Yours' && !mine.length && <p>No saved sounds yet. Shape one on the panel, then save it here.</p>}
    <form className="bar" onSubmit={(e) => { e.preventDefault(); void save() }}>
      <Field label="Save the current sound as">{(id) => <input id={id} value={name} maxLength={40} placeholder={current} onChange={(e) => setName(e.target.value)} />}</Field>
      <button type="submit">Save sound</button>
      <Import label="Open a sound file" accept=".json,application/json" onFile={(f) => void openFile(f)} />
      <Import label="Load an audio file" accept="audio/*" onFile={(f) => void importSample(f)} />
    </form>
  </Dialog>
}
function Import({ label, accept, onFile }: { label: string; accept: string; onFile: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  return <><button type="button" onClick={() => ref.current?.click()}>{label}</button>
    <input ref={ref} type="file" hidden accept={accept} aria-label={label} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} /></>
}
function Projects() {
  const [rows, setRows] = useState<ProjectRow[]>([]), id = useStore((s) => s.projectId), name = useStore((s) => s.project.name), notes = useStore((s) => s.project.notes)
  const refresh = () => db.projects.orderBy('updated').reverse().toArray().then((all) => flushSync(() => setRows(all)), refuse)
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once on open
  useEffect(() => { void (state().saved === 'clean' ? refresh() : saveNow().then(refresh)) }, [])
  const away = async (go: () => void | Promise<void>) => {
    if (state().saved !== 'clean' && !(await saveNow()) && !confirm('This project could not be saved, so leaving it loses its latest changes. To keep them, press Cancel and use Export, Project file. Leave anyway?')) return
    await go()
    openDialog(null)
  }
  const list = useRef<HTMLUListElement>(null)
  const remove = async (r: ProjectRow, i: number) => {
    if (!confirm(`Delete "${r.name}" from this device? This cannot be undone.`)) return
    try { await deleteProject(r.id, state().project) } catch { return refuse() }
    await refresh()
    say(`${r.name} deleted`)
    refocus(list.current, '.icon', i)
  }
  return <Dialog title="Projects" wide>
    <div className="two">
      <div>
        <Field label="Name">{(x) => <input id={x} value={name} maxLength={80} onChange={(e) => edit('name', (p) => ({ ...p, name: e.target.value }))} onBlur={endGesture} />}</Field>
        <Field label="Notes">{(x) => <textarea id={x} rows={3} value={notes} maxLength={2000} onChange={(e) => edit('notes', (p) => ({ ...p, notes: e.target.value }))} onBlur={endGesture} />}</Field>
        <div className="row"><button type="button" onClick={() => void away(() => openProject(newProject(), null))}>New project</button>
          <Import label="Open a project file" accept=".json,application/json" onFile={(f) => void away(() => openFile(f))} /></div>
        <h3>Demo songs</h3>
        <ul className="list">{DEMOS.map((d) => { const [title, ...rest] = d.about.split('. '); return <li key={d.id}><button type="button" className="card" onClick={() => void away(() => openProject(d.build(), null))}><b>{title}</b><span>{rest.join('. ')}</span></button></li> })}</ul>
      </div>
      <div><h3>On this device</h3>
        {rows.length ? <ul className="list" ref={list} tabIndex={-1} aria-label="Projects on this device">{rows.map((r, i) => <li key={r.id}>
          <button type="button" className={r.id === id ? 'card on' : 'card'} aria-pressed={r.id === id} onClick={() => void away(async () => {
            try { const p = await openStored(r.id); if (p) openProject(p, r.id) } catch (e) { notify('error', e instanceof Error ? e.message : 'That project could not be opened.') }
          })}><b>{r.name || 'Untitled'}</b><span>{new Date(r.updated).toLocaleString()}</span></button>
          {r.id !== id && <button type="button" className="icon" aria-label={`Delete ${r.name}`} onClick={() => void remove(r, i)}><Trash size={18} /></button>}
        </li>)}</ul> : <p>Projects save themselves here as you work.</p>}
        <p className="help">Everything stays in this browser. Clearing site data removes it, so export anything you want to keep.</p>
      </div>
    </div>
  </Dialog>
}
function Exports() {
  const p = useStore((s) => s.project), taping = useUi((u) => u.taping), busy = useUi((u) => u.exporting), done = useUi((u) => u.exported)
  const [bits, setBits] = useState<WavFormat>(24), [rate, setRate] = useState(48000), [loops, setLoops] = useState(2), [what, setWhat] = useState('mix')
  const base = fileName(p.name)
  const midi = () => { try { download(toMidi(p), `${base}.mid`, 'audio/midi') } catch (e) { notify('error', e instanceof Error ? e.message : 'The export failed.') } }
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
    <p role="status">{done}</p>
    <h3>Record a performance</h3>
    <p className="help">Records exactly what you hear, including knob moves.</p>
    <button type="button" className={taping ? 'primary' : ''} aria-pressed={taping} onClick={() => void tape(bits)}>{taping ? 'Stop and save' : 'Start recording'}</button>
    <h3>Other files</h3>
    <div className="row">
      <button type="button" onClick={midi}>MIDI file</button>
      <button type="button" onClick={() => download(JSON.stringify(p, null, 1), `${base}.synth01.json`, 'application/json')}>Project file</button>
      <button type="button" onClick={() => download(patchJson({ name: x.name, params: x.params, cables: x.cables }), `${fileName(x.name)}.patch.json`, 'application/json')}>Sound file</button>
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
    {u.midi === 'on' && <p className="help">Close this and press Assign beside a control to move it from your hardware.</p>}
    {Object.keys(cc).length > 0 && <ul className="list">{Object.entries(cc).map(([k, id]) => <li key={k}><span>CC {k} moves {mustParam(id).name}</span><button type="button" onClick={() => setState({ ccMap: Object.fromEntries(Object.entries(cc).filter(([q]) => q !== k)) })}>Remove</button></li>)}</ul>}
    <h3>Playing</h3>
    <div className="ctl ctl-switch"><label htmlFor="typing">Letter and number keys play notes and choose parts</label><input id="typing" type="checkbox" role="switch" checked={u.typing} onChange={(e) => setUi({ typing: e.target.checked })} /></div>
    <Slide label="Volume" value={volume} min={0} max={1} step={0.01} text={`${Math.round(volume * 100)}%`} onChange={(v) => edit('volume', (p) => ({ ...p, volume: v }))} />
    <Slide label="Key velocity" value={vel} min={0.1} max={1} step={0.05} text={`${Math.round(vel * 127)}`} onChange={(touchVelocity) => setState({ touchVelocity })} />
    <h3>Display</h3>
    <div className="ctl ctl-switch"><label htmlFor="flat">Use the flat drawing instead of 3D</label><input id="flat" type="checkbox" role="switch" checked={u.flat} onChange={(e) => setUi({ flat: e.target.checked })} /></div>
    <p className="help">Motion follows your system setting for reduced motion.</p>
  </Dialog>
}
function Help() {
  const keys = useMemo(() => [['A to ; (piano layout, W E T Y U O P are black keys)', 'Play notes'], ['Z and X', 'Octave down and up'], ['Space', 'Play or stop'], ['1 to 4', 'Choose part A to D'], ['Shift 1 to 4', 'Instrument, Patch Lab, Studio, Inside'], ['Shift R', 'Record notes'], ['Shift .', 'Stop all sound'], ['Ctrl or Cmd Z', 'Undo. Add Shift, or press Ctrl Y, to redo'], ['Ctrl or Cmd S', 'Save now'], ['Delete on a slider', 'Back to its default'], ['Shift with arrows on a slider', 'Bigger steps'], ['Escape', 'Put down a cable you are holding']], [])
  const roll = [['Arrows', 'Move the cursor'], ['Enter', 'Add a note, or select the one there'], ['Shift with arrows', 'Move the selected notes'], ['Delete', 'Remove the selected notes'], ['Ctrl or Cmd A, Ctrl or Cmd D', 'Select all, duplicate']]
  const steps = [['Arrows', 'Move between steps'], ['Space or Enter', 'Note, then accent, then empty']]
  const lane = [['Left and Right', 'Choose a step'], ['Up and Down', 'Change its value'], ['Home and End', 'Lowest and highest'], ['Delete', 'Follow the knob again']]
  const table = (rows: string[][]) => <table><thead className="sr"><tr><th>Key</th><th>Action</th></tr></thead><tbody>{rows.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>
  return <Dialog title="How to play">
    <ol className="how"><li>Press Play to hear the demo song, or play the keys on the instrument.</li><li>Drag a knob up or down. Hold Shift for fine moves. Double-press to reset it.</li><li>Drag from an output jack to an input to patch a cable. Pull a plug to move it.</li><li>Drag beside the instrument to turn it. Scroll or pinch to zoom.</li></ol>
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
    <p className="help">SYNTH-01 is an original instrument. It sends nothing anywhere: no accounts, no tracking, no uploads. It is free software under the MIT licence. <a href="./third-party-notices.txt" target="_blank" rel="noreferrer">Third-party notices</a></p>
  </Dialog>
}
export function Dialogs() {
  const d = useUi((u) => u.dialog)
  return d === 'presets' ? <Presets /> : d === 'projects' ? <Projects /> : d === 'export' ? <Exports /> : d === 'settings' ? <Settings /> : d === 'help' ? <Help /> : null
}
