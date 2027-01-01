import type * as React from 'react'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { LETTERS, METERS, type Scene } from '../dsp/score.ts'
import { DRUMS, isKit } from '../music/kit.ts'
import { cellOf } from '../music/phrase.ts'
import { SCALES, inScale, isScale, noteName, noteSpoken } from '../music/theory.ts'
import { moduleById, mustParam } from '../spec/instrument.ts'
import { formatValue, fromNorm, toNorm } from '../spec/values.ts'
import { AUTOMATABLE as PARAMS, addNote, called, changeNotes, edit, editPattern, endGesture, gone, openPlace, patternName, removeNotes, say, setLane, setPatternLength, setState, state, useStore } from '../state/store.ts'
import { play } from '../state/engine.ts'
import { glide } from './graphs.ts'
import { toTop } from './Header.tsx'
import { Mixer } from './Mixer.tsx'
import { Now, PatternChoice } from './Patterns.tsx'
import { Field, Slide } from './parts.tsx'
import { KeyAndScale } from './Perform.tsx'
import { FollowButton, Ideas, NoteEdit, PhraseTools, PianoRoll, hear, patternHead, select, useFollow, useHead, usePart, useSel } from './Roll.tsx'
import { refocus, setUi, useNarrow, usePhone, useFewSteps, useUi } from './ui.ts'
import { ArrowDown, ArrowUp, CaretLeft, CaretRight, Copy, Play, Plus, Trash } from './signs.tsx'

function PatternBar({ slim }: { /** On a phone the rest of it comes after the notes, which are what the view is for. */ slim?: boolean }) {
  return <div className="bar pattern-bar" role="group" aria-label="Pattern">
    <span className="bar-name" aria-hidden="true">Pattern</span>
    <PatternChoice />
    <Now />
    {!slim && <PatternRest />}
  </div>
}
/** How long the open pattern is, how it swings, and what empties it. */
function PatternRest() {
  const p = usePart(), cur = p.patterns[p.active], swing = useStore((s) => s.project.swing)
  const { bar } = METERS[useStore((s) => s.project.meter ?? '4/4')]
  return <>
    <Field label="Steps">{(id) => <select id={id} value={cur.length} onChange={(e) => { endGesture(); setPatternLength(Number(e.target.value)) }}>
      {[...new Set([4, 6, 8, 12, 16, 24, 32, 48, 64, bar, bar * 2, bar * 3, bar * 4, cur.length])].filter((n) => n <= 64).sort((a, b) => a - b).map((n) => <option key={n}>{n}</option>)}
    </select>}</Field>
    <button type="button" disabled={!cur.notes.length && !cur.lanes.length} title={cur.lanes.length ? 'Takes away the notes and the automation of this pattern' : 'Takes away the notes of this pattern'} onClick={(e) => { for (const n of cur.notes) keepOf(p).add(n.pitch); endGesture(); editPattern('', (x) => ({ ...x, notes: [], lanes: [] })); gone(`${patternName(p, p.active)} cleared${!cur.lanes.length ? '.' : cur.notes.length ? ', notes and automation.' : ', automation.'}`); refocus(e.currentTarget.closest('.sequence'), '.pats [aria-pressed="true"]', 0) }}>Clear</button>
    <Slide label="Swing" value={swing} min={0.5} max={0.75} step={0.01} def={0.5} text={`${Math.round(swing * 100)}%`} onChange={(v) => edit('swing', (x) => ({ ...x, swing: v }))} />
  </>
}

/** Rows kept on screen for each pattern, so writing or clearing a step never takes a row away. */
const kept = new Map<string, Set<number>>()
/** The first rows of an empty pattern: first, third and fifth of the key of the project, near the middle of the keyboard. */
function chordOf({ key, scale }: { key: number; scale: string }) {
  const steps = isScale(scale) && scale !== 'chromatic' ? SCALES[scale].steps : [0, 4, 7], root = 60 + (key > 6 ? key - 12 : key)
  return steps.length > 4 ? [0, 2, 4].map((i) => root + steps[i]) : [root, root + (steps[1] ?? 4), root + (steps.at(-1) ?? 7)]
}
function keepOf(p: ReturnType<typeof usePart>) {
  const kit = isKit(p), place = `${openPlace(state())}:${kit}`
  let keep = kept.get(place)
  if (!keep) kept.set(place, keep = new Set(kit ? [70, 66, 63, 62, 60] : p.patterns[p.active].notes.length ? [] : chordOf(state().project)))
  return keep
}
/** Sixteen steps a page. A press adds a note, a second accents it, a third clears it. */
function Steps() {
  const p = usePart(), pat = p.patterns[p.active], sel = useSel((x) => x.ids), page = useStore((s) => s.page), kit = isKit(p), phone = useFewSteps(), wide = phone ? 8 : 16, [half, setHalf] = useState(0)
  const key = useStore((s) => s.project.key), scale = useStore((s) => s.project.scale), { beat } = METERS[useStore((s) => s.project.meter ?? '4/4')]
  const [added, setAdded] = useState(0), [choice, setChoice] = useState(''), [cell, setCell] = useState('0:0'), keep = keepOf(p)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `added` stands for changes inside the set
  const rows = useMemo(() => [...new Set([...pat.notes.map((n) => n.pitch), ...keep])].sort((a, b) => b - a), [pat.notes, keep, added])
  const pages = Math.ceil(pat.length / wide), first = page * 16 + (phone && page * 16 + 8 < pat.length ? half * 8 : 0), last = Math.min(pat.length, first + wide)
  const head = useRef<HTMLDivElement>(null), grid = useRef<HTMLDivElement>(null)
  // Another part or pattern opens at its first step.
  const which = useStore(openPlace)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `which` is what changes
  useLayoutEffect(() => setHalf(0), [which])
  const turnTo = (n: number) => { setState({ page: Math.floor(n / 16) }); setHalf((n % 16) / 8) }
  useFollow(grid, (at) => { const n = Math.floor(at / wide) * wide; if (n !== first && (n === 0 || n < pat.length)) turnTo(n) })
  useEffect(() => { let was = -1; return host.onTele(() => {
    const el = head.current
    if (!el) return
    const at = Math.floor(patternHead()) - first
    // The notes that sound light up as the line reaches them, and fade behind it.
    if (at !== was) {
      was = at
      for (const c of grid.current!.querySelectorAll('[data-now]')) c.removeAttribute('data-now')
      if (at >= 0 && at < wide) for (const c of grid.current!.querySelectorAll(`[data-cell$=":${at}"]:not([data-on="0"])`)) c.setAttribute('data-now', '')
    }
    el.style.opacity = at >= 0 && at < wide ? '1' : '0'
    el.style.setProperty('--at', String(Math.max(0, at)))
  }) }, [first, wide])
  // Notes drawn in the piano roll can add a row up here. The page then scrolls along, so the roll stays under the pointer.
  const tall = useRef(0)
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured whenever the number of rows changes
  useLayoutEffect(() => {
    const h = grid.current!.offsetHeight, by = tall.current ? h - tall.current : 0, box = grid.current!.closest('.sequence')!
    tall.current = h
    // On a wide screen the roll is in a panel of its own, and stays where it is anyway.
    if (!by || document.activeElement?.getAttribute('role') !== 'application' || !box.contains(document.activeElement)) return
    (getComputedStyle(box).overflowY === 'visible' ? document.getElementById('main')! : box).scrollTop += by
  }, [rows.length])
  const here = Number(cell.split(':')[0]) < rows.length && Number(cell.split(':')[1]) < wide && first + Number(cell.split(':')[1]) < pat.length
  const press = (step: number, pitch: number) => {
    const n = pat.notes.find((x) => cellOf(x.start, pat.length) === step && x.pitch === pitch)
    endGesture()
    keep.add(pitch)
    useSel.setState({ at: step })
    if (!n) { const id = addNote({ start: step, pitch, length: 0.9 }); if (id > 0) select([id]); hear(pitch) } else if (!n.accent) { changeNotes(new Set([n.id]), (x) => ({ ...x, accent: true }), ''); select([n.id]) }
    else { removeNotes(new Set([n.id])); select([]) }
  }
  const move = (e: React.KeyboardEvent, r: number, c: number) => {
    const d = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key]
    if (!d) return
    e.preventDefault()
    grid.current?.querySelector<HTMLElement>(`[data-cell="${r + d[0]}:${c + d[1]}"]`)?.focus()
  }
  const free = Array.from({ length: 61 }, (_, i) => 24 + i).filter((n) => !rows.includes(n) && (kit ? n >= 60 && n < 72 : isScale(scale) ? inScale(n, key, scale) : true)).reverse()
  // Unless one is chosen, the next note above what is there.
  const next = free.includes(Number(choice)) ? Number(choice) : (free.filter((n) => n > (rows[0] ?? 59)).at(-1) ?? free[0])
  const addRow = () => {
    keep.add(next)
    setAdded((n) => n + 1)
    setChoice('')
    say(`Row added for ${kit ? DRUMS[next % 12] : noteSpoken(next)}`)
  }
  // On a phone the notes come first and this comes after them.
  const narrow = useNarrow(), adding = <>
      <Field label="Row">{(id) => <select id={id} value={next} onChange={(e) => setChoice(e.target.value)}>{free.map((n) => <option key={n} value={n}>{kit ? DRUMS[n % 12] : noteName(n)}</option>)}</select>}</Field>
      <button type="button" disabled={!free.length} onClick={addRow}><Plus size={16} /> Add row</button>
  </>
  const beats = Array.from({ length: wide }, (_, c) => (first + c < pat.length && (first + c) % beat === 0 ? first + c + 1 : 0))
  return <section className="plate steps-part" aria-labelledby="steps-h">
    <h2 id="steps-h" className="sr">Steps</h2>
    {(pages > 1 || !narrow) && <div className="bar">
      {pages > 1 && phone && <div className="pager" role="group" aria-label="Step page"><button type="button" className="icon" aria-label="Steps before" disabled={first === 0} onClick={() => turnTo(first - 8)}><CaretLeft size={18} /></button><span role="status">{first + 1}–{last}<span> of {pat.length}</span></span><button type="button" className="icon" aria-label="Steps after" disabled={last >= pat.length} onClick={() => turnTo(first + 8)}><CaretRight size={18} /></button></div>}
      {pages > 1 && !phone && <div className="seg" role="group" aria-label="Step page">{Array.from({ length: pages }, (_, i) => <button key={i} type="button" aria-pressed={i === page} onClick={() => setState({ page: i })}>{i * 16 + 1}–{Math.min(pat.length, i * 16 + 16)}</button>)}</div>}
      {pages > 1 && <FollowButton />}
      {!narrow && <div className="row adding">{adding}</div>}
    </div>}
    <div className="scroll-x"><div className={phone ? 'steps eight' : 'steps'} ref={grid} role="group" aria-label="Step grid. Press once for a note, again for an accent, again to clear.">
      <div className="steps-head" ref={head} aria-hidden="true" />
      <div className="steps-rule" aria-hidden="true"><span />{beats.map((n, c) => <span key={c}>{n || ''}</span>)}</div>
      {rows.map((pitch, r) => <div className="steps-row" key={pitch}>
        <button type="button" className="steps-name" onClick={() => hear(pitch)} aria-label={`Hear ${kit ? DRUMS[pitch % 12] : noteName(pitch)}`}>{kit ? DRUMS[pitch % 12] : noteName(pitch)}</button>
        {Array.from({ length: wide }, (_, c) => {
          const step = first + c, n = pat.notes.find((x) => cellOf(x.start, pat.length) === step && x.pitch === pitch), off = step >= pat.length
          const held = !n && !off && pat.notes.some((x) => x.pitch === pitch && cellOf(x.start, pat.length) < step && x.start + x.length > step + 0.3)
          return <button key={c} type="button" data-cell={`${r}:${c}`} disabled={off} className={`step${step % beat === 0 ? ' beat' : ''}${n && sel.has(n.id) ? ' sel' : ''}`} aria-pressed={!!n} data-on={n ? (n.accent ? 2 : 1) : 0} data-held={held || undefined}
            tabIndex={`${r}:${c}` === cell || (r + c === 0 && !here) ? 0 : -1} onFocus={() => setCell(`${r}:${c}`)} onKeyDown={(e) => move(e, r, c)} onClick={() => press(step, pitch)}
            style={n ? { '--v': n.velocity } as React.CSSProperties : undefined}
            aria-label={`${kit ? DRUMS[pitch % 12] : noteSpoken(pitch)}, step ${step + 1}${n ? (n.accent ? ', accented' : ', on') : held ? ', held' : ''}${(n?.repeat ?? 1) > 1 ? `, ${n!.repeat} times` : ''}`}>{(n?.repeat ?? 1) > 1 ? n!.repeat : null}</button>
        })}
      </div>)}
    </div></div>
    {narrow && <div className="bar more-rows">{adding}</div>}
  </section>
}

function Automation() {
  const p = usePart(), pat = p.patterns[p.active], param = useUi((u) => u.lane), d = mustParam(param)
  const lane = pat.lanes.find((l) => l.param === param), row = useRef<HTMLDivElement>(null), head = useRef<HTMLDivElement>(null), drawing = useRef(false), last = useRef<{ step: number; value: number } | undefined>(undefined), finger = useRef<{ x: number; y: number } | null>(null), [at, setAt] = useState(0)
  // On a slender screen one bar at a time, so that a finger meets one step and not three. Steps turns the same pages.
  const paged = useNarrow() && pat.length > 16, page = useStore((s) => s.page), from = paged ? Math.min(page * 16, Math.floor((pat.length - 1) / 16) * 16) : 0, count = paged ? Math.min(16, pat.length - from) : pat.length
  useHead(head, pat.length)
  const base = toNorm(d, p.params[param])
  /** The keyboard goes on from the last step of a page to the first of the next. */
  const goTo = (i: number) => { if (i < 0 || i >= pat.length) return; if (paged) setState({ page: Math.floor(i / 16) }); requestAnimationFrame(() => row.current?.querySelector<HTMLElement>(`[data-step="${i}"]`)?.focus()) }
  const draw = (e: React.PointerEvent) => {
    const r = row.current!.getBoundingClientRect(), i = from + Math.floor(((e.clientX - r.left) / r.width) * count)
    if (i < from || i >= from + count) return
    const value = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height))
    setAt(i)
    setLane(param, i, value, last.current)
    last.current = { step: i, value }
  }
  const text = (i: number) => { const v = lane?.values[i]; return v == null ? 'follows the knob' : formatValue(d, fromNorm(d, v)) }
  return <section className="lanes-part" aria-labelledby="auto-h">
    <h2 id="auto-h" className="sr">Automation</h2>
    <div className="bar">
      <Field label="Control">{(id) => <select id={id} value={param} onChange={(e) => setUi({ lane: e.target.value })}>
        {[...new Set(PARAMS.map((x) => x.module))].map((m) => <optgroup key={m} label={moduleById.get(m)!.name}>{PARAMS.filter((x) => x.module === m).map((x) => <option key={x.id} value={x.id}>{x.name}{pat.lanes.some((l) => l.param === x.id) ? ' (in use)' : ''}</option>)}</optgroup>)}
      </select>}</Field>
      <button type="button" aria-pressed={!!lane?.smooth} disabled={!lane} onClick={() => editPattern('', (x) => ({ ...x, lanes: x.lanes.map((l) => (l.param === param ? { ...l, smooth: !l.smooth } : l)) }))}>Glide between steps</button>
      <button type="button" disabled={!lane} onClick={(e) => { endGesture(); editPattern('', (x) => ({ ...x, lanes: x.lanes.filter((l) => l.param !== param) })); gone(`Automation of ${d.name} cleared.`); refocus(e.currentTarget.parentElement, 'select', 0) }}>Clear</button>
      <p className="lane-now glass" aria-hidden="true"><span>Step {Math.min(at, pat.length - 1) + 1}</span><b>{text(at)}</b></p>
    </div>
    {paged && <div className="seg lane-pages" role="group" aria-label="Steps shown">{Array.from({ length: Math.ceil(pat.length / 16) }, (_, i) => <button key={i} type="button" aria-pressed={i * 16 === from} onClick={() => setState({ page: i })}>{i * 16 + 1}–{Math.min(pat.length, i * 16 + 16)}</button>)}</div>}
    <div className="lane-wrap glass"><div className={lane?.smooth ? 'lane smooth' : 'lane'} ref={row} style={{ '--n': count } as React.CSSProperties}
      onPointerDown={(e) => {
        endGesture()
        last.current = undefined
        // A finger may only want to scroll, so it draws once it moves sideways or is lifted.
        if (e.pointerType === 'touch') { finger.current = { x: e.clientX, y: e.clientY }; return }
        e.currentTarget.setPointerCapture(e.pointerId)
        drawing.current = true
        draw(e)
      }}
      onPointerMove={(e) => {
        const f = finger.current
        if (f && Math.abs(e.clientX - f.x) > 6 && Math.abs(e.clientX - f.x) > Math.abs(e.clientY - f.y)) { finger.current = null; drawing.current = true }
        if (drawing.current) draw(e)
      }}
      onPointerUp={(e) => { if (finger.current) draw(e); finger.current = null; drawing.current = false; endGesture() }}
      onPointerCancel={() => { finger.current = null; drawing.current = false; endGesture() }}>
      {Array.from({ length: count }, (_, k) => {
        const i = from + k, v = lane?.values[i]
        return <div key={i} data-step={i} role="slider" tabIndex={i === (at >= from && at < from + count ? at : from) ? 0 : -1} aria-label={`${d.name}, step ${i + 1}`} aria-orientation="vertical" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((v ?? base) * 100)} aria-valuetext={text(i)}
          className={v == null ? 'none' : ''} style={{ '--v': v ?? base } as React.CSSProperties} onFocus={() => setAt(i)}
          onKeyDown={(e) => {
            const now = v ?? base
            const next = { ArrowUp: now + 0.05, ArrowDown: now - 0.05, Home: 0, End: 1 }[e.key]
            if (next !== undefined) { e.preventDefault(); setLane(param, i, Math.max(0, Math.min(1, next))) }
            else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); setLane(param, i, null) }
            else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); goTo(i + (e.key === 'ArrowLeft' ? -1 : 1)) }
          }} />
      })}
      {lane?.smooth && <svg className="lane-line" viewBox={`0 0 ${count} 1`} preserveAspectRatio="none" aria-hidden="true">{glide(lane.values, from, count, pat.length).map((run) => { const line = run.map(([x, y]) => `${x} ${y.toFixed(3)}`).join('L'); return <Fragment key={run[0][0]}><path className="under" d={`M${run[0][0]} 1L${line}V1Z`} /><path d={`M${line}`} /></Fragment> })}</svg>}
      <span className="lane-end" aria-hidden="true">{formatValue(d, fromNorm(d, 1))}</span><span className="lane-end low" aria-hidden="true">{formatValue(d, fromNorm(d, 0))}</span>
      <div className="lane-run" style={{ left: `${(-100 * from) / count}%`, width: `${(100 * pat.length) / count}%` }} aria-hidden="true"><div className="head" ref={head} /></div>
    </div>
      <div className="ruler" style={{ '--n': count } as React.CSSProperties} aria-hidden="true">{Array.from({ length: Math.ceil(count / 4) }, (_, i) => <span key={i}>{from + i * 4 + 1}</span>)}</div>
    </div>
    <p className="help">Draw across the steps, or press Record and turn any knob while the pattern plays. Steps left alone follow the knob.</p>
  </section>
}

/** The whole song at a glance: a line for each instrument, lit where it plays, and where the song is now. The list below says the same in words. */
function SongMap({ long }: { long: number }) {
  const { scenes, parts } = useStore((s) => s.project), run = useRef<HTMLDivElement>(null)
  useEffect(() => host.onTele(() => {
    const s = state(), on = s.playing && s.project.mode === 'song' && host.tele[TELE.countIn] <= 0
    run.current?.style.setProperty('opacity', on ? '1' : '0')
    if (on) run.current?.style.setProperty('left', `${Math.min(100, (host.position(s.project.tempo) / long) * 100)}%`)
  }), [long])
  let at = 0
  const from = scenes.map((s) => { const x = at; at += s.steps; return x })
  return <div className="song-map glass" aria-hidden="true"><svg aria-hidden="true" viewBox={`0 0 ${long} ${parts.length}`} preserveAspectRatio="none" style={{ height: parts.length * 9 }}>
    {scenes.map((s, i) => s.patterns.map((n, k) => parts[k]?.patterns[n]?.notes.length ? <rect key={`${i}:${k}`} x={from[i]} y={k + 0.14} width={s.steps} height={0.72} /> : null))}
    {from.slice(1).map((x, i) => <line key={i} x1={x} x2={x} y1={0} y2={parts.length} vectorEffect="non-scaling-stroke" />)}
  </svg><div className="head" ref={run} /></div>
}
function Song() {
  const { mode, scenes, parts, loopSong, meter, tempo } = useStore((s) => s.project), { bar } = METERS[meter ?? '4/4'], now = useRef<HTMLOListElement>(null)
  useEffect(() => host.onTele(() => {
    const i = host.tele[TELE.playing] ? host.tele[TELE.scene] : -1
    now.current?.querySelectorAll('li').forEach((li, k) => { li.classList.toggle('now', k === i) })
  }), [])
  const set = (fn: (s: Scene[]) => Scene[], key = '') => { if (!key) endGesture(); edit(key, (p) => ({ ...p, scenes: fn(p.scenes) })) }
  const swap = (i: number, by: number) => {
    set((s) => { const c = [...s]; [c[i + by], c[i]] = [c[i], c[i + by]]; return c })
    say(`Scene moved to position ${i + by + 1}`)
    // Focus goes with the scene. At either end its button is off, so the opposite one takes it.
    const to = i + by, end = by < 0 ? to === 0 : to === scenes.length - 1
    requestAnimationFrame(() => now.current?.children[to]?.querySelector<HTMLElement>(`[data-by="${end ? -by : by}"]`)?.focus())
  }
  const remove = (i: number) => {
    endGesture()
    edit('', (p) => ({ ...p, scenes: p.scenes.filter((_, k) => k !== i), mode: p.scenes.length === 1 ? 'pattern' : p.mode }))
    gone(`Scene ${i + 1} deleted.`)
    refocus(now.current, '[data-del]', i)
  }
  const add = () => set((s) => [...s, { steps: Math.max(...parts.map((p) => p.patterns[p.active].length)), patterns: parts.map((p) => (p.patterns[p.active].notes.length ? p.active : -1)) }])
  const long = scenes.reduce((n, x) => n + x.steps, 0), seconds = Math.round((long * 15) / tempo)
  return <section className="song-part" aria-labelledby="song-h">
    <h2 id="song-h" className="sr">Song</h2>
    <div className="bar">
      <div className="seg" role="group" aria-label="What plays">
        <button type="button" aria-pressed={mode === 'pattern'} onClick={() => edit('', (p) => ({ ...p, mode: 'pattern' }))}>Loop patterns</button>
        <button type="button" aria-pressed={mode === 'song'} disabled={!scenes.length} onClick={() => { edit('', (p) => ({ ...p, mode: 'song' })); if (state().playing) void play(0) }}>Play song</button>
      </div>
      <button type="button" aria-pressed={loopSong} onClick={() => edit('', (p) => ({ ...p, loopSong: !p.loopSong }))}>Repeat song</button>
      {scenes.length > 0 && <p className="song-long glass"><b>{Math.round((long / bar) * 100) / 100}</b> {long === bar ? 'bar' : 'bars'}<b>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</b></p>}
    </div>
    {scenes.length > 0 ? <SongMap long={long} /> : <p className="help song-none">A song is a list of scenes, played one after another. In each scene every instrument plays one of its patterns or rests. Set up the patterns you want to hear together, then add them as a scene.</p>}
    <div className="sheet" style={{ '--tracks': parts.length } as React.CSSProperties}>
    {scenes.length > 0 && <div className="sheet-head" aria-hidden="true"><span>Scene</span><span>Steps</span>{parts.map((p, k) => <span key={k} title={called(p)}><b>{LETTERS[k]}</b>{called(p)}</span>)}</div>}
    <ol className="scenes" ref={now} tabIndex={-1} aria-label="Scenes">{scenes.map((sc, i) => <li key={i}>
      <span className="scene-go"><b>{i + 1}</b><button type="button" className="icon" aria-label={`Play from scene ${i + 1}`} title="Plays the song from here" onClick={() => { edit('', (p) => (p.mode === 'song' ? p : { ...p, mode: 'song' })); void play(scenes.slice(0, i).reduce((n, x) => n + x.steps, 0)) }}><Play size={16} weight="fill" /></button></span>
      <label className="scene-steps"><span>Steps</span><select value={sc.steps} onChange={(e) => set((s) => s.map((x, k) => (k === i ? { ...x, steps: Number(e.target.value) } : x)))}>{[...new Set([8, 16, 32, 48, 64, 96, 128, bar, bar * 2, bar * 4, bar * 8, sc.steps])].sort((a, b) => a - b).map((n) => <option key={n}>{n}</option>)}</select></label>
      <span className="scene-picks">{parts.map((p, k) => <label key={k} className={sc.patterns[k] < 0 ? 'rest' : undefined}><span title={called(p)}>{LETTERS[k]} {called(p)}</span><select value={sc.patterns[k]} onChange={(e) => set((s) => s.map((x, n) => (n === i ? { ...x, patterns: x.patterns.map((q, m) => (m === k ? Number(e.target.value) : q)) } : x)))}><option value={-1}>Rest</option>{p.patterns.map((q, n) => <option key={n} value={n}>{q.name ? `${n + 1} ${q.name}` : `Pattern ${n + 1}`}</option>)}</select></label>)}</span>
      <span className="row">
        <button type="button" className="icon" aria-label={`Move scene ${i + 1} earlier`} data-by={-1} disabled={i === 0} onClick={() => swap(i, -1)}><ArrowUp size={16} /></button>
        <button type="button" className="icon" aria-label={`Move scene ${i + 1} later`} data-by={1} disabled={i === scenes.length - 1} onClick={() => swap(i, 1)}><ArrowDown size={16} /></button>
        <button type="button" className="icon" aria-label={`Duplicate scene ${i + 1}`} disabled={scenes.length >= 64} onClick={() => set((s) => [...s.slice(0, i + 1), structuredClone(s[i]), ...s.slice(i + 1)])}><Copy size={16} /></button>
        <button type="button" className="icon" aria-label={`Delete scene ${i + 1}`} data-del onClick={() => remove(i)}><Trash size={16} /></button>
      </span>
    </li>)}</ol></div>
    <button type="button" className="add-scene" disabled={scenes.length >= 64} onClick={add}><Plus size={16} /> Add scene from current patterns</button>
  </section>
}

const SECTIONS = [['steps', 'Steps'], ['roll', 'Roll'], ['mix', 'Mix'], ['lanes', 'Automation'], ['song', 'Song']] as const
/** What every view that shows a part of Sequence needs once. */
export function useSequence() {
  // Another song starts at the top.
  const loads = useStore((s) => s.loads)
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each song
  useEffect(() => toTop(), [loads])
  // What was selected belongs to the pattern it was in.
  const which = useStore(openPlace)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `which` is what changes
  useEffect(() => select([]), [which])
}
/** The parts of Sequence as panels of a wide screen. `alone`: the steps, with the tools for notes, are not on the screen. */
export const SequencePanels = {
  steps: () => <div className="sequence"><PatternBar /><Steps /><NoteEdit /><PhraseTools /><Ideas /></div>,
  roll: ({ alone }: { alone: boolean }) => <div className="sequence filled">{alone && <PatternBar />}<PianoRoll><KeyAndScale /></PianoRoll>{alone && <><NoteEdit /><PhraseTools /></>}</div>,
  mixer: () => <div className="sequence filled"><Mixer /></div>,
  lanes: () => <div className="sequence filled"><Automation /></div>,
  song: () => <div className="sequence"><Song /></div>,
}
/** Sequence on a small screen. */
export function Sequence() {
  useSequence()
  const phone = usePhone(), at = useUi((u) => u.section)
  // On a phone, one section at a time: all of them together are eleven screens long.
  if (phone) return <div className={`sequence at-${at}`}>
    <nav className="sections" aria-label="Sections of Sequence">{SECTIONS.map(([id, name]) => <button key={id} type="button" aria-current={id === at ? 'true' : undefined} onClick={() => { setUi({ section: id }); toTop() }}>{name}</button>)}</nav>
    {at === 'steps' && <><PatternBar slim /><Steps /><div className="bar" role="group" aria-label="Pattern settings"><PatternRest /></div><NoteEdit /><PhraseTools /><Ideas /></>}
    {at === 'roll' && <><PianoRoll><KeyAndScale /></PianoRoll><NoteEdit /><PatternBar /></>}
    {at === 'mix' && <Mixer />}
    {at === 'lanes' && <Automation />}
    {at === 'song' && <Song />}
  </div>
  // The music comes first: the mixer alone would fill most of the screen.
  return <div className="sequence">
    <PatternBar />
    <Steps />
    <NoteEdit />
    <PhraseTools />
    <Ideas />
    <PianoRoll><KeyAndScale /></PianoRoll>
    <Mixer />
    <Automation />
    <Song />
  </div>
}
