import { useEffect, useState } from 'react'
import { shiftOctave } from '../input/keyboard.ts'
import { CHORDS, type ChordId } from '../music/theory.ts'
import { bend, onWheels, wheel, wheels } from '../state/engine.ts'
import { setFocus, setState, useStore } from '../state/store.ts'
import { Dialogs } from './dialogs.tsx'
import { Dock, Header } from './Header.tsx'
import { Inside } from './Inside.tsx'
import { Inspector, PatchLab } from './Inspector.tsx'
import { Keys } from './Keys.tsx'
import { Notices } from './notices.tsx'
import { Field, Slide } from './parts.tsx'
import { StageView } from './StageView.tsx'
import { Studio } from './Studio.tsx'
import { openDialog, useUi } from './ui.ts'

/** The same two wheels as on the instrument, for keyboards, screen readers and the flat drawing. */
function Wheels() {
  const [w, set] = useState({ bend: 0, mod: 0 }), focus = useStore((s) => s.focus)
  useEffect(() => { const read = () => set({ bend: wheels.bend, mod: wheels.mod[focus] }); read(); return onWheels(read) }, [focus])
  const home = () => { if (wheels.bend) bend(0) }
  // biome-ignore lint/a11y/noStaticElementInteractions: only listens for the end of a drag on the sliders inside
  return <div className="wheels" onPointerUp={home} onPointerCancel={home} onKeyUp={home} onBlur={home}>
    <Slide label="Bend" value={w.bend} min={-1} max={1} step={0.05} text={w.bend ? `${w.bend > 0 ? '+' : '−'}${Math.round(Math.abs(w.bend) * 100)}%` : 'Centre'} onChange={bend} />
    <Slide label="Mod wheel" value={w.mod} min={0} max={1} step={0.01} text={`${Math.round(w.mod * 100)}%`} def={0} onChange={wheel} />
  </div>
}
function PlayBar() {
  const parts = useStore((s) => s.project.parts), focus = useStore((s) => s.focus), octave = useStore((s) => s.octave), chord = useStore((s) => s.chord), lock = useStore((s) => s.lock)
  return <div className="playbar">
    <div className="seg parts" role="group" aria-label="Part">{parts.map((p, i) => <button key={i} type="button" aria-pressed={i === focus} aria-label={`Part ${'ABCD'[i]}, ${p.name}`} onClick={() => setFocus(i)}>{'ABCD'[i]}</button>)}</div>
    <button type="button" className="sound" onClick={() => openDialog('presets')}><span className="sr">Choose a sound. Now: </span>{parts[focus].name}</button>
    <Field label="Chord">{(id) => <select id={id} value={chord} onChange={(e) => setState({ chord: e.target.value as ChordId })}>{Object.entries(CHORDS).map(([k, c]) => <option key={k} value={k}>{c.name}</option>)}</select>}</Field>
    <button type="button" aria-pressed={lock} title="Moves every note to the nearest one in the project key" onClick={() => setState({ lock: !lock })}>Stay in key</button>
    <div className="oct" role="group" aria-label="Octave" title="Moves the letter keys and the keys on the screen"><button type="button" aria-label="Octave down" disabled={octave <= -3} onClick={() => shiftOctave(-1)}>−</button><span>Octave {octave > 0 ? `+${octave}` : octave}</span><button type="button" aria-label="Octave up" disabled={octave >= 3} onClick={() => shiftOctave(1)}>+</button></div>
    <Wheels />
  </div>
}
export function App() {
  const mode = useStore((s) => s.mode), octave = useStore((s) => s.octave), ready = useStore((s) => s.loads > 0), dialog = useUi((u) => u.dialog)
  return <>
    <a className="skip" href="#main">Skip to the instrument</a>
    <Header />
    <main id="main" className={`main m-${mode}`} tabIndex={-1}>
      {!ready ? <p className="wait" role="status">Opening your last project</p> : <>
        <div className="scene" hidden={mode === 'studio'}><StageView />{mode !== 'studio' && <div className="thumbs"><Keys from={48 + octave * 12} count={13} /></div>}</div>
        <PlayBar />
        {mode === 'studio' ? <Studio /> : mode === 'patch' ? <PatchLab /> : mode === 'inside' ? <Inside /> : <Inspector />}
      </>}
    </main>
    <Dock />
    {!dialog && <Notices />}
    <Dialogs />
  </>
}
