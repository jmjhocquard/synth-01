import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { MASTER_TOP, decibels } from '../spec/values.ts'
import { host } from '../audio/host.ts'
import { type AudioState, isIos } from '../audio/life.ts'
import { TELE } from '../audio/protocol.ts'
import { LETTERS } from '../dsp/score.ts'
import { legends, useLearned } from '../input/layout.ts'
import { panic, play, power, soundingNotes } from '../state/engine.ts'
import { edit, say, useStore } from '../state/store.ts'
import { useFreePlace } from './notices.tsx'
import { Part } from './Part.tsx'
import { Act, Dialog, Pop, Slide } from './parts.tsx'
import { landOn, openDialog, setUi, useCoarse, useNarrow, useSlim, useUi } from './ui.ts'
import { version } from '../../package.json'
import { ArrowsClockwise, Copy, Ear, Quiet, SpeakerSlash, SpeakerX, X } from './signs.tsx'

export const useAudio = () => useSyncExternalStore(host.watch, () => host.state)
const NAME: Record<AudioState, string> = {
  off: 'Sound off', starting: 'Starting', running: 'Sound on', suspended: 'Sound paused', interrupted: 'Interrupted', error: 'Sound failed', unsupported: 'No live sound',
}
const MEANS: Record<AudioState, string> = {
  off: 'The browser starts sound only after you ask for it.',
  starting: 'Loading the sound engine.',
  running: 'The sound engine is running.',
  suspended: 'The browser is holding the sound back. Press Turn on sound.',
  interrupted: 'A call, another app or the lock screen took the sound output. Press Turn on sound to take it back.',
  error: '', unsupported: '',
}
const db = (x: number) => (x > 1e-5 ? `${(20 * Math.log10(x)).toFixed(1)} dB` : 'silent')

/** Only there when something is wrong with the sound, with the one thing that helps. */
/**
 * Whether the engine is really late, from its own figure for the last second. One bad second is the machine, not the song, so it takes three
 * of them; and it stays said until there is room again, so that it does not come and go.
 */
export function lateness() {
  let since = -1, calm = -1, late = false
  return (load: number, now: number): boolean => {
    since = load < 0.9 ? -1 : since < 0 ? now : since
    calm = load > 0.75 ? -1 : calm < 0 ? now : calm
    if (since >= 0 && now - since >= 2500) late = true
    if (calm >= 0 && now - calm >= 4000) late = false
    return late
  }
}
const useLate = () => {
  const [late, setLate] = useState(false)
  useEffect(() => { const watch = lateness(); return host.onTele(() => setLate(watch(host.tele[TELE.load], performance.now()))) }, [])
  return late
}
export function SoundTrouble() {
  const s = useAudio(), late = useLate()
  if (s === 'suspended' || s === 'interrupted') return <button type="button" className="snd" title={MEANS[s]} onClick={() => void power()}><SpeakerSlash size={20} /><span>Bring the sound back</span></button>
  if (s === 'error' || s === 'unsupported') return <button type="button" className="snd" onClick={() => openDialog('sound')}><SpeakerX size={20} /><span>{NAME[s]}</span></button>
  if (s === 'running' && late) return <Pop label="Sound may crackle" text="Sound may crackle" icon={<SpeakerX size={20} />}>
    <p role="alert">This device can hardly keep up with so much sound at once.</p>
    <p>What helps most, first things first:</p>
    <ul className="advice"><li>Fewer notes at a time, and shorter releases.</li><li>Fewer voices for each note: Stack in the Control section costs the most.</li><li>Switch off a reverb or a chorus you can do without.</li><li>Delete instruments you do not use, in the Mixer. One that is silent costs nearly nothing.</li><li>Close other busy tabs and programs.</li></ul>
    <p className="help">A file from Export is never affected: it is worked out without hurry.</p>
  </Pop>
  return null
}
/** First thing a new visitor meets: one button that turns the sound on. It plays nothing. `over` tells whoever lies under it that it is covered. */
export function SoundGate({ over }: { over?: (covers: boolean) => void }) {
  const layout = useUi((u) => u.layout), learned = useLearned((x) => x.names), letters = legends(layout, learned, navigator.language), touch = useCoarse()
  const s = useAudio(), narrow = useNarrow(), slim = useSlim(), byKey = useRef(false), [asked, setAsked] = useState(false), [done, setDone] = useState(false), name = useStore((x) => x.project.name), empty = useStore((x) => x.project.parts.every((p) => p.patterns.every((q) => !q.notes.length)))
  useEffect(() => {
    if (!asked || s !== 'running') return
    if (byKey.current) landOn({ detail: 0 }, '.gate button')
    byKey.current = false
    // It leaves by itself, but not from under the keyboard.
    const t = setInterval(() => { if (!document.querySelector('.gate')?.contains(document.activeElement)) setDone(true) }, 6000)
    return () => clearInterval(t)
  }, [asked, s])
  // It stands in the strip at the top, or over the foot of the work: nothing on the page moves when it goes.
  const gone = done || (!asked && s !== 'off') || !/^(off|starting|running)$/.test(s), box = useFreePlace(gone ? 0 : s === 'running' ? 2 : 1)
  useLayoutEffect(() => over?.(!gone), [gone, over])
  if (gone) return null
  if (s === 'running') return <section ref={box} className="gate on" aria-label="Sound"><p role="status">Sound is on{!narrow && <span className="more-said">{empty ? '. Play a key.' : '. Play a key, or press Play.'}</span>}</p>
    <button type="button" className="word-key" onClick={() => openDialog('sound')}>I hear nothing</button><button type="button" className="icon" aria-label="Done" title="Done" onClick={(e) => { setDone(true); landOn(e, '.go') }}><X size={18} /></button></section>
  return <section ref={box} className="gate" aria-label="Sound">
    <p>{s === 'starting' ? 'Starting the sound engine' : narrow || touch ? 'Turn on the sound, then play the keys.' : `Letters ${letters.KeyA} to ${letters.KeyK} are keys too.`}</p>
    <button type="button" className="primary" disabled={s === 'starting'} onClick={(e) => { byKey.current = !e.detail; setAsked(true); void power() }}>Turn on sound</button>
    {/* An empty project has nothing to play: a song is offered beside its one instrument instead. */}
    {!empty && <button type="button" disabled={s === 'starting'} aria-label={slim ? `Play the song “${name}”` : `Play “${name}”`} onClick={(e) => { void play(); landOn(e, '.go') }}><span>{slim ? 'Play the song' : <>Play<span className="long"> “{name}”</span></>}</span></button>}
  </section>
}

type Row = [string, string]
function report(): Row[] {
  const c = host.ctx, l = host.life, nav = navigator as Navigator & { audioSession?: { type: string; state?: string } }
  const t = host.tele, s = useStore.getState(), u = useUi.getState(), down = soundingNotes().size, voices = t[TELE.allVoices], parts = s.project.parts.map((_, i) => t[TELE.parts + i])
  return [
    ['Version', version],
    ['State', `${host.state}${host.error ? `, ${host.error}` : ''}`],
    ['Audio context', c ? `${c.state}, ${c.sampleRate} Hz, clock ${c.currentTime.toFixed(2)} s` : 'none yet'],
    ['Delay', c ? `${Math.round(host.latency * 1000)} ms` : 'unknown'],
    ['Output bus now', db(host.peak())],
    // What may be sounding, and why: whoever hears something they did not ask for finds its source here.
    ['Song', t[TELE.playing] ? `playing at step ${Math.floor(t[TELE.pos]) + 1}${s.recording ? ', recording' : ''}` : s.paused ? 'paused' : 'stopped'],
    ['Voices sounding', String(voices)],
    ['Notes held', `${t[TELE.held]} in the engine, ${down} by keys, MIDI or Hold`],
    ['Arpeggiators on', s.project.parts.flatMap((p, i) => (p.params['arp.on'] ? LETTERS[i] : [])).join(', ') || 'none'],
    ['Level of each instrument', parts.map((x, i) => `${LETTERS[i]} ${db(x)}`).join(', ')],
    ['Echoes and reverb', voices || Math.max(...parts) < 1e-5 ? 'none by themselves' : 'still fading, no voice sounds'],
    ['Metronome', u.click.on ? `on, ${u.clickWhen === 'recording' ? 'while recording' : 'while playing'}` : 'off'],
    ['Preview', t[TELE.preview] ? 'playing' : 'none'],
    ['Mute', u.muted ? 'on' : 'off'],
    ['Engine reports', String(host.teleCount)],
    ['Engine load', `${Math.round(host.tele[TELE.load] * 100)}% of the time available`],
    ['Volume', decibels(useStore.getState().project.volume, MASTER_TOP)],
    ['iOS media playback', l.route.how === 'session' ? `asked for (${nav.audioSession?.type}${nav.audioSession?.state ? `, ${nav.audioSession.state}` : ''})` : l.route.how === 'element' ? 'through a silent media element' : isIos() ? 'not asked for yet' : 'not needed here'],
    ['Engines started, clocks repaired', `${l.starts}, ${l.repairs}`],
    ['Secure page, worklets', `${window.isSecureContext ? 'yes' : 'no'}, ${typeof AudioWorkletNode === 'undefined' ? 'no' : 'yes'}`],
    ['Browser', navigator.userAgent],
  ]
}
function Diagnostics() {
  const [rows, setRows] = useState(report), [copied, setCopied] = useState('')
  useEffect(() => { const t = setInterval(() => setRows(report()), 500); return () => clearInterval(t) }, [])
  const text = () => [...report().map(([k, v]) => `${k}: ${v}`), '', ...host.life.log.map((x) => `${(x.at / 1000).toFixed(1)} s  ${x.text}`)].join('\n')
  const copy = () => navigator.clipboard.writeText(text()).then(() => setCopied('Report copied.'), () => setCopied('Copying was refused. Select the text below instead.'))
  return <details className="diag" open={location.hash === '#sound'}>
    <summary>Technical details</summary>
    <dl className="facts glass">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <h3>What happened</h3>
    <ol className="log">{host.life.log.map((x, i) => <li key={i}><b>{(x.at / 1000).toFixed(1)} s</b> {x.text}</li>)}</ol>
    <div className="acts"><Act icon={<Copy size={18} />} onClick={() => void copy()}>Copy report</Act><span role="status">{copied}</span></div>
    <p className="help">This stays on your device. Nothing is sent anywhere.</p>
  </details>
}
/** What leaves the instrument at this moment, as a row of segments, with what the browser makes of it. */
function Out() {
  const [{ top, c }, set] = useState(() => ({ top: 0, c: host.ctx }))
  useEffect(() => { const t = setInterval(() => set({ top: host.peak(), c: host.ctx }), 80); return () => clearInterval(t) }, [])
  const lit = top > 1e-5 ? Math.round(Math.max(0, Math.min(1, 1 + Math.log10(top) / 2.4)) * 32) : 0
  return <div className="out-now" aria-hidden="true"><p>{Array.from({ length: 32 }, (_, i) => <i key={i} className={i < lit ? (i > 29 ? 'hot' : 'lit') : undefined} />)}</p><small><span>{db(top)}</span><span>{c ? `${c.sampleRate / 1000} kHz` : ''}</span><span>{c ? `${Math.round(host.latency * 1000)} ms delay` : ''}</span></small></div>
}
export function SoundDialog() {
  const s = useAudio(), muted = useUi((u) => u.muted), volume = useStore((x) => x.project.volume), [result, setResult] = useState(''), [busy, setBusy] = useState(false), off = s !== 'running' && s !== 'unsupported'
  const test = async () => {
    setBusy(true)
    setResult('')
    const top = await host.testSound()
    setBusy(false)
    const text = host.state !== 'running' ? 'The test could not play, because the sound is not running.'
      : top > 0.02 ? `The page sent two notes to your device (${db(top)}). If you heard nothing, your device is muting them.`
      : 'The page produced no signal. Press Turn on sound again.'
    setResult(text)
    say(text)
  }
  return <Dialog title="Sound check" kind="soundcheck" lead={<>
    <div className={`check glass snd-${s}`}>
      <p className="state" role="status"><i className="lamp" aria-hidden="true" /><span><b>{NAME[s]}.</b> {host.error || MEANS[s]}</span></p>
      <Out />
      {result && <p className="result">{result}</p>}
    </div>
    {muted && <div className="warning"><p>The speakers are muted.</p><Act icon={<SpeakerSlash size={18} />} onClick={() => setUi({ muted: false })}>Let the sound through</Act></div>}
    <Slide label="Volume" value={volume} min={0} max={1} step={0.01} text={decibels(volume, MASTER_TOP)} onChange={(v) => edit('volume', (p) => ({ ...p, volume: v }))} />
    {volume < 0.05 && <p className="warning">The volume of this project is almost at zero.</p>}
  </>} foot={<>
    <Act icon={<Quiet size={18} />} onClick={panic}>Stop all notes</Act>
    {s !== 'off' && s !== 'unsupported' && <Act icon={<ArrowsClockwise size={18} />} onClick={() => void host.life.restart()}>Turn on sound again</Act>}
    {off && <Act icon={<Ear size={18} />} disabled={busy} onClick={() => void test()}>Test sound</Act>}
    {off ? <button type="button" className="primary" onClick={() => void power()}>Turn on sound</button> : s !== 'unsupported' && <button type="button" className="primary" disabled={busy} onClick={() => void test()}>Test sound</button>}
  </>}>
    <Part name="If you hear nothing">
      <ol className="tips">
        <li>Turn up the volume with the buttons on your device while a note plays.</li>
        <li>On an iPhone, switch off silent mode. The page asks to play through it, but older versions of iOS may refuse.</li>
        <li>Check whether the sound goes to headphones or a speaker over Bluetooth.</li>
        <li>End calls and close other apps that use sound, then press Turn on sound again.</li>
      </ol>
    </Part>
    <Diagnostics />
  </Dialog>
}
