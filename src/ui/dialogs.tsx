import { MASTER_TOP, decibels } from '../spec/values.ts'
import type { ReactNode } from 'react'
import { LAYOUTS, type LayoutId } from '../input/layout.ts'
import { edit, setState, useStore } from '../state/store.ts'
import { Skins } from './Menu.tsx'
import { Part } from './Part.tsx'
import { PLACES } from './line.ts'
import { Act, Choice, Dialog, Slide, Switch, Words } from './parts.tsx'
import { SaveSound } from './Browser.tsx'
import { Exports } from './Exports.tsx'
import { SamplingDialog } from './editor/Editor.tsx'
import { MacroDialog, SnapDialog } from './Live.tsx'
import { useMidiWords } from './midi/Light.tsx'
import { MidiDialog } from './midi/Midi.tsx'
import { Library } from './Explore.tsx'
import { playDemo } from './notices.tsx'
import { SoundDialog } from './Sound.tsx'
import { ArrowRight, ArrowsLeftRight, Cube, Ear, Play, Plugs, PlugsConnected, SlidersHorizontal, Waveform } from './signs.tsx'
import { openDialog, setUi, useCoarse, useNarrow, useUi } from './ui.ts'

function Settings() {
  const u = useUi(), vel = useStore((s) => s.touchVelocity), volume = useStore((s) => s.project.volume), midi = useMidiWords()
  return <Dialog title="Settings" kind="settings">
    <Skins />
    <div className="set-cols">
    <Part name="Playing">
      <Switch id="typing" label="Letter and number keys play notes and choose instruments" on={u.typing} onChange={(typing) => setUi({ typing })} />
      <Choice label="Letters on the keys" value={u.layout} all={Object.entries(LAYOUTS) as [LayoutId, string][]} onChange={(layout) => setUi({ layout })} />
      <Words label="A knob turns with the hand moving" value={u.turn} all={[['straight', 'Sideways'], ['round', 'In a circle']]} onChange={(turn) => setUi({ turn })} />
      <Switch id="dynamic" label="Keys on the screen are louder nearer their front edge" on={u.dynamic} onChange={(dynamic) => setUi({ dynamic })} />
      <Slide label="Key velocity" value={vel} min={0.1} max={1} step={0.05} text={`${Math.round(vel * 127)}`} onChange={(touchVelocity) => setState({ touchVelocity })} />
    </Part>
    <div><Part name="Sound">
      <Slide label="Volume" value={volume} min={0} max={1} step={0.01} text={decibels(volume, MASTER_TOP)} onChange={(v) => edit('volume', (p) => ({ ...p, volume: v }))} />
      <div className="state-line"><p>When nothing is heard, or something crackles</p><Act icon={<Ear size={18} />} onClick={() => openDialog('sound')}>Sound check</Act></div>
    </Part>
    <Part name="MIDI"><div className="state-line"><p><i className={midi.status === 'on' ? 'lamp lit' : 'lamp'} aria-hidden="true" />MIDI is {midi.on}{midi.clock && `, ${midi.clock}`}.</p><Act icon={<PlugsConnected size={18} />} onClick={() => openDialog('midi')}>MIDI settings</Act></div></Part>
    <Part name="Picture">
      <Switch id="flat" label="Use the flat drawing instead of 3D" on={u.flat} onChange={(flat) => setUi({ flat })} />
      <p className="help">Motion follows your system setting for reduced motion.</p>
    </Part></div></div>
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
/** Keys of the computer as they are written in the lists below: `|` stands between keys that are pressed together, a space between single ones, and anything in round brackets is a word. */
const Typed = ({ keys }: { keys: string }) => <>{keys.split(' ').map((k, i) => (k.startsWith('(') ? <span key={i}>{k.slice(1, -1).replaceAll('_', ' ')} </span> : <span key={i}>{k.split('|').map((x) => <kbd key={x}>{x}</kbd>)}</span>))}</>
const KEYS: [string, string][] = [['A (to) ;', 'Play notes. W E T Y U O P are the keys of the back row'], ['Z X', 'Octave down and up'], ['C V', 'Softer and louder keys'], ['1 (to) 8', 'Choose instrument A to H'], ['Space', 'Play or stop'], ['Shift|Space', 'Pause, and go on from there'], ['Shift|R', 'Record notes'], ['Shift|T', 'Tap the tempo'], ['Shift|C', 'Metronome'], ['Shift|M', 'Mute the speakers'], ['Shift|.', 'Stop all sound'], ['Ctrl|Z', 'Undo. Add Shift, or press Ctrl Y, to redo'], ['Ctrl|S', 'Save now']]
const ON_KNOB: [string, string][] = [['← →', 'Turn it. Add Shift for finer steps'], ['PgUp PgDn', 'Turn it in bigger steps'], ['Enter', 'Type a value, such as 2.4k, 350 ms or 1/8'], ['Delete', 'Back to its default'], ['Esc', 'Put down a cable you are holding, or close what is open']]
const ROLL: [string, string][] = [['← → ↑ ↓', 'Move the cursor'], ['Enter', 'Add a note, or select the one there'], ['Shift|←→', 'Move the selected notes'], ['Delete', 'Remove the selected notes'], ['Ctrl|A Ctrl|D', 'Select all, duplicate'], ['Ctrl|C Ctrl|X Ctrl|V', 'Copy, cut, paste at the cursor. It also works from one instrument or pattern to another']]
const STEPS: [string, string][] = [['← → ↑ ↓', 'Move between steps'], ['Space Enter', 'Note, then accent, then empty']]
const LANE: [string, string][] = [['← →', 'Choose a step'], ['↑ ↓', 'Change its value'], ['Home End', 'Lowest and highest'], ['Delete', 'Follow the knob again']]
const Table = ({ name, rows, children }: { name: string; rows: [string, string][]; children?: ReactNode }) => <Part name={name}><table className="shortcuts"><thead className="sr"><tr><th>Key</th><th>Action</th></tr></thead><tbody>{rows.map(([k, v]) => <tr key={v}><td><Typed keys={k} /></td><td>{v}</td></tr>)}</tbody></table>{children}</Part>
function Help() {
  const coarse = useCoarse(), narrow = useNarrow(), name = useStore((x) => x.project.name), empty = useStore((x) => x.project.parts.every((p) => p.patterns.every((q) => !q.notes.length)))
  const typed = <div className="typed">
    <Part name="Places"><p className="help">Hold <kbd>Shift</kbd> and press the number of the place.</p><ol className="help-line" aria-label="Shift with a number">{PLACES.map((p, i) => <li key={p.id}><kbd>{i + 1}</kbd><i aria-hidden="true" /><span>{p.name}</span></li>)}<li><kbd>9</kbd><i className="by-cv" aria-hidden="true" /><span>Cables</span></li><li><kbd>0</kbd><i aria-hidden="true" /><span>Studio</span></li></ol></Part>
    <Table name="Everywhere" rows={KEYS}><p className="help">On a Mac, Cmd does what Ctrl does here. Letter, number and Shift keys can be switched off in Settings.</p></Table>
    <Table name="On a knob" rows={ON_KNOB} />
    <Table name="Rows" rows={STEPS}><p className="help">After a mouse click, Space plays and stops the song. It edits steps once you have moved with the keyboard.</p></Table>
    <Table name="Piano roll" rows={ROLL} />
    <Table name="Automation" rows={LANE} />
  </div>
  const first = <>
    <ol className="how">
      <li><Play size={26} /><h3>Play</h3><p>{empty ? <>Play the keys on the instrument. This project has no notes yet: <button type="button" className="word-key" onClick={() => { openDialog(null); void playDemo() }}>Hear a demo song</button> or write some in Notes.</> : <>Press Play to hear “{name}”, or play the keys on the instrument.</>}</p></li>
      <li><ArrowsLeftRight size={26} /><h3>Turn</h3><p>{coarse ? 'Drag a knob sideways; an envelope or a level goes up and down. Tap it for a panel with large buttons, where you can also type a value or go back to the default. A second finger on the screen makes the turn finer.' : 'Drag a knob sideways, or up and down. Hold Shift for fine moves, press twice to reset it, and press its value to type one.'}</p></li>
      <li><ArrowRight size={26} /><h3>Follow the line</h3><p>{narrow ? 'The row of keys at the bottom leads through the sound: what you play, its notes, source, tone, motion and effects, then the mix and the song.' : 'The keys above the keyboard lead through the sound: what you play, its notes, source, tone, motion and effects, then the mix and the song. Yellow marks where you are and which instrument plays under your hands.'}</p></li>
      <li><Plugs size={26} /><h3>Connect</h3><p>In Cables, press an output and then an input to connect them.</p></li>
      <li><SlidersHorizontal size={26} /><h3>Put it under your hands</h3><p>In Play, choose macros, a pad, snapshots or patterns instead of the four knobs.</p></li>
      <li><Cube size={26} /><h3>Look</h3><p>{coarse ? 'Drag beside the 3D instrument to turn it, and pinch to zoom. Back to the instrument, at the top of the picture, shows all of it again.' : 'In Play, drag beside the 3D instrument to turn it, or open View. Scroll to zoom, or press a module twice. Escape shows the panel again.'}</p></li>
      <li><Waveform size={26} /><h3>Find</h3><p>The library holds sounds, samples, phrases, rhythms, movements and songs, and lessons to learn from. It is in the menu. The name of a sound opens the list of sounds.</p></li>
    </ol>
    <div className="guide-more"><details><summary>What the words mean</summary><dl className="words">{WORDS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></details>
      {coarse && <details><summary>With a computer keyboard</summary>{typed}</details>}
      <p className="help">SYNTH-01 is an original instrument. It sends nothing anywhere: no accounts, no tracking, no uploads. The code is free software under the MIT licence; its sounds, songs, pictures and 3D model are under CC BY 4.0. Music you make with it is yours. <a href="./third-party-notices.txt" target="_blank" rel="noreferrer">Licences and third-party notices</a></p></div>
  </>
  return coarse ? <Dialog title="How to play" kind="guide">{first}</Dialog> : <Dialog title="How to play" kind="guide" lead={first}>{typed}</Dialog>
}
export function Dialogs() {
  const d = useUi((u) => u.dialog)
  return d === 'presets' || d === 'projects' || d === 'explore' ? <Library /> : d === 'export' ? <Exports /> : d === 'settings' ? <Settings /> : d === 'midi' ? <MidiDialog /> : d === 'help' ? <Help /> : d === 'sound' ? <SoundDialog /> : d === 'save' ? <SaveSound /> : d === 'macros' ? <MacroDialog /> : d === 'snaps' ? <SnapDialog /> : d === 'sampling' ? <SamplingDialog /> : null
}
