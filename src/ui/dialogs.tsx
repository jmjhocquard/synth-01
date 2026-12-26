import { useMemo, useState } from 'react'
import { host } from '../audio/host.ts'
import type { WavFormat } from '../audio/wav.ts'
import { chooseMidi, connectMidi, disconnectMidi } from '../input/midi.ts'
import { toMidi } from '../music/midi.ts'
import { LAYOUTS, type LayoutId } from '../input/layout.ts'
import { LETTERS, slotOf } from '../dsp/score.ts'
import { patchJson, quickFor, written } from '../project/schema.ts'
import { ccName, download, fileName } from '../state/engine.ts'
import { called, edit, notify, part, setState, spotName, useStore } from '../state/store.ts'
import { Skins } from './Menu.tsx'
import { Dialog, Field, Slide } from './parts.tsx'
import { SaveSound } from './Browser.tsx'
import { type WavOptions, exportWav, tape } from './jobs.ts'
import { MacroDialog, SnapDialog } from './Live.tsx'
import { Library } from './Explore.tsx'
import { SoundDialog } from './Sound.tsx'
import { landOn, openDialog, setUi, useCoarse, useUi } from './ui.ts'

function Exports() {
  const p = useStore((s) => s.project), taping = useUi((u) => u.taping), busy = useUi((u) => u.exporting), done = useUi((u) => u.exported), silent = useUi((u) => u.silent)
  const [bits, setBits] = useState<WavFormat>(24), [rate, setRate] = useState(48000), [loops, setLoops] = useState(2), [what, setWhat] = useState<WavOptions['what']>('mix'), heard = (i: number) => !p.parts[i].mute && (p.parts[i].solo || !p.parts.some((q) => q.solo))
  // By seat, so that a choice stays with its instrument when the list changes under the open dialog.
  const [off, setOff] = useState(() => new Set(p.parts.flatMap((_, i) => (heard(i) ? [] : [slotOf(p, i)])))), which = p.parts.flatMap((_, i) => (off.has(slotOf(p, i)) ? [] : [i]))
  const base = fileName(p.name)
  const midi = () => { if (!p.parts.some((q) => q.patterns.some((x) => x.notes.length))) return notify('error', 'There are no notes to export yet.'); try { download(toMidi(p), `${base}.mid`, 'audio/midi') } catch (e) { notify('error', e instanceof Error ? e.message : 'The export failed.') } }
  const x = part()
  return <Dialog title="Export">
    <h3>Audio</h3>
    <div className="grid2">
      <Field label="What">{(id) => <select id={id} value={what} onChange={(e) => setWhat(e.target.value as WavOptions['what'])}><option value="mix">Whole mix</option><option value="some">Chosen instruments, in one file</option><option value="stems">One file for each instrument</option></select>}</Field>
      <Field label="Format">{(id) => <select id={id} value={bits} onChange={(e) => setBits(Number(e.target.value) as WavFormat)}><option value={16}>16-bit</option><option value={24}>24-bit</option><option value={32}>32-bit float</option></select>}</Field>
      <Field label="Sample rate">{(id) => <select id={id} value={rate} onChange={(e) => setRate(Number(e.target.value))}><option value={44100}>44.1 kHz</option><option value={48000}>48 kHz</option><option value={96000}>96 kHz</option></select>}</Field>
      {p.mode === 'pattern' && <Field label="Repeats">{(id) => <select id={id} value={loops} onChange={(e) => setLoops(Number(e.target.value))}>{[1, 2, 4, 8, 16].map((n) => <option key={n}>{n}</option>)}</select>}</Field>}
    </div>
    {what !== 'mix' && <fieldset className="stems"><legend>Instruments</legend>{p.parts.map((q, i) => { const slot = slotOf(p, i); return <label key={slot}><input type="checkbox" checked={!off.has(slot)} onChange={(e) => setOff((was) => { const now = new Set(was); if (e.target.checked) now.delete(slot); else now.add(slot); return now })} /><span>{LETTERS[i]} {called(q)}{q.mute ? ', muted' : ''}</span></label> })}
      <p className="help">{what === 'some' ? 'What you choose is heard also when it is muted.' : bits === 32 ? 'All files start together. In this format they are made without the limiter, so together they are exactly the mix before its limiter.' : 'All files start together. Each has a limiter of its own, which only a very loud instrument reaches; choose 32-bit float to leave it out.'}</p></fieldset>}
    {/* One button for both, so keyboard focus stays where it is when the export starts and ends. */}
    <div className="row">
      <button type="button" className={busy === null ? 'primary' : ''} onClick={() => (busy === null ? void exportWav({ bits, rate, loops, what, which }) : host.cancelRender())}>{busy === null ? 'Export WAV' : 'Cancel export'}</button>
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
      <button type="button" onClick={() => download(written(p), `${base}.synth01.json`, 'application/json')}>Project file</button>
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
    <div className="toggle"><label htmlFor="typing">Letter and number keys play notes and choose instruments</label><input id="typing" type="checkbox" role="switch" checked={u.typing} onChange={(e) => setUi({ typing: e.target.checked })} /></div>
    <Field label="Letters on the keys">{(id) => <select id={id} value={u.layout} onChange={(e) => setUi({ layout: e.target.value as LayoutId })}>{Object.entries(LAYOUTS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>}</Field>
    <Field label="Knobs turn with a hand moving">{(id) => <select id={id} value={u.turn} onChange={(e) => setUi({ turn: e.target.value === 'round' ? 'round' : 'straight' })}><option value="straight">Up and down, or sideways</option><option value="round">In a circle, around the knob</option></select>}</Field>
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
  ['Macro', 'One knob that turns several controls at once.'], ['Snapshot', 'All settings of a sound, put aside to come back to.'], ['Scene', 'One section of a song: which pattern each instrument plays, and for how long.'],
]
function Help() {
  const keys = useMemo(() => [['A to ; (piano layout, W E T Y U O P are black keys)', 'Play notes'], ['Z and X', 'Octave down and up'], ['C and V', 'Softer and louder keys'], ['Space', 'Play or stop'], ['Shift Space', 'Pause, and go on from there'], ['Shift T', 'Tap the tempo'], ['Shift C', 'Metronome'], ['Shift M', 'Mute the speakers'], ['1 to 8', 'Choose instrument A to H'], ['Shift 1 to 5', 'Perform, Shape, Patch, Sequence, and Studio on a wide screen'], ['Shift R', 'Record notes'], ['Shift .', 'Stop all sound'], ['Ctrl or Cmd Z', 'Undo. Add Shift, or press Ctrl Y, to redo'], ['Ctrl or Cmd S', 'Save now'], ['Arrows on a knob', 'Turn it. Add Shift for finer steps, or use Page Up and Page Down for bigger ones'], ['Enter on a knob', 'Type a value, such as 2.4k, 350 ms or 1/8'], ['Delete on a knob', 'Back to its default'], ['Escape', 'Put down a cable you are holding']], [])
  const roll = [['Arrows', 'Move the cursor'], ['Enter', 'Add a note, or select the one there'], ['Shift with arrows', 'Move the selected notes'], ['Delete', 'Remove the selected notes'], ['Ctrl or Cmd A, Ctrl or Cmd D', 'Select all, duplicate'], ['Ctrl or Cmd C, X, V', 'Copy, cut, paste at the cursor. It also works from one instrument or pattern to another']]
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
    <ol className="how"><li>Press Play to hear the demo song, or play the keys on the instrument.</li><li>Drag a knob up or down, or sideways. {coarse ? 'Tap it for a panel with large buttons, where you can also type a value or go back to the default. A second finger on the screen makes the turn finer.' : 'Hold Shift for fine moves, also with the arrow keys, press twice to reset it, and press its value to type one.'}</li><li>In Patch, press an output and then an input to connect them.</li><li>{coarse ? 'Drag beside the 3D instrument to turn it, and pinch to zoom. Back to the instrument, at the top of the picture, shows all of it again.' : 'Drag beside the 3D instrument to turn it. Scroll to zoom, or press a module twice. Escape shows all of it again.'}</li><li>Beside the display, choose macros, a pad or snapshots instead of the four knobs.</li><li>The library in the menu holds sounds, phrases, rhythms, movements and songs. Its lessons are made to learn from.</li></ol>
    <details><summary>What the words mean</summary><dl className="words">{WORDS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></details>
    {coarse ? <details><summary>With a computer keyboard</summary>{typed}</details> : typed}
    <p className="help">SYNTH-01 is an original instrument. It sends nothing anywhere: no accounts, no tracking, no uploads. The code is free software under the MIT licence; its sounds, songs, pictures and 3D model are under CC BY 4.0. Music you make with it is yours. <a href="./third-party-notices.txt" target="_blank" rel="noreferrer">Licences and third-party notices</a></p>
  </Dialog>
}
export function Dialogs() {
  const d = useUi((u) => u.dialog)
  return d === 'presets' || d === 'projects' || d === 'explore' ? <Library /> : d === 'export' ? <Exports /> : d === 'settings' ? <Settings /> : d === 'help' ? <Help /> : d === 'sound' ? <SoundDialog /> : d === 'save' ? <SaveSound /> : d === 'macros' ? <MacroDialog /> : d === 'snaps' ? <SnapDialog /> : null
}
