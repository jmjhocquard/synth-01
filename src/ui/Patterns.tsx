/** The patterns of the chosen instrument: which plays, which is open, which waits for its bar and which is empty, and what can be done to them. */
import type * as React from 'react'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { MAX_PATTERNS } from '../project/schema.ts'
import { type Launch, launch } from '../state/engine.ts'
import { addPattern, called, choosePattern, deletePattern, duplicatePattern, edit, editPart, editPattern, endGesture, gone, movePattern, patternName, renamePattern, seat, setPatternLength, state, useStore } from '../state/store.ts'
import { LETTERS, METERS, type Pattern } from '../dsp/score.ts'
import { quietBy, shut } from './Instruments.tsx'
import { keepRows, nowPlaying, usePart } from './Roll.tsx'
import { Field, Pop, Slide } from './parts.tsx'
import { refocus, setUi, useUi } from './ui.ts'
import { DotsThreeVertical, Plus } from './signs.tsx'

/** The pattern that sounds now, or -1. In a song it is often another one than the open one. */
function usePlaying(): number {
  const [now, setNow] = useState(-1)
  useEffect(() => {
    const read = () => setNow(nowPlaying()?.pattern ?? -1), off = host.onTele(read), stop = useStore.subscribe((s) => s.playing, read)
    return () => { off(); stop() }
  }, [])
  return now
}
/** The notes of a pattern in small, as often as it goes round in so many steps. One path, so that a long song stays light. */
export const Tune = memo(function Tune({ pattern: p, steps = p.length }: { pattern: Pattern; steps?: number }) {
  const [d, high] = useMemo(() => {
    const in_ = p.notes.filter((n) => n.start < p.length), lo = Math.min(...in_.map((n) => n.pitch)), hi = Math.max(...in_.map((n) => n.pitch), lo + 7)
    let d = ''
    if (in_.length) for (let from = 0; from < steps; from += p.length) for (const n of in_) { const x = from + n.start, w = Math.min(Math.max(0.5, n.length - 0.15), steps - x); if (w > 0) d += `M${x.toFixed(2)} ${hi - n.pitch + 0.12}h${w.toFixed(2)}v.76h-${w.toFixed(2)}z` }
    return [d, in_.length ? hi - lo + 1 : 1]
  }, [p.notes, p.length, steps])
  return d ? <svg className="tune" viewBox={`0 0 ${steps} ${high}`} preserveAspectRatio="none" aria-hidden="true"><path d={d} /></svg> : null
})
/**
 * The patterns by number. What each one does is said by a sign and in words, not by colour alone: a triangle plays, dots wait, a ring is empty.
 * `pads`: large, to be hit while playing, with the notes of each.
 */
function Choice({ label, count, onPick, box, pads }: { label: string; count: number; onPick: (i: number) => void; box?: React.Ref<HTMLDivElement>; pads?: boolean }) {
  const p = usePart(), now = usePlaying(), wait = useStore((s) => s.cue[seat(s.focus)]?.pattern ?? -1)
  return <div className={pads ? 'pats pat-pads' : 'pats seg'} ref={box} role="group" aria-label={label}>{Array.from({ length: count }, (_, i) => {
    const q = p.patterns[i], empty = !q?.notes.length, open = i === p.active, says = [`Pattern ${i + 1}`, q?.name, !q ? 'not in this instrument' : empty && 'empty', i === wait && 'waiting'].filter(Boolean).join(', ')
    return <button key={i} type="button" aria-pressed={open} aria-current={i === now} className={`pat${empty ? ' empty' : ''}${i === wait ? ' waits' : ''}`} aria-label={says} title={i === now ? `${says}, playing` : says} onClick={() => onPick(i)}><b>{i + 1}</b><i aria-hidden="true" />{q?.name && (pads || open) && <small>{q.name}</small>}{pads && q && <Tune pattern={q} />}</button>
  })}</div>
}
/** Says in words what the signs mean, as far as there is something to say. */
function Now({ quiet }: { /** The signs are enough for the eye. */ quiet?: boolean }) {
  const p = usePart(), now = usePlaying(), wait = useStore((s) => s.cue[seat(s.focus)]?.pattern ?? -1)
  return <p className={quiet ? 'sr pat-now' : 'pat-now'}>{[now >= 0 && `Playing: ${patternName(p, now)}`, wait >= 0 && `Waiting: ${patternName(p, wait)}`, now >= 0 && now !== p.active && `Open: ${patternName(p, p.active)}`].filter(Boolean).join('. ')}</p>
}
/** Everything about the open pattern that is not a note: its name, how long it is, how it swings, its place in the list, and what empties it. */
function Settings({ by }: { /** What gets the focus back. */ by: React.RefObject<HTMLElement | null> }) {
  const p = usePart(), at = p.active, cur = p.patterns[at], n = p.patterns.length, full = n >= MAX_PATTERNS, name = patternName(p, at), swing = useStore((s) => s.project.swing), { bar } = METERS[useStore((s) => s.project.meter ?? '4/4')]
  const act = (e: React.MouseEvent<HTMLElement>, f: () => unknown) => { shut(e); f(); refocus(by.current, '.pat-more button', 0) }
  return <>
    <Field label="Name">{(id) => <input id={id} key={`${at}${cur.name ?? ''}`} defaultValue={cur.name ?? ''} placeholder={`Pattern ${at + 1}`} maxLength={40} autoComplete="off" onBlur={(e) => renamePattern(e.target.value, at)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); renamePattern(e.currentTarget.value, at); shut(e) } }} />}</Field>
    <Field label="Steps">{(id) => <select id={id} value={cur.length} onChange={(e) => { endGesture(); setPatternLength(Number(e.target.value)) }}>
      {[...new Set([4, 6, 8, 12, 16, 24, 32, 48, 64, bar, bar * 2, bar * 3, bar * 4, cur.length])].filter((k) => k <= 64).sort((a, b) => a - b).map((k) => <option key={k}>{k}</option>)}
    </select>}</Field>
    <Slide label="Swing" value={swing} min={0.5} max={0.75} step={0.01} def={0.5} text={`${Math.round(swing * 100)}%`} onChange={(v) => edit('swing', (x) => ({ ...x, swing: v }))} />
    <div className="panel-menu">
      <button type="button" disabled={full} onClick={(e) => act(e, () => duplicatePattern(at))}>Duplicate</button>
      <button type="button" disabled={at === 0} onClick={(e) => act(e, () => movePattern(at, -1))}>Move earlier</button>
      <button type="button" disabled={at === n - 1} onClick={(e) => act(e, () => movePattern(at, 1))}>Move later</button>
      <button type="button" disabled={!cur.notes.length && !cur.lanes.length} title={cur.lanes.length ? 'Takes away the notes and the automation of this pattern' : 'Takes away the notes of this pattern'} onClick={(e) => act(e, () => { keepRows(p); endGesture(); editPattern('', (x) => ({ ...x, notes: [], lanes: [] })); gone(`${name} cleared${!cur.lanes.length ? '.' : cur.notes.length ? ', notes and automation.' : ', automation.'}`) })}>Clear</button>
      <button type="button" disabled={n === 1} onClick={(e) => act(e, () => deletePattern(at))}>Delete {name}</button>
    </div>
    {full && <p className="help">All {MAX_PATTERNS} patterns are in use.</p>}
  </>
}
const AddPattern = ({ box, text }: { box: React.RefObject<HTMLElement | null>; text?: boolean }) => <button type="button" className={text ? undefined : 'icon'} aria-label={text ? undefined : 'Add pattern'} title="Add an empty pattern" onClick={(e) => { shut(e); addPattern(); if (part().patterns.length >= MAX_PATTERNS) refocus(box.current, '.pats button', MAX_PATTERNS) }}><Plus size={18} weight="bold" />{text && 'Add pattern'}</button>
/** Which pattern is written. A press opens one at once. `folded`: on a phone the whole choice lies behind the name of the open one. */
export function PatternBar({ folded }: { folded?: boolean }) {
  const p = usePart(), n = p.patterns.length, box = useRef<HTMLDivElement>(null)
  // The open one is in sight, however many there are.
  useEffect(() => { const r = box.current?.querySelector<HTMLElement>('.seg'), b = r?.children[p.active] as HTMLElement | undefined; if (r && b && (b.offsetLeft < r.scrollLeft || b.offsetLeft + b.offsetWidth > r.scrollLeft + r.clientWidth)) r.scrollLeft = b.offsetLeft - (r.clientWidth - b.offsetWidth) / 2 }, [p.active])
  return <div className="pattern-bar" ref={box} role="group" aria-label="Pattern">
    {folded ? <div className="pat-more"><Pop label="Patterns" text={`Pattern ${p.active + 1}`}><Choice label="Patterns" count={n} pads onPick={(i) => { choosePattern(i); box.current?.querySelector<HTMLElement>(':popover-open')?.hidePopover() }} />{n < MAX_PATTERNS && <AddPattern box={box} text />}<Settings by={box} /></Pop></div>
      : <><Choice label="Patterns" count={n} onPick={choosePattern} />{n < MAX_PATTERNS && <AddPattern box={box} />}<div className="pat-more"><Pop label={`Pattern ${p.active + 1}, actions`} icon={<DotsThreeVertical size={20} weight="bold" />}><Settings by={box} /></Pop></div></>}
    <Now quiet />
  </div>
}
const part = () => state().project.parts[state().focus]
const WHEN: [Launch, string][] = [['bar', 'Next bar'], ['top', 'From its first step'], ['now', 'At once']]
/** Mute and solo of every instrument, without leaving the patterns. */
function Hush() {
  const parts = useStore((s) => s.project.parts), quiet = parts.filter((_, i) => quietBy(parts, i)).length
  return <Pop label="Mute and solo" text={<span>Mute<span className="rest"> and solo</span>{quiet ? <><span className="rest">, </span> {quiet}<span className="rest"> quiet</span></> : null}</span>}><div className="hush">{parts.map((p, i) => <div key={seat(i)} role="group" aria-label={`Instrument ${LETTERS[i]}, ${called(p)}`}>
    <b aria-hidden="true">{LETTERS[i]}</b><span>{called(p)}</span>
    <button type="button" className="ms" aria-label="Mute" title="Mute" aria-pressed={p.mute} onClick={() => editPart('', (x) => ({ ...x, mute: !x.mute }), i)}>M</button><button type="button" className="ms" aria-label="Solo" title="Solo" aria-pressed={p.solo} onClick={() => editPart('', (x) => ({ ...x, solo: !x.solo }), i)}>S</button>
  </div>)}</div></Pop>
}
/** Other patterns while the music plays: pads under the hand, and below them when they begin and for whom. */
export function Launcher() {
  const parts = useStore((s) => s.project.parts), n = usePart().patterns.length, song = useStore((s) => s.project.mode === 'song'), when = useUi((u) => u.launch), all = useUi((u) => u.launchAll) && parts.length > 1
  if (song) return <div className="launch"><p className="help">The song chooses the patterns, scene by scene.</p>
    <div className="launch-set"><button type="button" onClick={(e) => { edit('', (x) => ({ ...x, mode: 'pattern' })); refocus(e.currentTarget.closest('.quick'), '.pats button', 0) }}>Choose them by hand</button>{parts.length > 1 && <Hush />}</div></div>
  const count = all ? Math.max(...parts.map((p) => p.patterns.length)) : n
  return <div className="launch">
    {/* With all instruments, one that has no such pattern goes on with its own. */}
    <Choice label="Patterns" count={count} pads onPick={(i) => launch(i, when, all ? [...parts.keys()].filter((k) => parts[k].patterns[i]) : undefined)} />
    <Now />
    {n === 1 && !all ? <p className="help">There is one pattern. <button type="button" className="in-line" onClick={(e) => { duplicatePattern(); refocus(e.currentTarget.closest('.quick'), '.pats button', 1) }}>Duplicate it</button> and change the copy, then switch between them while they play.</p> : null}
    <div className="launch-set"><Field label="Change">{(id) => <select id={id} value={when} onChange={(e) => setUi({ launch: e.target.value as Launch })}>{WHEN.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Field>
      {parts.length > 1 && <div className="toggle"><label htmlFor="launch-all">All<span className="rest"> instruments</span></label><input id="launch-all" type="checkbox" role="switch" checked={all} onChange={(e) => setUi({ launchAll: e.target.checked })} /></div>}
      {parts.length > 1 && <Hush />}</div>
  </div>
}
