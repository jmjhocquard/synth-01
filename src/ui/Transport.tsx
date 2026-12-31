/** The transport: play, stop, record, the metronome and its settings, tempo, place in the song, level, volume. */
import type * as React from 'react'
import { HandPalm } from '@phosphor-icons/react/dist/csr/HandPalm'
import { Metronome } from '@phosphor-icons/react/dist/csr/Metronome'
import { Pause } from '@phosphor-icons/react/dist/csr/Pause'
import { Play } from '@phosphor-icons/react/dist/csr/Play'
import { Record } from '@phosphor-icons/react/dist/csr/Record'
import { SpeakerHigh } from '@phosphor-icons/react/dist/csr/SpeakerHigh'
import { SpeakerSlash } from '@phosphor-icons/react/dist/csr/SpeakerSlash'
import { Stop } from '@phosphor-icons/react/dist/csr/Stop'
import { useEffect, useId, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { CLICKS } from '../dsp/monitor.ts'
import { METERS, type MeterId } from '../dsp/score.ts'
import { type Into, panic, pause, play, record, standsAt, stop } from '../state/engine.ts'
import { type Hear, edit, endGesture, state, useStore } from '../state/store.ts'
import { SoundGate, useAudio } from './Sound.tsx'
import { Field, Pop, Slide, useFinger } from './parts.tsx'
import { setTempo, setUi, tapTempo, useNarrow, useShort, useUi } from './ui.ts'

/** Play and Pause share a button, Stop has its own: the same pair everywhere. */
export function Go() {
  const playing = useStore((s) => s.playing), paused = useStore((s) => s.paused)
  return <>
    <button type="button" className={playing ? 'go on' : 'go'} title={playing ? 'Pause (Shift Space)' : paused ? 'Go on from here (Shift Space)' : 'Play (Space)'} onClick={() => (playing ? pause() : void play())}>{playing ? <Pause size={20} weight="fill" /> : <Play size={20} weight="fill" />}<span>{playing ? 'Pause' : 'Play'}</span></button>
    <button type="button" className="halt" title={paused ? 'Stop, and back to the start' : 'Stop (Space)'} onClick={stop}><Stop size={20} weight="fill" /><span>Stop</span></button>
  </>
}
function Tempo() {
  const tempo = useStore((s) => s.project.tempo), [text, setText] = useState<string | null>(null)
  const commit = (v: number) => { if (Number.isFinite(v)) setTempo(v) }
  return <div className="tempo">
    <label htmlFor="tempo" className="sr">Tempo</label>
    <input id="tempo" type="number" inputMode="decimal" min={40} max={240} step={1} value={text ?? tempo} onChange={(e) => { setText(e.target.value); const v = Number(e.target.value); if (v >= 40 && v <= 240) commit(v) }} onBlur={() => { if (text !== null && text !== '') commit(Number(text)); setText(null); endGesture() }} />
    <button type="button" title="Tap the beat (Shift T)" onClick={tapTempo}>Tap</button>
  </div>
}
/** Bar and beat, level and limiting, drawn straight from the audio thread's report. */
function Meter() {
  const skin = useUi((u) => u.skin), recording = useStore((s) => s.recording), paused = useStore((s) => s.paused), cv = useRef<HTMLCanvasElement>(null), pos = useRef<HTMLSpanElement>(null), lamp = useRef<HTMLElement>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: another skin has other colours
  useEffect(() => {
    const hold = [0, 0]
    const css = getComputedStyle(cv.current!), color = (name: string) => css.getPropertyValue(name)
    const draw = () => {
      const f = host.tele, g = cv.current?.getContext('2d')
      if (pos.current) {
        const p = f[TELE.countIn] > 0 ? -1 : f[TELE.playing] > 0 ? Math.max(0, f[TELE.pos]) : standsAt()
        const { bar, beat } = METERS[state().project.meter ?? '4/4']
        const t = p < 0 ? `Count ${Math.ceil(f[TELE.countIn] / beat)}` : `${Math.floor(p / bar) + 1}.${Math.floor((p % bar) / beat) + 1}`
        if (pos.current.textContent !== t) pos.current.textContent = t
        // Lit for the first third of each beat, brighter on the first of a bar.
        const at = p < 0 ? -f[TELE.countIn] : p, on = f[TELE.playing] > 0 && (((at % beat) + beat) % beat) < beat / 3
        lamp.current!.className = on ? ((((at % bar) + bar) % bar) < beat ? 'lamp bar1' : 'lamp on') : 'lamp'
      }
      if (!g) return
      let most = 0
      const { width: w, height: h } = g.canvas
      g.clearRect(0, 0, w, h)
      ;[f[TELE.peakL], f[TELE.peakR]].forEach((v, c) => {
        hold[c] = Math.max(v, hold[c] * 0.93)
        most = Math.max(most, hold[c])
        const k = Math.max(0, Math.min(1, (20 * Math.log10(hold[c] + 1e-6) + 54) / 54)), y = c * (h / 2 + 1), bh = h / 2 - 2
        g.fillStyle = color('--frame-3')
        g.fillRect(0, y, w, bh)
        g.fillStyle = color('--on-frame')
        g.fillRect(0, y, Math.min(k, 0.89) * w, bh)
        if (k > 0.89) { g.fillStyle = color('--signal'); g.fillRect(0.89 * w, y, (k - 0.89) * w, bh) }
      })
      g.canvas.dataset.level = most.toFixed(3)
    }
    draw()
    return host.onTele(draw)
  }, [skin, paused])
  return <div className={recording ? 'meter taking' : 'meter'}><i ref={lamp} className="lamp" />{recording && <span className="taking-word" aria-hidden="true">Rec<span>ording</span></span>}<span ref={pos} className="pos" /><canvas ref={cv} width={168} height={24} role="img" aria-label="Output level" /></div>
}
/** Silences the speakers and nothing else: the song goes on and recordings keep their sound. */
function Volume() {
  const volume = useStore((s) => s.project.volume), muted = useUi((u) => u.muted), audio = useAudio(), id = useId(), finger = useFinger((v) => edit('volume', (p) => ({ ...p, volume: v })))
  return <div className="vol">
    <button type="button" className="icon mute" data-sound={audio} aria-pressed={muted} aria-label="Mute" title={muted ? 'Muted. Press to hear it again (Shift M)' : 'Mute (Shift M)'} onClick={() => setUi({ muted: !muted })}>{muted ? <SpeakerSlash size={20} /> : <SpeakerHigh size={20} />}</button>
    <label htmlFor={id} className="sr">Volume</label><input id={id} type="range" min={0} max={1} step={0.01} value={volume} aria-valuetext={`${Math.round(volume * 100)}%${muted ? ', muted' : ''}`} style={{ '--a': '0%', '--b': `${volume * 100}%` } as React.CSSProperties} {...finger} />
  </div>
}
/** What a recording lets sound, and what it does with the notes that are there. */
function Takes() {
  const hear = useUi((u) => u.takeHear), into = useUi((u) => u.takeInto), on = useStore((s) => s.recording)
  return <>
    <Field label="Hear">{(id) => <select id={id} value={hear} onChange={(e) => setUi({ takeHear: e.target.value as Hear })}><option value="all">All instruments</option><option value="part">Only this instrument</option><option value="mine">Only what I play</option></select>}</Field>
    <Field label="Notes already there">{(id) => <select id={id} value={into} disabled={on} onChange={(e) => setUi({ takeInto: e.target.value as Into })}><option value="add">Keep, add mine</option><option value="replace">Replace with mine</option><option value="new">Use a new pattern</option></select>}</Field>
    <p className="help">{on ? 'What you hear can change while you record. Where the notes go is fixed until you stop.' : 'Replacing begins with the first note you play. Undo brings the old notes back.'}</p>
  </>
}
function Click() {
  const narrow = useNarrow(), click = useUi((u) => u.click), bars = useUi((u) => u.countIn), when = useUi((u) => u.clickWhen), meter = useStore((s) => s.project.meter ?? '4/4')
  const set = (to: Partial<typeof click>) => setUi({ click: { ...click, ...to } })
  return <div className="click">
    <button type="button" className="icon" aria-pressed={click.on} aria-label="Metronome" title="Metronome (Shift C)" onClick={() => set({ on: !click.on })}><Metronome size={20} /></button>
    <Pop label="Metronome and time signature">
      <Field label="Time signature">{(id) => <select id={id} value={meter} onChange={(e) => edit('', (p) => ({ ...p, meter: e.target.value as MeterId }))}>{Object.keys(METERS).map((m) => <option key={m}>{m}</option>)}</select>}</Field>
      <button type="button" className="tap-here" onClick={tapTempo}>Tap the tempo</button>
      <Field label="Click sound">{(id) => <select id={id} value={click.sound} onChange={(e) => set({ sound: Number(e.target.value) })}>{CLICKS.map((c, i) => <option key={c} value={i}>{c}</option>)}</select>}</Field>
      <Field label="Clicks in a beat">{(id) => <select id={id} value={click.divide} onChange={(e) => set({ divide: Number(e.target.value) })}>{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select>}</Field>
      <Field label="When">{(id) => <select id={id} value={when} onChange={(e) => setUi({ clickWhen: e.target.value as 'playing' | 'recording' })}><option value="playing">While playing</option><option value="recording">Only recording</option></select>}</Field>
      <Field label="Count-in">{(id) => <select id={id} value={bars} onChange={(e) => setUi({ countIn: Number(e.target.value) })}>{[0, 1, 2, 4].map((n) => <option key={n} value={n}>{n === 0 ? 'None' : n === 1 ? '1 bar' : `${n} bars`}</option>)}</select>}</Field>
      <Slide label="Click volume" value={click.level} min={0} max={1} step={0.01} text={`${Math.round(click.level * 100)}%`} def={0.6} onChange={(level) => set({ level })} />
      <Slide label="First beat louder" value={click.accent} min={0} max={1} step={0.01} text={`${Math.round(click.accent * 100)}%`} def={0.7} onChange={(accent) => set({ accent })} />
      <p className="help">Clicks never reach a recording or an export.</p>
      {narrow && <><h3>Recording</h3><Takes /></>}
    </Pop>
  </div>
}
export const Panic = () => <button type="button" className="icon panic" aria-label="Stop all sound" title="Stop all sound at once (Shift .)" onClick={panic}><HandPalm size={20} /></button>

export function Transport({ covered = false }: { /** Something lies over it, so nothing in it can be pressed or reached. */ covered?: boolean }) {
  const recording = useStore((s) => s.recording), narrow = useNarrow()
  return <div className="transport" inert={covered} role="group" aria-label="Transport">
    {!narrow && <Go />}
    <button type="button" className={recording ? 'icon rec on' : 'icon rec'} aria-pressed={recording} aria-label="Record notes" title={recording ? 'End the recording, the music goes on (Shift R)' : 'Record notes (Shift R)'} onClick={() => void record()}><Record size={20} weight="fill" /></button>
    {!narrow && <Pop label="Recording"><Takes /></Pop>}
    <Click />
    <Tempo />
    <Meter />
    <Volume />
  </div>
}
/** On a phone the button that turns on the sound lies over the transport until it is pressed. It goes with the first key that is played, and nothing may move under that finger. */
export function Slot() {
  const short = useShort(), [covered, setCovered] = useState(false)
  return <div className="slot">{!short && <Transport covered={covered} />}<SoundGate over={setCovered} /></div>
}
