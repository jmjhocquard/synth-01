import type * as React from 'react'
import { ArrowClockwise } from '@phosphor-icons/react/dist/csr/ArrowClockwise'
import { ArrowCounterClockwise } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { Export } from '@phosphor-icons/react/dist/csr/Export'
import { FolderOpen } from '@phosphor-icons/react/dist/csr/FolderOpen'
import { Gear } from '@phosphor-icons/react/dist/csr/Gear'
import { GridFour } from '@phosphor-icons/react/dist/csr/GridFour'
import { List } from '@phosphor-icons/react/dist/csr/List'
import { Metronome } from '@phosphor-icons/react/dist/csr/Metronome'
import { PianoKeys } from '@phosphor-icons/react/dist/csr/PianoKeys'
import { Play } from '@phosphor-icons/react/dist/csr/Play'
import { Plugs } from '@phosphor-icons/react/dist/csr/Plugs'
import { Question } from '@phosphor-icons/react/dist/csr/Question'
import { Record } from '@phosphor-icons/react/dist/csr/Record'
import { SlidersHorizontal } from '@phosphor-icons/react/dist/csr/SlidersHorizontal'
import { SpeakerHigh } from '@phosphor-icons/react/dist/csr/SpeakerHigh'
import { SpeakerSlash } from '@phosphor-icons/react/dist/csr/SpeakerSlash'
import { Stop } from '@phosphor-icons/react/dist/csr/Stop'
import { useEffect, useId, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { panic, play, record, stop } from '../state/engine.ts'
import { type Mode, edit, endGesture, redo, setState, undo, useStore } from '../state/store.ts'
import { SoundStatus } from './Sound.tsx'
import { useFinger } from './parts.tsx'
import { Parts } from './Perform.tsx'
import { openDialog, useNarrow } from './ui.ts'

export const MODES: { id: Mode; name: string; icon: typeof Play }[] = [{ id: 'perform', name: 'Perform', icon: PianoKeys }, { id: 'shape', name: 'Shape', icon: SlidersHorizontal }, { id: 'patch', name: 'Patch', icon: Plugs }, { id: 'sequence', name: 'Sequence', icon: GridFour }]

export function Modes() {
  const mode = useStore((s) => s.mode)
  return <nav className="modes" aria-label="Views">{MODES.map(({ id, name, icon: Icon }) => <button key={id} type="button" aria-current={mode === id ? 'page' : undefined} onClick={() => { setState({ mode: id, pending: null, announce: `${name} view` }); scrollTo(0, 0); document.getElementById('main')?.scrollTo(0, 0) }}><Icon size={20} />{name}</button>)}</nav>
}
function Go() {
  const playing = useStore((s) => s.playing)
  return <button type="button" className={playing ? 'go on' : 'go'} title={playing ? 'Stop (Space)' : 'Play (Space)'} onClick={() => (playing ? stop() : void play())}>{playing ? <Stop size={20} weight="fill" /> : <Play size={20} weight="fill" />}<span>{playing ? 'Stop' : 'Play'}</span></button>
}
/** Bottom bar on small screens: Play, and the four views. */
export const Dock = () => <div className="dock"><Go /><Modes /></div>
function Tempo() {
  const tempo = useStore((s) => s.project.tempo), [text, setText] = useState<string | null>(null), taps = useRef<number[]>([])
  const commit = (v: number) => { if (Number.isFinite(v)) edit('tempo', (p) => ({ ...p, tempo: Math.max(40, Math.min(240, Math.round(v * 10) / 10)) })) }
  const tap = () => {
    const now = performance.now(), t = taps.current.filter((x) => now - x < 6000 && now - (taps.current.at(-1) ?? now) < 2000)
    t.push(now)
    taps.current = t.slice(-6)
    if (t.length > 2) commit(60000 / ((t.at(-1)! - t[0]) / (t.length - 1)))
  }
  return <div className="tempo">
    <label htmlFor="tempo" className="sr">Tempo</label>
    <input id="tempo" type="number" inputMode="decimal" min={40} max={240} step={1} value={text ?? tempo} onChange={(e) => { setText(e.target.value); const v = Number(e.target.value); if (v >= 40 && v <= 240) commit(v) }} onBlur={() => { if (text !== null && text !== '') commit(Number(text)); setText(null); endGesture() }} />
    <button type="button" onClick={tap}>Tap</button>
  </div>
}
/** Bar and beat, level and limiting, drawn straight from the audio thread's report. */
function Meter() {
  const cv = useRef<HTMLCanvasElement>(null), pos = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const hold = [0, 0]
    const draw = () => {
      const f = host.tele, g = cv.current?.getContext('2d')
      if (pos.current) {
        const p = f[TELE.countIn] > 0 ? -1 : Math.max(0, f[TELE.pos])
        const t = p < 0 ? `Count ${Math.ceil(f[TELE.countIn] / 4)}` : `${Math.floor(p / 16) + 1}.${(Math.floor(p / 4) % 4) + 1}`
        if (pos.current.textContent !== t) pos.current.textContent = t
      }
      if (!g) return
      const { width: w, height: h } = g.canvas
      g.clearRect(0, 0, w, h)
      ;[f[TELE.peakL], f[TELE.peakR]].forEach((v, c) => {
        hold[c] = Math.max(v, hold[c] * 0.93)
        const k = Math.max(0, Math.min(1, (20 * Math.log10(hold[c] + 1e-6) + 54) / 54)), y = c * (h / 2 + 1), bh = h / 2 - 2
        g.fillStyle = '#4a4d48'
        g.fillRect(0, y, w, bh)
        g.fillStyle = '#a9c79a'
        g.fillRect(0, y, Math.min(k, 0.89) * w, bh)
        if (k > 0.89) { g.fillStyle = '#f07a3c'; g.fillRect(0.89 * w, y, (k - 0.89) * w, bh) }
      })
    }
    draw()
    return host.onTele(draw)
  }, [])
  return <div className="meter"><span ref={pos} className="pos" /><canvas ref={cv} width={168} height={24} role="img" aria-label="Output level" /></div>
}
function Volume() {
  const volume = useStore((s) => s.project.volume), id = useId(), finger = useFinger((v) => edit('volume', (p) => ({ ...p, volume: v })))
  return <div className="vol"><label htmlFor={id}><SpeakerHigh size={18} aria-hidden="true" /><span className="sr">Volume</span></label><input id={id} type="range" min={0} max={1} step={0.01} value={volume} aria-valuetext={`${Math.round(volume * 100)}%`} style={{ '--a': '0%', '--b': `${volume * 100}%` } as React.CSSProperties} {...finger} /></div>
}
/** Recording, metronome, tempo, place in the song, level and volume. */
export function Transport() {
  const recording = useStore((s) => s.recording), click = useStore((s) => s.project.metronome), narrow = useNarrow()
  return <div className="transport" role="group" aria-label="Transport">
    {!narrow && <Go />}
    <button type="button" className={recording ? 'icon rec on' : 'icon rec'} aria-pressed={recording} aria-label="Record notes" title="Record notes (Shift R)" onClick={() => void record()}><Record size={20} weight="fill" /></button>
    <button type="button" className="icon" aria-pressed={click} aria-label="Metronome" title="Metronome" onClick={() => edit('', (p) => ({ ...p, metronome: !p.metronome }))}><Metronome size={20} /></button>
    <Tempo />
    <Meter />
    <Volume />
  </div>
}
export function Header() {
  const name = useStore((s) => s.project.name), saved = useStore((s) => s.saved), past = useStore((s) => s.past.length > 0), future = useStore((s) => s.future.length > 0), narrow = useNarrow()
  return (
    <header className="top">
      <div className="top-row">
        <h1>SYNTH-01 <small>MK II</small></h1>
        <button type="button" className="proj" onClick={() => openDialog('projects')}><FolderOpen size={20} /><span><span className="sr">Project: </span>{name}</span><small>{saved === 'failed' ? 'Not saved' : saved === 'clean' ? '' : 'Saving'}</small></button>
        {!narrow && <Transport />}
        <div className="tools">
          <button type="button" className="icon" aria-label="Undo" title="Undo (Ctrl Z)" disabled={!past} onClick={undo}><ArrowCounterClockwise size={20} /></button>
          <button type="button" className="icon wide-only" aria-label="Redo" title="Redo (Ctrl Shift Z)" disabled={!future} onClick={redo}><ArrowClockwise size={20} /></button>
          <SoundStatus />
          <Menu />
        </div>
      </div>
      <div className="top-row second">{!narrow && <Modes />}<Parts /></div>
    </header>
  )
}
/** What is needed now and then. */
function Menu() {
  const id = useId(), box = useRef<HTMLDivElement>(null), future = useStore((s) => s.future.length > 0), narrow = useNarrow()
  const go = (f: () => void) => () => { box.current?.hidePopover?.(); f() }
  return <>
    <button type="button" className="icon" aria-label="Menu" title="Menu" popoverTarget={id}><List size={22} /></button>
    <div id={id} ref={box} popover="auto" className="menu">
      {narrow && <button type="button" disabled={!future} onClick={go(redo)}><ArrowClockwise size={20} /> Redo</button>}
      <button type="button" onClick={go(() => openDialog('projects'))}><FolderOpen size={20} /> Projects and demo songs</button>
      <button type="button" onClick={go(() => openDialog('export'))}><Export size={20} /> Export and record</button>
      <button type="button" onClick={go(() => openDialog('settings'))}><Gear size={20} /> Settings and MIDI</button>
      <button type="button" onClick={go(() => openDialog('sound'))}><SpeakerHigh size={20} /> Sound output</button>
      <button type="button" onClick={go(() => openDialog('help'))}><Question size={20} /> Help</button>
      <button type="button" onClick={go(panic)}><SpeakerSlash size={20} /> Stop all sound</button>
    </div>
  </>
}
