import { useCallback, useEffect, useRef, useState } from 'react'
import { packSound } from '../../files/files.ts'
import { MIC_LIMIT, Mic, type MicProblem, PLAIN, SAYS, type Take, type Treat } from '../../sampling/mic.ts'
import { LEAST, wholeZone } from '../../sampling/zone.ts'
import { pause, stopPreview } from '../../state/engine.ts'
import { type Recording, putRecording } from '../../state/recordings.ts'
import { notify, say, state, useStore } from '../../state/store.ts'
import { Field } from '../parts.tsx'
import { landOn, setUi, useUi } from '../ui.ts'
import { type Loaded, prepare } from './sound.ts'
import { type Handle, Wave } from './Wave.tsx'
import { CaretLeft, Microphone, Record as Dot, SpeakerX, Stop } from '../signs.tsx'

/** A take that nobody has kept or thrown away yet. It outlives the dialog, so that closing it by mistake loses nothing. */
let left: { take: Take; x: Loaded } | null = null
export const hasTake = () => !!left
// It is on no disk yet, so leaving would lose it: the browser asks.
globalThis.addEventListener?.('beforeunload', (e) => { if (left) e.preventDefault() })
const WAITED = 'You recorded this earlier and have neither kept it nor thrown it away, so it comes first; Back lets it wait.'
const ENDED = { limit: `The take ended after ${MIC_LIMIT / 60} minutes, which is the most one can hold.`, unplugged: 'The microphone was unplugged, so the take ended there.', hidden: 'The page went out of sight, so the microphone was switched off.' }

/** Records from the microphone, trims the take and keeps it. Nothing is asked for, recorded or played without its own button. */
export function MicPage({ inZone, onKept, onBack }: { /** The zone the take could go into in place of what it plays. */ inZone?: string; onKept(r: Recording, use: 'add' | 'swap' | 'no'): void; onBack(): void }) {
  const [mic] = useState(() => new Mic()), [phase, setPhase] = useState<'closed' | 'asking' | 'open' | 'recording' | 'busy'>('closed'), [problem, setProblem] = useState<MicProblem | null>(null), [note, setNote] = useState(left ? WAITED : ''), [treat, setTreat] = useState<Treat>(PLAIN), [device, setDevice] = useState(''), [devices, setDevices] = useState<{ id: string; name: string }[]>([])
  const [got, setGot] = useState(left), muted = useUi((u) => u.muted), playing = useStore((s) => s.playing), alive = useRef(true)
  const keep = useCallback(async (take: Take | null, said = '') => {
    if (!take) { setNote(said || 'Nothing arrived from the microphone. Try again.'); return }
    const x = await prepare(`take:${Date.now()}`, 'Take', take.data, take.rate)
    left = { take, x }
    if (alive.current) { setGot(left); setNote(said) }
  }, [])
  useEffect(() => {
    alive.current = true
    mic.onEnd = (why, take) => { setPhase('closed'); setNote(ENDED[why]); say(ENDED[why]); if (take) void keep(take, ENDED[why]) }
    const hide = () => { if (document.visibilityState === 'hidden') mic.end('hidden') }, go = () => mic.end('hidden'), ask = (e: BeforeUnloadEvent) => { if (mic.recording) e.preventDefault() }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', go)
    window.addEventListener('beforeunload', ask)
    return () => {
      alive.current = false
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', go)
      window.removeEventListener('beforeunload', ask)
      // The dialog closes in the middle of a take: the take is kept for the next visit, and the microphone goes off now.
      const take = mic.recording ? mic.stop() : null
      mic.close()
      if (take) { void keep(take); notify('info', 'The microphone is off. The take waits where you recorded it.') }
    }
  }, [mic, keep])
  const open = async (t = treat, d = device) => {
    if (phase === 'asking' || phase === 'busy') return
    setPhase('asking'); setProblem(null); setNote('')
    const no = await mic.open(t, d)
    if (no === false || !alive.current) return
    setProblem(no)
    setPhase(no ? 'closed' : 'open')
    // Names are told only once a microphone is allowed.
    if (!no) { const all = await navigator.mediaDevices.enumerateDevices().catch(() => []); if (alive.current) { setDevices(all.filter((q) => q.kind === 'audioinput' && q.deviceId).map((q, i) => ({ id: q.deviceId, name: q.label || `Microphone ${i + 1}` }))); setDevice(mic.device?.id ?? '') } }
  }
  const change = (t: Treat, d = device) => { setTreat(t); setDevice(d); if (phase === 'open') void open(t, d) }
  const start = () => { stopPreview(); mic.record(); setPhase('recording'); say('Recording') }
  const stop = async () => {
    setPhase('busy')
    const take = await mic.finish()
    // Ended otherwise in the meantime, for instance by the page going out of sight: that take is kept already.
    if (!mic.opened) return setPhase('closed')
    mic.close()
    say('Recording stopped. The microphone is off.')
    await keep(take).finally(() => setPhase('closed'))
  }
  if (got) return <TakePage x={got.x} take={got.take} note={note} inZone={inZone} onKept={(r, use) => { left = null; onKept(r, use) }} onDrop={() => { stopPreview(); left = null; setGot(null); setNote('') }} onBack={onBack} />
  const on = phase === 'open' || phase === 'recording'
  return <div className="ed-mic">
    <h3>Record with the microphone</h3>
    {!on && <p className="help">The browser asks whether this page may listen. The sound stays on this device, and it is not played back while it records.</p>}
    {on && !muted && <div className="said glass ed-rest"><p>What the speakers play is recorded too. Use headphones, or mute the speakers.</p><button type="button" onClick={() => setUi({ muted: true })}><SpeakerX size={18} />Mute the speakers</button></div>}
    {on && playing && <div className="said glass ed-rest"><p>The song is playing.</p><button type="button" onClick={() => pause()}>Pause it</button></div>}
    {problem && <p className="warning said glass" role="alert">{SAYS[problem]}</p>}
    {note && <p role="status">{note}</p>}
    {on ? <Meter mic={mic} recording={phase === 'recording'} /> : <div className="ed-meter glass" aria-hidden="true"><p className="ed-now"><b>{figures(0)}</b></p><div className="ed-lamps" /></div>}
    <div className="ed-act">
      <button type="button" className="word-key ed-back" onClick={onBack} disabled={phase === 'recording'}><CaretLeft size={16} />Back</button>
      {phase === 'open' && <button type="button" className="word-key" onClick={(e) => { mic.close(); setPhase('closed'); landOn(e, 'dialog[open] .ed-mic .primary') }}>Turn it off</button>}
      {phase === 'recording' ? <button type="button" className="primary ed-big" onClick={stop}><Stop size={18} weight="fill" />Stop</button>
        : phase === 'open' ? <button type="button" className="danger ed-big" onClick={start}><Dot size={22} weight="fill" />Record</button>
          : <button type="button" className="primary ed-big" aria-disabled={phase === 'asking' || phase === 'busy' || undefined} onClick={() => void open()}><Microphone size={18} />{phase === 'asking' ? 'Waiting for the browser' : phase === 'busy' ? 'Reading the take' : 'Turn on the microphone'}</button>}
    </div>
    {phase !== 'recording' && <details className="ed-more"><summary>Settings of the microphone</summary>
      {devices.length > 1 && <Field label="Microphone">{(id) => <select id={id} value={device} onChange={(e) => change(treat, e.target.value)}>{devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}</Field>}
      <p className="help">Browsers can clean up speech for calls. For music it is better left off.</p>
      {([['echo', 'Take out what the speakers play'], ['noise', 'Take out steady noise'], ['gain', 'Even out loud and soft']] as const).map(([k, name]) => <label key={k} className="toggle">{name}<input type="checkbox" role="switch" checked={treat[k]} onChange={(e) => change({ ...treat, [k]: e.target.checked })} /></label>)}
    </details>}
  </div>
}
/** Lamps in the meter, as many as its sheet draws. */
const LAMPS = 40
/** Minutes, seconds and tenths, all in figures, as a counter shows them. */
const figures = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`
const HOT = 'Too loud. Move away, or turn the microphone down.'
/** The level, before and during a recording, and the time. That it is too loud is also said, though not at every beat. */
function Meter({ mic, recording }: { mic: Mic; recording: boolean }) {
  const bar = useRef<HTMLElement>(null), time = useRef<HTMLElement>(null), hot = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    let raf = 0, shown = 0, over = 0, told = Number.NEGATIVE_INFINITY
    const tick = () => {
      const v = mic.level()
      shown = Math.max(v, shown * 0.93)
      if (v > 0.985) { over = performance.now(); if (over - told > 6000) { told = over; say(HOT) } }
      // From -60 decibels to full.
      const n = Math.max(0, Math.min(1, 1 + (20 * Math.log10(Math.max(shown, 1e-6))) / 60))
      if (bar.current) { bar.current.style.clipPath = `inset(0 ${(100 - (Math.round(n * LAMPS) / LAMPS) * 100).toFixed(2)}% 0 0)`; bar.current.parentElement!.dataset.level = n.toFixed(3) }
      if (hot.current) hot.current.style.visibility = over && performance.now() - over < 1500 ? 'visible' : 'hidden'
      if (time.current) time.current.textContent = figures(mic.seconds)
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [mic])
  return <div className={recording ? 'ed-meter glass on' : 'ed-meter glass'}>
    <p className="ed-now"><b ref={time} />{recording ? <span><i className="lamp" aria-hidden="true" />Recording <small>of {MIC_LIMIT / 60} minutes at most</small></span> : <span>The microphone is on. Nothing is recorded yet.</span>}</p>
    <div className="ed-lamps ed-level" role="img" aria-label="Level of the microphone"><i ref={bar} /></div>
    <span ref={hot} className="ed-hot" aria-hidden="true">{HOT}</span>
  </div>
}
/** The take: what is kept of it, its name, and where it goes. */
function TakePage({ x, take, note, inZone, onKept, onDrop, onBack }: { x: Loaded; take: Take; note: string; inZone?: string; onKept(r: Recording, use: 'add' | 'swap' | 'no'): void; onDrop(): void; onBack(): void }) {
  const frames = x.peaks.frames, [cut, setCut] = useState<[number, number]>([0, frames]), [sel, setSel] = useState<[number, number] | null>(null), [cursor, setCursor] = useState(0), [name, setName] = useState('Take'), [busy, setBusy] = useState(false), silent = x.peaks.levels.every((l) => l.hi.every((v) => v < 1e-4) && l.lo.every((v) => v > -1e-4))
  const handles: Handle[] = [
    { id: 'from', name: 'Start', flag: 'Start', at: cut[0], row: 'top', side: 1, snaps: true, move: (f) => setCut(([, b]) => [Math.min(f, b - LEAST), b]) },
    { id: 'to', name: 'End', flag: 'End', at: cut[1], row: 'top', side: -1, snaps: true, move: (f) => setCut(([a]) => [a, Math.max(f, a + LEAST)]) },
  ]
  const zone = { ...wholeZone({ key: x.key, name: 'the take', frames }), from: cut[0], to: cut[1] }
  // Switched off only in looks while it is stored, so that the focus stays on what was pressed.
  const keep = async (use: 'add' | 'swap' | 'no') => {
    if (busy) return
    setBusy(true)
    if (state().previewing?.startsWith('edit:')) stopPreview()
    try { const { recording } = await putRecording(await packSound(take.data.map((d) => d.slice(cut[0], cut[1]) as Float32Array<ArrayBuffer>), take.rate, undefined, true), name.trim() || 'Take', ['Microphone']); onKept(recording, use) } catch (e) { setBusy(false); notify('error', e instanceof Error && e.message ? e.message : 'The take could not be stored.') }
  }
  return <div className="ed-mic">
    <h3>Your take</h3>
    {note && <p role="status">{note}</p>}
    {silent && <p className="warning said glass" role="alert">There is only silence in this take. Look whether the microphone is muted, or choose another one in its settings.</p>}
    <Wave x={x} zones={[zone]} chosen={zone} handles={handles} sel={sel} setSel={setSel} cursor={cursor} setCursor={setCursor} what="Hear the take">{sel && <button type="button" className="word-key" onClick={() => { setCut(sel); setSel(null) }}>Keep only this</button>}</Wave>
    <div className="ed-take"><Field label="Name">{(id) => <input id={id} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />}</Field><p className="help">Kept recordings are in the library on this device. Only what lies between Start and End is kept.</p></div>
    <div className="ed-act">
      <button type="button" className="word-key ed-back" aria-disabled={busy || undefined} onClick={() => { if (!busy) onBack() }}><CaretLeft size={16} />Back</button>
      <button type="button" className="word-key" aria-disabled={busy || undefined} onClick={() => { if (!busy) onDrop() }}>Throw it away</button>
      <button type="button" className="word-key" aria-disabled={busy || undefined} onClick={() => void keep('no')}>Only keep it</button>
      {inZone && <button type="button" className="word-key" aria-disabled={busy || undefined} onClick={() => void keep('swap')}>Keep and use it for {inZone}</button>}
      <button type="button" className="primary" aria-disabled={busy || undefined} onClick={() => void keep('add')}>{inZone ? 'Keep and add to the instrument' : 'Keep and play it on the keys'}</button>
    </div>
  </div>
}
