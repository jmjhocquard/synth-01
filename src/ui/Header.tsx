import type * as React from 'react'
import { ArrowClockwise } from '@phosphor-icons/react/dist/csr/ArrowClockwise'
import { ArrowCounterClockwise } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'
import { Export } from '@phosphor-icons/react/dist/csr/Export'
import { FolderOpen } from '@phosphor-icons/react/dist/csr/FolderOpen'
import { Gear } from '@phosphor-icons/react/dist/csr/Gear'
import { Metronome } from '@phosphor-icons/react/dist/csr/Metronome'
import { Play } from '@phosphor-icons/react/dist/csr/Play'
import { Question } from '@phosphor-icons/react/dist/csr/Question'
import { Record } from '@phosphor-icons/react/dist/csr/Record'
import { SpeakerSlash } from '@phosphor-icons/react/dist/csr/SpeakerSlash'
import { Stop } from '@phosphor-icons/react/dist/csr/Stop'
import { useEffect, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { panic, play, record, stop } from '../state/engine.ts'
import { type Mode, edit, endGesture, redo, setState, undo, useStore } from '../state/store.ts'
import { openDialog } from './ui.ts'

export const MODES: { id: Mode; name: string }[] = [{ id: 'instrument', name: 'Instrument' }, { id: 'patch', name: 'Patch Lab' }, { id: 'studio', name: 'Studio' }, { id: 'inside', name: 'Inside' }]

export function Modes() {
  const mode = useStore((s) => s.mode)
  return <nav className="modes" aria-label="Views">{MODES.map((m) => <button key={m.id} type="button" aria-current={mode === m.id ? 'page' : undefined} onClick={() => { setState({ mode: m.id, pending: null, announce: `${m.name} view` }); scrollTo(0, 0) }}>{m.name}</button>)}</nav>
}
/** Bottom bar on small screens: the views, and Play within reach however far the page has scrolled. */
export function Dock() {
  const playing = useStore((s) => s.playing)
  return <div className="dock"><Modes /><button type="button" className={playing ? 'go on' : 'go'} aria-label={playing ? 'Stop the song' : 'Play the song'} onClick={() => (playing ? stop() : void play())}>{playing ? <Stop size={20} weight="fill" /> : <Play size={20} weight="fill" />}</button></div>
}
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
    <label htmlFor="tempo">Tempo</label>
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
export function Header() {
  const playing = useStore((s) => s.playing), recording = useStore((s) => s.recording), name = useStore((s) => s.project.name), saved = useStore((s) => s.saved)
  const past = useStore((s) => s.past.length > 0), future = useStore((s) => s.future.length > 0), click = useStore((s) => s.project.metronome), volume = useStore((s) => s.project.volume)
  return (
    <header className="top">
      <h1>SYNTH-01</h1>
      <div className="transport" role="group" aria-label="Transport">
        {playing ? <button type="button" className="go on" title="Stop (Space)" onClick={stop}><Stop size={18} weight="fill" /> Stop</button> : <button type="button" className="go" title="Play (Space)" onClick={() => void play()}><Play size={18} weight="fill" /> Play</button>}
        <button type="button" className={recording ? 'icon rec on' : 'icon rec'} aria-pressed={recording} aria-label="Record notes" title="Record notes (Shift R)" onClick={() => void record()}><Record size={20} weight="fill" /></button>
        <button type="button" className="icon" aria-pressed={click} aria-label="Metronome" title="Metronome" onClick={() => edit('', (p) => ({ ...p, metronome: !p.metronome }))}><Metronome size={20} /></button>
        <button type="button" className="icon" aria-label="Stop all sound" title="Stop all sound (Shift .)" onClick={panic}><SpeakerSlash size={20} /></button>
      </div>
      <Tempo />
      <Meter />
      <div className="vol"><label htmlFor="vol">Volume</label><input id="vol" type="range" min={0} max={1} step={0.01} value={volume} aria-valuetext={`${Math.round(volume * 100)}%`} style={{ '--a': '0%', '--b': `${volume * 100}%` } as React.CSSProperties} onChange={(e) => edit('volume', (p) => ({ ...p, volume: Number(e.target.value) }))} onPointerUp={endGesture} /></div>
      <Modes />
      <div className="tools">
        <button type="button" className="icon" aria-label="Undo" title="Undo (Ctrl Z)" disabled={!past} onClick={undo}><ArrowCounterClockwise size={20} /></button>
        <button type="button" className="icon" aria-label="Redo" title="Redo (Ctrl Shift Z)" disabled={!future} onClick={redo}><ArrowClockwise size={20} /></button>
        <button type="button" className="proj" onClick={() => openDialog('projects')}><FolderOpen size={20} /><span><span className="sr">Project: </span>{name}</span><small>{saved === 'failed' ? 'Not saved' : saved === 'clean' ? '' : 'Saving'}</small></button>
        <button type="button" className="icon" aria-label="Export" title="Export" onClick={() => openDialog('export')}><Export size={20} /></button>
        <button type="button" className="icon" aria-label="Settings and MIDI" title="Settings and MIDI" onClick={() => openDialog('settings')}><Gear size={20} /></button>
        <button type="button" className="icon" aria-label="Help" title="Help" onClick={() => openDialog('help')}><Question size={20} /></button>
      </div>
    </header>
  )
}
