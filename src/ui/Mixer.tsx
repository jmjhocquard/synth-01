/** The Mixer: one strip for each instrument, as on a desk, and the whole mix at the end. It is also the list with everything that can be done to them. */
import type * as React from 'react'
import { type RefObject, useEffect, useRef } from 'react'
import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { LETTERS, MAX_PARTS, slotOf } from '../dsp/score.ts'
import { called, deleteInstrument, duplicateInstrument, edit, editPart, endGesture, moveInstrument, renameInstrument, say, seat, setFocus, useStore } from '../state/store.ts'
import { Fader } from './Fader.tsx'
import { Add, chooseSound, land, quietBy, shut, strip } from './Instruments.tsx'
import { Dial } from './Knob.tsx'
import { Field, Pop } from './parts.tsx'
import { DotsThreeVertical } from './signs.tsx'

/** Full scale is at the top of the ladder, and its foot is this far below. */
const FLOOR = 54
/** The peak that leaves an instrument, or both sides of the whole mix, on ladders of lamps. They fall slowly; the number is the highest of the last two seconds. */
function Level({ at: places, name }: { /** The places in the report of the audio thread. */ at: readonly number[]; name: string }) {
  const bars = useRef<HTMLSpanElement>(null), text = useRef<HTMLElement>(null), key = places.join()
  useEffect(() => {
    const own = key.split(',').map(Number), shown = own.map(() => 0)
    let top = 0, since = 0
    return host.onTele(() => {
      const t = host.tele, now = performance.now(), v = Math.max(...own.map((k) => t[k]))
      for (const [i, k] of own.entries()) {
        shown[i] = Math.max(t[k], shown[i] * 0.9)
        const db = 20 * Math.log10(shown[i] + 1e-9)
        // What lies over the lamps goes up and lets them be seen.
        ;(bars.current?.children[i]?.firstElementChild as HTMLElement | null)?.style.setProperty('transform', `scaleY(${(1 - Math.max(0, Math.min(1, db / FLOOR + 1))).toFixed(3)})`)
      }
      if (v >= top || now - since > 2000) { top = v; since = now }
      const db = 20 * Math.log10(top + 1e-9), say = db < -FLOOR ? 'silent' : `${db.toFixed(0)} dB`
      if (text.current && text.current.textContent !== say) text.current.textContent = say
    })
  }, [key])
  return <p className="level"><span className="sr">{name}: </span><span className="level-bars" ref={bars}>{places.map((k) => <span key={k} className="level-bar"><i /></span>)}</span><span className="level-marks" aria-hidden="true">{[0, 12, 24, 36, 48].map((n) => <i key={n} style={{ top: `${(n / FLOOR) * 100}%` }}>{n}</i>)}</span><b ref={text}>silent</b></p>
}
/** Says in words how hard the limiter works. */
function useLimiter(hold: RefObject<HTMLParagraphElement | null>) {
  useEffect(() => {
    let low = 1
    return host.onTele(() => {
      low = Math.min(host.tele[TELE.reduction] || 1, low + (1 - low) * 0.04)
      const db = -20 * Math.log10(low), t = db > 0.4 ? `The limiter takes off ${db.toFixed(0) === '0' ? 'less than 1' : db.toFixed(0)} dB` : 'The limiter is at rest'
      if (hold.current && hold.current.textContent !== t) hold.current.textContent = t
    })
  }, [hold])
}
/** What leaves SYNTH-01. */
function Output({ full }: { /** There is no room for another instrument. */ full: boolean }) {
  const volume = useStore((s) => s.project.volume), hold = useRef<HTMLParagraphElement>(null), text = `${Math.round(volume * 100)}%`
  useLimiter(hold)
  return <fieldset className="output graphite"><legend>Whole mix</legend>
    <div className="inst-in">
      <div className="inst-top"><b className="whole">Whole mix</b></div>
      <div className="inst-level"><Fader master name="Output volume" value={volume} text={text} def={0.8} onChange={(v) => edit('volume', (p) => ({ ...p, volume: v }))} /><output>{text}</output><Level at={[TELE.peakL, TELE.peakR]} name="Level of the output" /></div>
      <p className="help limiter" ref={hold}>The limiter is at rest</p>
      {full && <p className="help">All {MAX_PARTS} instruments are in use.</p>}
    </div></fieldset>
}
/** Everything that can be done to one instrument, without dragging. */
function Actions({ i }: { i: number }) {
  const p = useStore((s) => s.project.parts[i]), n = useStore((s) => s.project.parts.length), slot = seat(i)
  const act = (e: React.MouseEvent<HTMLElement>, f: () => unknown, to: () => Element | null | undefined = () => strip(slot)) => { shut(e); f(); land(to) }
  return <Pop label={`Instrument ${LETTERS[i]}, actions`} icon={<DotsThreeVertical size={20} weight="bold" />}>
    <Field label="Name">{(id) => <input id={id} key={p.label ?? ''} defaultValue={p.label ?? ''} placeholder={p.name} maxLength={40} autoComplete="off" onBlur={(e) => renameInstrument(i, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { /* Or the button that gets the focus back would be pressed by the same key. */ e.preventDefault(); renameInstrument(i, e.currentTarget.value); shut(e) } }} />}</Field>
    <p className="help">{p.label ? `Its sound is ${p.name}.` : 'Without a name of your own it is called after its sound.'}</p>
    <div className="panel-menu">
      <button type="button" onClick={(e) => { shut(e); setFocus(i); chooseSound() }}>Choose another sound</button>
      <button type="button" disabled={n >= MAX_PARTS} onClick={(e) => act(e, () => duplicateInstrument(i), () => strip(seat()))}>Duplicate with its patterns</button>
      <button type="button" disabled={i === 0} onClick={(e) => act(e, () => moveInstrument(i, -1))}>Move earlier</button>
      <button type="button" disabled={i === n - 1} onClick={(e) => act(e, () => moveInstrument(i, 1))}>Move later</button>
      <button type="button" disabled={n === 1} onClick={(e) => act(e, () => deleteInstrument(i), () => strip(seat(Math.min(i, n - 2))))}>Delete instrument</button>
    </div>
    {n === 1 && <p className="help">A project keeps at least one instrument.</p>}
  </Pop>
}
const panText = (pan: number) => (Math.abs(pan) < 0.01 ? 'Centre' : `${Math.round(Math.abs(pan) * 100)}% ${pan < 0 ? 'left' : 'right'}`)
/** "20 left", "30% right", "-20" or "centre" as they are typed. */
const readPan = (t: string) => { const n = Number.parseFloat(t.replace(',', '.').replace('\u2212', '-')); return /^\s*c/i.test(t) ? 0 : Number.isFinite(n) ? Math.max(-1, Math.min(1, (/l/i.test(t) ? -Math.abs(n) : n) / 100)) : null }
function Strip({ i }: { i: number }) {
  const parts = useStore((s) => s.project.parts), on = useStore((s) => s.focus === i), p = parts[i], quiet = quietBy(parts, i), level = `${Math.round(p.level * 100)}%`
  const pan = (v: number) => editPart('pan', (x) => ({ ...x, pan: Math.round(v * 1000) / 1000 }), i)
  return <fieldset className={`inst${on ? ' on' : ''}${quiet ? ' quiet' : ''}`} data-slot={seat(i)}>
    <legend>{`Instrument ${LETTERS[i]}`}</legend>
    <div className="inst-in">
      <div className="inst-top">
        <button type="button" className="part-pick" aria-pressed={on} title={on ? called(p) : `${called(p)}. Play and record this one`} onClick={() => setFocus(i)}><b>{LETTERS[i]}</b><span>{called(p)}</span></button>
        <Actions i={i} />
      </div>
      <p className="inst-state">{[on && 'Plays and records', quiet].filter(Boolean).join('. ') || (p.label ? p.name : '')}</p>
      <div className="inst-level"><Fader name="Level" value={p.level} text={level} def={0.8} onChange={(v) => editPart('level', (x) => ({ ...x, level: v }), i)} /><output>{level}</output><Level at={[TELE.parts + i]} name={`Level of instrument ${LETTERS[i]}`} /></div>
      <div className="inst-keys">
        <Dial name="Pan" norm={(p.pan + 1) / 2} zero={0.5} home={0.5} size="s" text={panText(p.pan)} range="from 100% left to 100% right" onNorm={(n) => pan(n * 2 - 1)}
          onReset={() => { endGesture(); pan(0); endGesture(); say('Pan back to the centre') }} onType={(t) => { const v = readPan(t); if (v === null) return false; endGesture(); pan(v); endGesture(); return true }} />
        <button type="button" aria-pressed={p.mute} onClick={() => editPart('', (x) => ({ ...x, mute: !x.mute }), i)}>Mute</button>
        <button type="button" aria-pressed={p.solo} onClick={() => editPart('', (x) => ({ ...x, solo: !x.solo }), i)}>Solo</button>
      </div>
    </div>
  </fieldset>
}
export function Mixer() {
  const project = useStore((s) => s.project), n = project.parts.length
  return <div className="mixer" role="group" aria-label="Mixer">
    {project.parts.map((_, i) => <Strip key={slotOf(project, i)} i={i} />)}
    {n < MAX_PARTS && <div className="mixer-free"><Add text="Add instrument" /><span className="help">{n} of {MAX_PARTS}</span></div>}
    <Output full={n === MAX_PARTS} />
  </div>
}
