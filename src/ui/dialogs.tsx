import { useMemo } from 'react'
import { LAYOUTS, type LayoutId } from '../input/layout.ts'
import { edit, setState, useStore } from '../state/store.ts'
import { Skins } from './Menu.tsx'
import { Part } from './Part.tsx'
import { Dialog, Field, Slide } from './parts.tsx'
import { SaveSound } from './Browser.tsx'
import { Exports } from './Exports.tsx'
import { SamplingDialog } from './editor/Editor.tsx'
import { MacroDialog, SnapDialog } from './Live.tsx'
import { useMidiWords } from './midi/Light.tsx'
import { MidiDialog } from './midi/Midi.tsx'
import { Library } from './Explore.tsx'
import { playDemo } from './notices.tsx'
import { SoundDialog } from './Sound.tsx'
import { openDialog, setUi, useCoarse, useNarrow, useUi } from './ui.ts'

function Settings() {
  const u = useUi(), vel = useStore((s) => s.touchVelocity), volume = useStore((s) => s.project.volume), midi = useMidiWords()
  return <Dialog title="Settings" kind="settings">
    <Part name="Playing">
      <div className="toggle"><label htmlFor="typing">Letter and number keys play notes and choose instruments</label><input id="typing" type="checkbox" role="switch" checked={u.typing} onChange={(e) => setUi({ typing: e.target.checked })} /></div>
      <div className="grid2">
        <Field label="Letters on the keys">{(id) => <select id={id} value={u.layout} onChange={(e) => setUi({ layout: e.target.value as LayoutId })}>{Object.entries(LAYOUTS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>}</Field>
        <Field label="Knobs turn with a hand moving">{(id) => <select id={id} value={u.turn} onChange={(e) => setUi({ turn: e.target.value === 'round' ? 'round' : 'straight' })}><option value="straight">Sideways, or up and down</option><option value="round">In a circle, around the knob</option></select>}</Field>
      </div>
      <div className="toggle"><label htmlFor="dynamic">Keys on the screen are louder nearer their front edge</label><input id="dynamic" type="checkbox" role="switch" checked={u.dynamic} onChange={(e) => setUi({ dynamic: e.target.checked })} /></div>
      <Slide label="Key velocity" value={vel} min={0.1} max={1} step={0.05} text={`${Math.round(vel * 127)}`} onChange={(touchVelocity) => setState({ touchVelocity })} />
    </Part>
    <Part name="Sound">
      <Slide label="Volume" value={volume} min={0} max={1} step={0.01} text={`${Math.round(volume * 100)}%`} onChange={(v) => edit('volume', (p) => ({ ...p, volume: v }))} />
      <div className="line"><p>When nothing is heard, or something crackles</p><button type="button" onClick={() => openDialog('sound')}>Sound check</button></div>
    </Part>
    <Part name="MIDI"><div className="line"><p><i className={midi.status === 'on' ? 'lamp lit' : 'lamp'} aria-hidden="true" />MIDI is {midi.on}{midi.clock && `, ${midi.clock}`}.</p><button type="button" onClick={() => openDialog('midi')}>MIDI settings</button></div></Part>
    <Part name="Display">
      <Skins />
      <div className="toggle"><label htmlFor="flat">Use the flat drawing instead of 3D</label><input id="flat" type="checkbox" role="switch" checked={u.flat} onChange={(e) => setUi({ flat: e.target.checked })} /></div>
      <p className="help">Motion follows your system setting for reduced motion.</p>
    </Part>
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
  const table = (rows: string[][]) => <table className="shortcuts"><thead className="sr"><tr><th>Key</th><th>Action</th></tr></thead><tbody>{rows.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>
  const coarse = useCoarse(), narrow = useNarrow(), name = useStore((x) => x.project.name), empty = useStore((x) => x.project.parts.every((p) => p.patterns.every((q) => !q.notes.length))), typed = <>
    <h3>Keyboard</h3>
    {table(keys)}
    <p className="help">Letter, number and Shift shortcuts can be switched off in Settings.</p>
    <h3>Step grid</h3>
    {table(steps)}
    <p className="help">After a mouse click, Space plays and stops the song. It edits steps once you have moved with the keyboard.</p>
    <h3>Piano roll</h3>
    {table(roll)}
    <h3>Automation</h3>
    {table(lane)}
  </>
  return <Dialog title="How to play" kind={coarse ? 'guide' : 'guide two-up'}>
    <div className="guide-steps"><ol className="how"><li>{empty ? <>Play the keys on the instrument. This project has no notes yet: <button type="button" className="small" onClick={() => { openDialog(null); void playDemo() }}>Hear a demo song</button> or press the squares in Sequence.</> : <>Press Play to hear “{name}”, or play the keys on the instrument.</>}</li><li>{coarse ? 'Drag a knob sideways; an envelope or a level goes up and down. Tap it for a panel with large buttons, where you can also type a value or go back to the default. A second finger on the screen makes the turn finer.' : 'Drag a knob sideways, or up and down. Hold Shift for fine moves, also with the arrow keys, press twice to reset it, and press its value to type one.'}</li><li>In Patch, press an output and then an input to connect them.</li><li>{coarse ? 'Drag beside the 3D instrument to turn it, and pinch to zoom. Back to the instrument, at the top of the picture, shows all of it again.' : 'Drag beside the 3D instrument to turn it. Scroll to zoom, or press a module twice. Escape shows all of it again.'}</li><li>{narrow ? 'Under' : 'Beside'} the display, choose macros, a pad or snapshots instead of the four knobs.</li><li>The library holds sounds, samples, phrases, rhythms, movements and songs, and lessons to learn from. {narrow ? 'It opens from the menu, or by pressing the name of the sound in Perform.' : 'It is beside the instrument in Perform and Studio, and in the menu everywhere.'}</li></ol>
    <details><summary>What the words mean</summary><dl className="words">{WORDS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></details>
    {coarse && <details><summary>With a computer keyboard</summary>{typed}</details>}
    <p className="help">SYNTH-01 is an original instrument. It sends nothing anywhere: no accounts, no tracking, no uploads. The code is free software under the MIT licence; its sounds, songs, pictures and 3D model are under CC BY 4.0. Music you make with it is yours. <a href="./third-party-notices.txt" target="_blank" rel="noreferrer">Licences and third-party notices</a></p></div>
    {!coarse && <div className="guide-keys">{typed}</div>}
  </Dialog>
}
export function Dialogs() {
  const d = useUi((u) => u.dialog)
  return d === 'presets' || d === 'projects' || d === 'explore' ? <Library /> : d === 'export' ? <Exports /> : d === 'settings' ? <Settings /> : d === 'midi' ? <MidiDialog /> : d === 'help' ? <Help /> : d === 'sound' ? <SoundDialog /> : d === 'save' ? <SaveSound /> : d === 'macros' ? <MacroDialog /> : d === 'snaps' ? <SnapDialog /> : d === 'sampling' ? <SamplingDialog /> : null
}
