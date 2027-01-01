/** The patterns of the chosen instrument: which plays, which is open, which waits for its bar and which is empty, and what can be done to them. */
import type * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { MAX_PATTERNS } from '../project/schema.ts'
import { type Launch, launch } from '../state/engine.ts'
import { addPattern, called, choosePattern, deletePattern, duplicatePattern, edit, editPart, movePattern, patternName, renamePattern, seat, state, useStore } from '../state/store.ts'
import { LETTERS } from '../dsp/score.ts'
import { quietBy, shut } from './Instruments.tsx'
import { nowPlaying, usePart } from './Roll.tsx'
import { Field, Pop } from './parts.tsx'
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
/** Numbered buttons that say what each pattern does by a sign and in words, not by colour alone: a triangle plays, dots wait, a filled button is open, a hollow one is empty. */
function Choice({ label, count, onPick, box }: { label: string; count: number; onPick: (i: number) => void; box?: React.Ref<HTMLDivElement> }) {
  const p = usePart(), now = usePlaying(), wait = useStore((s) => s.cue[seat(s.focus)]?.pattern ?? -1)
  return <div className="pats seg wrap" ref={box} role="group" aria-label={label}>{Array.from({ length: count }, (_, i) => {
    const q = p.patterns[i], empty = !q?.notes.length, says = [`Pattern ${i + 1}`, q?.name, !q ? 'not in this instrument' : empty && 'empty', i === wait && 'waiting'].filter(Boolean).join(', ')
    return <button key={i} type="button" aria-pressed={i === p.active} aria-current={i === now} className={`pat${empty ? ' empty' : ''}${i === wait ? ' waits' : ''}`} aria-label={says} title={i === now ? `${says}, playing` : says} onClick={() => onPick(i)}><i aria-hidden="true" />{i + 1}{q?.name && <small>{q.name}</small>}</button>
  })}</div>
}
/** Says in words what the signs mean, as far as there is something to say. */
export function Now() {
  const p = usePart(), now = usePlaying(), wait = useStore((s) => s.cue[seat(s.focus)]?.pattern ?? -1)
  return <p className="help pat-now">{[now >= 0 && `Playing: ${patternName(p, now)}`, wait >= 0 && `Waiting: ${patternName(p, wait)}`, now >= 0 && now !== p.active && `Open: ${patternName(p, p.active)}`].filter(Boolean).join('. ')}</p>
}
function Actions() {
  const p = usePart(), at = p.active, n = p.patterns.length, full = n >= MAX_PATTERNS, name = patternName(p, at), by = useRef<HTMLDivElement>(null)
  const act = (e: React.MouseEvent<HTMLElement>, f: () => unknown) => { shut(e); f(); refocus(by.current, 'button', 0) }
  return <div className="pat-more" ref={by}><Pop label={`Pattern ${at + 1}, actions`} icon={<DotsThreeVertical size={20} weight="bold" />}>
    <Field label="Name">{(id) => <input id={id} key={`${at}${p.patterns[at].name ?? ''}`} defaultValue={p.patterns[at].name ?? ''} placeholder={`Pattern ${at + 1}`} maxLength={40} autoComplete="off" onBlur={(e) => renamePattern(e.target.value, at)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); renamePattern(e.currentTarget.value, at); shut(e) } }} />}</Field>
    <div className="panel-menu">
      <button type="button" disabled={full} onClick={(e) => act(e, () => duplicatePattern(at))}>Duplicate</button>
      <button type="button" disabled={at === 0} onClick={(e) => act(e, () => movePattern(at, -1))}>Move earlier</button>
      <button type="button" disabled={at === n - 1} onClick={(e) => act(e, () => movePattern(at, 1))}>Move later</button>
      <button type="button" disabled={n === 1} onClick={(e) => act(e, () => deletePattern(at))}>Delete {name}</button>
    </div>
    <p className="help">{full ? `All ${MAX_PATTERNS} patterns are in use.` : 'Scenes go on playing the same pattern when it moves. A scene whose pattern is deleted rests.'}</p>
  </Pop></div>
}
/** The patterns above the editors of Sequence. A press opens one at once. */
export function PatternChoice() {
  const n = usePart().patterns.length, box = useRef<HTMLDivElement>(null)
  return <>
    <Choice label="Patterns" count={n} box={box} onPick={choosePattern} />
    {n < MAX_PATTERNS && <button type="button" className="icon" aria-label="Add pattern" title="Add an empty pattern" onClick={() => { addPattern(); if (part().patterns.length >= MAX_PATTERNS) refocus(box.current, 'button', MAX_PATTERNS) }}><Plus size={18} weight="bold" /></button>}
    <Actions />
  </>
}
const part = () => state().project.parts[state().focus]
const WHEN: [Launch, string][] = [['bar', 'With the next bar'], ['top', 'From its first step'], ['now', 'At once']]
/** Other patterns while the song plays, without leaving the instrument. */
function Hush() {
  const parts = useStore((s) => s.project.parts), quiet = parts.filter((_, i) => quietBy(parts, i)).length
  return <Pop label="Mute and solo" text={quiet ? `Mute and solo, ${quiet} quiet` : 'Mute and solo'}><div className="hush">{parts.map((p, i) => <div key={seat(i)} role="group" aria-label={`Instrument ${LETTERS[i]}, ${called(p)}`}>
    <b aria-hidden="true">{LETTERS[i]}</b><span>{called(p)}</span>
    <button type="button" aria-pressed={p.mute} onClick={() => editPart('', (x) => ({ ...x, mute: !x.mute }), i)}>Mute</button><button type="button" aria-pressed={p.solo} onClick={() => editPart('', (x) => ({ ...x, solo: !x.solo }), i)}>Solo</button>
  </div>)}</div></Pop>
}
export function Launcher() {
  const parts = useStore((s) => s.project.parts), n = usePart().patterns.length, song = useStore((s) => s.project.mode === 'song'), when = useUi((u) => u.launch), all = useUi((u) => u.launchAll) && parts.length > 1
  if (song) return <div className="snaps"><p className="help">The song chooses the patterns, scene by scene.</p>
    <div className="launch-row"><button type="button" onClick={(e) => { edit('', (x) => ({ ...x, mode: 'pattern' })); refocus(e.currentTarget.closest('.quick'), '.pats button', 0) }}>Choose them by hand</button>{parts.length > 1 && <Hush />}</div></div>
  const count = all ? Math.max(...parts.map((p) => p.patterns.length)) : n
  return <div className="snaps launcher">
    {/* With all instruments, one that has no such pattern goes on with its own. */}
    <Choice label="Patterns" count={count} onPick={(i) => launch(i, when, all ? [...parts.keys()].filter((k) => parts[k].patterns[i]) : undefined)} />
    {n === 1 && !all ? <p className="help">There is one pattern. <button type="button" onClick={(e) => { duplicatePattern(); refocus(e.currentTarget.closest('.quick'), '.pats button', 1) }}>Duplicate it</button> and change the copy, then switch between them while they play.</p> : null}
    {(parts.length > 1 || n > 1 || all) && <div className="launch-row"><Now />{parts.length > 1 && <Hush />}</div>}
    <div className="launch-row"><Field label="Change">{(id) => <select id={id} value={when} onChange={(e) => setUi({ launch: e.target.value as Launch })}>{WHEN.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}</Field>
      {parts.length > 1 && <div className="toggle"><label htmlFor="launch-all">All instruments</label><input id="launch-all" type="checkbox" role="switch" checked={all} onChange={(e) => setUi({ launchAll: e.target.checked })} /></div>}</div>
  </div>
}
