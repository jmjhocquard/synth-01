/** The instruments of a project: the row in the header, the button that adds one, and the Mixer, which is also the list with everything that can be done to them. */
import { DotsThreeVertical } from '@phosphor-icons/react/dist/csr/DotsThreeVertical'
import { Plus } from '@phosphor-icons/react/dist/csr/Plus'
import type * as React from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { CATEGORIES, PRESETS } from '../content/presets.ts'
import { LETTERS, MAX_PARTS, slotOf } from '../dsp/score.ts'
import { addInstrument, called, deleteInstrument, duplicateInstrument, edit, editPart, moveInstrument, renameInstrument, seat, setFocus, state, useStore } from '../state/store.ts'
import { Glyph } from './Glyph.tsx'
import { Field, Pop, Slide } from './parts.tsx'
import { isNarrow, openDialog, useNarrow } from './ui.ts'
import { showPanel } from './work.ts'

/** Closes the small panel a button lies in. */
export const shut = (e: { currentTarget: HTMLElement }) => e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover()
/** Focus after the list has changed: the panel that was open went with the old one. */
const land = (find: () => Element | null | undefined) => requestAnimationFrame(() => (find() as HTMLElement | null)?.focus({ preventScroll: true }))
const pressed = () => document.querySelector('.parts [aria-pressed="true"]')
const strip = (slot: number) => document.querySelector(`.mixer [data-slot="${slot}"] .icon`) ?? pressed()
/** Opens the library for the chosen instrument, where this layout has it. */
export function chooseSound() {
  if (isNarrow()) return openDialog('presets')
  showPanel('sounds')
  requestAnimationFrame(() => document.getElementById('find')?.focus())
}

/** Why an instrument is not heard, or an empty string. */
export const quietBy = (parts: readonly { mute: boolean; solo: boolean }[], i: number) => (parts[i].mute ? 'Muted' : parts.some((p) => p.solo) && !parts[i].solo ? 'Quiet: another is on solo' : '')

/** A new instrument, with a sound of a family or the plainest one there is. */
function Add({ text }: { text?: string }) {
  const full = useStore((s) => s.project.parts.length >= MAX_PARTS)
  const add = (e: React.MouseEvent<HTMLElement>, family?: string) => {
    const has = new Set(state().project.parts.map((p) => p.name)), all = PRESETS.filter((p) => p.category === family)
    shut(e)
    if (addInstrument(all.find((p) => !has.has(p.name)) ?? all[0])) land(() => (text ? strip(seat()) : pressed()))
  }
  if (full) return null
  return <Pop label="Add instrument" text={text} icon={<Plus size={18} weight="bold" />}>
    <p className="help">It comes last in the list and is chosen at once. It makes no sound until you play it.</p>
    <div className="families">{CATEGORIES.map((c) => <button key={c} type="button" onClick={(e) => add(e, c)}><Glyph name={c} size={22} /> {c}</button>)}</div>
    <button type="button" onClick={(e) => add(e)}>Plain sound, to build your own</button>
  </Pop>
}

/** How much of the names fits: all of them, only that of the chosen one, or letters alone. */
type Fit = 'all' | 'one' | 'none'
const LETTER = 44
/** Which instrument is played, recorded and edited, with a light for each one that sounds. */
export function Parts() {
  const project = useStore((s) => s.project), { parts } = project, focus = useStore((s) => s.focus), narrow = useNarrow(), n = parts.length
  const box = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null), [fit, setFit] = useState<Fit>('all')
  useLayoutEffect(() => {
    const el = box.current!, see = () => {
      const room = el.clientWidth - (n < MAX_PARTS ? LETTER : 0)
      setFit(room >= n * (narrow ? 74 : 112) ? 'all' : room >= n * LETTER + (narrow ? 50 : 90) ? 'one' : 'none')
    }
    see()
    const ro = new ResizeObserver(see)
    ro.observe(el)
    return () => ro.disconnect()
  }, [n, narrow])
  // biome-ignore lint/correctness/useExhaustiveDependencies: each of them can move the chosen one out of sight
  useLayoutEffect(() => {
    const el = list.current!, b = el.children[focus] as HTMLElement | undefined
    if (b && (b.offsetLeft < el.scrollLeft || b.offsetLeft + b.offsetWidth > el.scrollLeft + el.clientWidth)) el.scrollLeft = b.offsetLeft - (el.clientWidth - b.offsetWidth) / 2
  }, [focus, fit, n])
  useEffect(() => host.onTele(() => { for (const [i, b] of [...list.current!.children].entries()) (b as HTMLElement).style.setProperty('--v', String(Math.min(1, Math.sqrt(host.tele[TELE.parts + i]) * 1.4))) }), [])
  return <div className={`parts fit-${fit}`} ref={box} role="group" aria-label="Instruments">
    <div className="parts-list" ref={list}>{parts.map((p, i) => {
      const quiet = quietBy(parts, i), on = i === focus
      return <button key={slotOf(project, i)} type="button" className={`part${quiet ? ' muted' : ''}`} aria-pressed={on} title={`${called(p)}${on ? '. Plays and records' : ''}${quiet ? `. ${quiet}` : ''} (${i + 1})`} onClick={() => setFocus(i)}>
        <b><span className="sr">Instrument </span>{LETTERS[i]}<span className="sr">, </span></b><span className="part-name">{called(p)}</span>{(on || quiet) && <span className="sr">{on ? ', plays and records' : ''}{quiet ? `, ${quiet.toLowerCase()}` : ''}</span>}<i /></button>
    })}</div>
    <Add />
  </div>
}

/** The peak that leaves an instrument or the whole mix, from -54 dB to full scale. It falls slowly; the number is the highest of the last two seconds. */
function Level({ at: index, name }: { /** The place in the report of the audio thread; without one, the output. */ at?: number; name: string }) {
  const bar = useRef<HTMLElement>(null), text = useRef<HTMLElement>(null)
  useEffect(() => {
    let shown = 0, top = 0, since = 0
    return host.onTele(() => {
      const t = host.tele, v = index === undefined ? Math.max(t[TELE.peakL], t[TELE.peakR]) : t[index], now = performance.now()
      shown = Math.max(v, shown * 0.9)
      if (v >= top || now - since > 2000) { top = v; since = now }
      const db = 20 * Math.log10(top + 1e-9), at = (x: number) => Math.max(0, Math.min(1, (20 * Math.log10(x + 1e-9) + 54) / 54))
      bar.current?.style.setProperty('transform', `scaleX(${at(shown).toFixed(3)})`)
      bar.current?.classList.toggle('hot', at(shown) > 0.95)
      const say = db < -54 ? 'silent' : `${db.toFixed(0)} dB`
      if (text.current && text.current.textContent !== say) text.current.textContent = say
    })
  }, [index])
  return <p className="level"><span className="sr">{name}: </span><span className="level-bar"><i ref={bar} /></span><b ref={text}>silent</b></p>
}
/** What leaves SYNTH-01, and how hard its limiter works. */
function Output() {
  const volume = useStore((s) => s.project.volume), hold = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    let low = 1
    return host.onTele(() => {
      low = Math.min(host.tele[TELE.reduction] || 1, low + (1 - low) * 0.04)
      const db = -20 * Math.log10(low), t = db > 0.4 ? `The limiter takes off ${db.toFixed(0) === '0' ? 'less than 1' : db.toFixed(0)} dB` : 'The limiter is at rest'
      if (hold.current && hold.current.textContent !== t) hold.current.textContent = t
    })
  }, [])
  return <fieldset className="output"><legend>Whole mix</legend><b>Whole mix</b>
    <Slide label="Output volume" value={volume} min={0} max={1} step={0.01} def={0.8} text={`${Math.round(volume * 100)}%`} onChange={(v) => edit('volume', (p) => ({ ...p, volume: v }))} />
    <Level name="Level of the output" /><p className="help" ref={hold}>The limiter is at rest</p></fieldset>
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
function Strip({ i }: { i: number }) {
  const parts = useStore((s) => s.project.parts), on = useStore((s) => s.focus === i), p = parts[i]
  return <fieldset className={on ? 'inst on' : 'inst'} data-slot={seat(i)}>
    <legend>{`Instrument ${LETTERS[i]}`}</legend>
    <div className="inst-top">
      <button type="button" className="part-pick" aria-pressed={on} title={on ? undefined : 'Play and record this one'} onClick={() => setFocus(i)}><b>{LETTERS[i]}</b><span>{called(p)}</span></button>
      <Actions i={i} />
    </div>
    <p className="inst-state">{[on && 'Plays and records', quietBy(parts, i)].filter(Boolean).join('. ') || (p.label ? p.name : '')}</p>
    <Slide label="Level" value={p.level} min={0} max={1} step={0.01} def={0.8} text={`${Math.round(p.level * 100)}%`} onChange={(level) => editPart('level', (x) => ({ ...x, level }), i)} />
    <Slide label="Pan" value={p.pan} min={-1} max={1} step={0.02} def={0} text={Math.abs(p.pan) < 0.01 ? 'Centre' : `${Math.round(Math.abs(p.pan) * 100)}% ${p.pan < 0 ? 'left' : 'right'}`} onChange={(pan) => editPart('pan', (x) => ({ ...x, pan }), i)} />
    <div className="inst-foot">
      <button type="button" aria-pressed={p.mute} onClick={() => editPart('', (x) => ({ ...x, mute: !x.mute }), i)}>Mute</button>
      <button type="button" aria-pressed={p.solo} onClick={() => editPart('', (x) => ({ ...x, solo: !x.solo }), i)}>Solo</button>
      <Level at={TELE.parts + i} name={`Level of instrument ${LETTERS[i]}`} />
    </div>
  </fieldset>
}
export function Mixer() {
  const project = useStore((s) => s.project), n = project.parts.length
  return <div className="mixer" role="group" aria-label="Mixer">
    {project.parts.map((_, i) => <Strip key={slotOf(project, i)} i={i} />)}
    <Output />
    <div className="mixer-foot"><Add text="Add instrument" /><span className="help">{n === MAX_PARTS ? `All ${MAX_PARTS} instruments are in use.` : `${n} of ${MAX_PARTS}`}</span></div>
  </div>
}
