import { SpeakerHigh } from '@phosphor-icons/react/dist/csr/SpeakerHigh'
import { SpeakerSlash } from '@phosphor-icons/react/dist/csr/SpeakerSlash'
import { SpeakerX } from '@phosphor-icons/react/dist/csr/SpeakerX'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { host } from '../audio/host.ts'
import { type AudioState, isIos } from '../audio/life.ts'
import { TELE } from '../audio/protocol.ts'
import { panic, play, power } from '../state/engine.ts'
import { edit, say, useStore } from '../state/store.ts'
import { Dialog, Slide } from './parts.tsx'
import { landOn, openDialog, useNarrow } from './ui.ts'
import { version } from '../../package.json'

export const useAudio = () => useSyncExternalStore(host.watch, () => host.state)
const NAME: Record<AudioState, string> = {
  off: 'Sound off', starting: 'Starting', running: 'Sound on', suspended: 'Sound paused', interrupted: 'Interrupted', error: 'Sound failed', unsupported: 'No live sound',
}
const MEANS: Record<AudioState, string> = {
  off: 'The browser starts sound only after you ask for it.',
  starting: 'Loading the sound engine.',
  running: 'The sound engine is running and its clock moves.',
  suspended: 'The browser is holding the sound back. Press Turn on sound.',
  interrupted: 'A call, another app or the lock screen took the sound output. Press Turn on sound to take it back.',
  error: '', unsupported: '',
}
const db = (x: number) => (x > 1e-5 ? `${(20 * Math.log10(x)).toFixed(1)} dB` : 'silent')

/** Says whether the instrument can be heard, and opens the sound page. */
export function SoundStatus() {
  const s = useAudio(), Icon = s === 'running' ? SpeakerHigh : s === 'error' || s === 'unsupported' ? SpeakerX : SpeakerSlash
  return <button type="button" className={`snd snd-${s}`} aria-label={`${NAME[s]}. Open sound settings`} title="Sound settings" onClick={() => openDialog('sound')}><Icon size={20} /><span>{NAME[s]}</span></button>
}
/** First thing a new visitor meets: one button that starts the sound and proves it with two notes. */
export function SoundGate() {
  const s = useAudio(), narrow = useNarrow(), byKey = useRef(false), [asked, setAsked] = useState(false), [done, setDone] = useState(false), demo = useStore((x) => x.project.name)
  useEffect(() => {
    if (!asked || s !== 'running') return
    if (byKey.current) landOn({ detail: 0 }, '.gate button')
    byKey.current = false
    const t = setTimeout(() => setDone(true), 15000)
    return () => clearTimeout(t)
  }, [asked, s])
  if (done || (!asked && s !== 'off')) return null
  if (s === 'running') return <section className="gate on" aria-label="Sound"><p role="status">Sound is on. You should have heard two notes.</p>
    <button type="button" onClick={() => openDialog('sound')}>I hear nothing</button><button type="button" onClick={(e) => { setDone(true); landOn(e, '.go') }}>I hear it</button></section>
  if (s !== 'off' && s !== 'starting') return null
  return <section className="gate" aria-label="Sound">
    <p>{s === 'starting' ? 'Starting the sound engine' : narrow ? 'Turn on the sound, then play the keys.' : 'Turn on the sound, then play: the letters A to K are keys too.'}</p>
    <button type="button" className="primary" disabled={s === 'starting'} onClick={(e) => { byKey.current = !e.detail; setAsked(true); void host.testSound() }}>Turn on sound</button>
    <button type="button" disabled={s === 'starting'} onClick={(e) => { void play(); landOn(e, '.go') }}>Play “{demo}”</button>
  </section>
}

type Row = [string, string]
function report(): Row[] {
  const c = host.ctx, l = host.life, nav = navigator as Navigator & { audioSession?: { type: string; state?: string } }
  return [
    ['Version', version],
    ['State', `${host.state}${host.error ? `, ${host.error}` : ''}`],
    ['Audio context', c ? `${c.state}, ${c.sampleRate} Hz, clock ${c.currentTime.toFixed(2)} s` : 'none yet'],
    ['Delay', c ? `${Math.round(host.latency * 1000)} ms` : 'unknown'],
    ['Output bus now', db(host.peak())],
    ['Engine reports', String(host.teleCount)],
    ['Engine load', `${Math.round(host.tele[TELE.load] * 100)}% of the time available`],
    ['Volume', `${Math.round(useStore.getState().project.volume * 100)}%`],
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
    <dl className="facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <h3>What happened</h3>
    <ol className="log">{host.life.log.map((x, i) => <li key={i}><b>{(x.at / 1000).toFixed(1)} s</b> {x.text}</li>)}</ol>
    <button type="button" onClick={() => void copy()}>Copy report</button> <span role="status">{copied}</span>
    <p className="help">This stays on your device. Nothing is sent anywhere.</p>
  </details>
}
export function SoundDialog() {
  const s = useAudio(), volume = useStore((x) => x.project.volume), [result, setResult] = useState(''), [busy, setBusy] = useState(false)
  const test = async () => {
    setBusy(true)
    setResult('')
    const top = await host.testSound()
    setBusy(false)
    const text = host.state !== 'running' ? 'The test could not play, because the sound is not running.'
      : top > 0.02 ? `The page sent two notes to your device (${db(top)}). If you heard nothing, your device is muting them.`
      : 'The page produced no signal. Press Start again.'
    setResult(text)
    say(text)
  }
  return <Dialog title="Sound">
    <p className={`state snd-${s}`} role="status"><b>{NAME[s]}.</b> {host.error || MEANS[s]}</p>
    <div className="row">
      {s !== 'running' && s !== 'unsupported' && <button type="button" className="primary" onClick={() => void power()}>Turn on sound</button>}
      {s !== 'unsupported' && <button type="button" className={s === 'running' ? 'primary' : ''} disabled={busy} onClick={() => void test()}>Test sound</button>}
      {s !== 'off' && s !== 'unsupported' && <button type="button" onClick={() => void host.life.restart()}>Start again</button>}
      <button type="button" onClick={panic}>Stop all notes</button>
    </div>
    {result && <p className="result">{result}</p>}
    <Slide label="Volume" value={volume} min={0} max={1} step={0.01} text={`${Math.round(volume * 100)}%`} onChange={(v) => edit('volume', (p) => ({ ...p, volume: v }))} />
    {volume < 0.05 && <p className="result">The volume of this project is almost at zero.</p>}
    <h3>If you hear nothing</h3>
    <ul className="tips">
      <li>Turn up the volume with the buttons on your device while a note plays.</li>
      <li>On an iPhone, switch off silent mode. The page asks to play through it, but older versions of iOS may refuse.</li>
      <li>Check whether the sound goes to headphones or a speaker over Bluetooth.</li>
      <li>End calls and close other apps that use sound, then press Start again.</li>
    </ul>
    <Diagnostics />
  </Dialog>
}
