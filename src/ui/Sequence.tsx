/** Notes and Song: the notes of an instrument as a roll, as steps or as lines of movement, and the scenes of the whole song. */
import type * as React from 'react'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { LETTERS, METERS, type Scene } from '../dsp/score.ts'
import { DRUMS, isKit } from '../music/kit.ts'
import { cellOf } from '../music/phrase.ts'
import { inScale, isScale, noteName, noteSpoken } from '../music/theory.ts'
import { moduleById, mustParam } from '../spec/instrument.ts'
import { formatValue, fromNorm, toNorm } from '../spec/values.ts'
import { AUTOMATABLE as PARAMS, addNote, called, changeNotes, edit, editPattern, endGesture, gone, openPlace, patternName, removeNotes, say, setLane, setState, state, useStore } from '../state/store.ts'
import { play } from '../state/engine.ts'
import { glide } from './graphs.ts'
import { toTop } from './Header.tsx'
import { Mixer } from './Mixer.tsx'
import { PatternBar, Tune } from './Patterns.tsx'
import { Field } from './parts.tsx'
import { MoreTools, NoteFoot, PianoRoll, RollTools, StepInput, hear, keepOf, patternHead, select, useBench, useFollow, useHead, usePart, useSel } from './Roll.tsx'
import { refocus, setUi, useFewSteps, useLow, useNarrow, useSlim, usePhone, useUi } from './ui.ts'
import { ArrowLeft, ArrowRight, CaretLeft, CaretRight, Copy, Play, Plus, Repeat, Trash } from './signs.tsx'

/** The page of steps in sight: sixteen of them, or eight where more do not fit under a finger. The bar turns them and the grid shows them. */
function usePages() {
  const len = useStore((s) => { const p = s.project.parts[s.focus]; return p.patterns[p.active].length }), page = useStore((s) => s.page), half = useBench((b) => b.half), few = useFewSteps(), low = useLow(), eight = few || low, wide = eight ? 8 : 16
  const first = page * 16 + (eight && page * 16 + 8 < len ? half * 8 : 0)
  return { len, page, eight, wide, pages: Math.ceil(len / wide), first, last: Math.min(len, first + wide), turnTo: (n: number) => { setState({ page: Math.floor(n / 16) }); useBench.setState({ half: (n % 16) / 8 }) } }
}
function StepPages() {
  const { len, page, pages, eight, wide, first, last, turnTo } = usePages()
  if (pages < 2) return null
  return eight ? <div className="pager" role="group" aria-label="Step page"><button type="button" className="icon" aria-label="Steps before" disabled={first === 0} onClick={() => turnTo(first - wide)}><CaretLeft size={18} /></button><span role="status">{first + 1}–{last}<span> of {len}</span></span><button type="button" className="icon" aria-label="Steps after" disabled={last >= len} onClick={() => turnTo(first + wide)}><CaretRight size={18} /></button></div>
    : <div className="seg" role="group" aria-label="Step page">{Array.from({ length: pages }, (_, i) => <button key={i} type="button" aria-pressed={i === page} onClick={() => setState({ page: i })}>{i * 16 + 1}–{Math.min(len, i * 16 + 16)}</button>)}</div>
}
/** A press adds a note, a second accents it, a third clears it. */
export function Steps() {
  const p = usePart(), pat = p.patterns[p.active], sel = useSel((x) => x.ids), kit = isKit(p), { wide, first, eight, turnTo } = usePages()
  const key = useStore((s) => s.project.key), scale = useStore((s) => s.project.scale), { beat } = METERS[useStore((s) => s.project.meter ?? '4/4')]
  const [added, setAdded] = useState(0), [choice, setChoice] = useState(''), [cell, setCell] = useState('0:0'), keep = keepOf(p)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `added` stands for changes inside the set
  const rows = useMemo(() => [...new Set([...pat.notes.map((n) => n.pitch), ...keep])].sort((a, b) => b - a), [pat.notes, keep, added])
  const head = useRef<HTMLDivElement>(null), grid = useRef<HTMLDivElement>(null)
  // Another part or pattern opens at its first step.
  const which = useStore(openPlace)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `which` is what changes
  useLayoutEffect(() => useBench.setState({ half: 0 }), [which])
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
  const beats = Array.from({ length: wide }, (_, c) => (first + c < pat.length && (first + c) % beat === 0 ? first + c + 1 : 0))
  return <section className="steps-part" aria-labelledby="steps-h">
    <h2 id="steps-h" className="sr">Steps</h2>
    <div className={eight ? 'steps eight' : 'steps'} ref={grid} style={{ '--rows': rows.length } as React.CSSProperties} role="group" aria-label="Step grid. Press once for a note, again for an accent, again to clear.">
      <div className="steps-head" ref={head} aria-hidden="true" />
      <div className="steps-rule" aria-hidden="true"><span />{beats.map((n, c) => <span key={c} className={n ? 'beat' : undefined}>{n || ''}</span>)}</div>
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
    </div>
    <div className="adding">
      <Field label="Row">{(id) => <select id={id} value={next} onChange={(e) => setChoice(e.target.value)}>{free.map((n) => <option key={n} value={n}>{kit ? DRUMS[n % 12] : noteName(n)}</option>)}</select>}</Field>
      <button type="button" className="word-key" disabled={!free.length} onClick={addRow}><Plus size={16} /> Add row</button>
    </div>
  </section>
}

/** Which control is drawn, and what can be done to its line. */
function LaneTools() {
  const p = usePart(), pat = p.patterns[p.active], param = useUi((u) => u.lane), lane = pat.lanes.find((l) => l.param === param)
  return <div className="lane-tools">
    <Field label="Control">{(id) => <select id={id} value={param} onChange={(e) => setUi({ lane: e.target.value })}>
      {[...new Set(PARAMS.map((x) => x.module))].map((m) => <optgroup key={m} label={moduleById.get(m)!.name}>{PARAMS.filter((x) => x.module === m).map((x) => <option key={x.id} value={x.id}>{x.name}{pat.lanes.some((l) => l.param === x.id) ? ' (in use)' : ''}</option>)}</optgroup>)}
    </select>}</Field>
    <button type="button" className="word-key" aria-label="Glide between steps" title="Glide between steps" aria-pressed={!!lane?.smooth} disabled={!lane} onClick={() => editPattern('', (x) => ({ ...x, lanes: x.lanes.map((l) => (l.param === param ? { ...l, smooth: !l.smooth } : l)) }))}>Glide</button>
    <button type="button" className="icon" aria-label="Clear" title={`Clear the line of ${mustParam(param).name}`} disabled={!lane} onClick={(e) => { endGesture(); editPattern('', (x) => ({ ...x, lanes: x.lanes.filter((l) => l.param !== param) })); gone(`Automation of ${mustParam(param).name} cleared.`); refocus(e.currentTarget.parentElement, 'select', 0) }}><Trash size={18} /></button>
  </div>
}
export function Automation() {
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
      <p className="lane-now" aria-hidden="true"><span>Step {Math.min(at, pat.length - 1) + 1}</span><b>{text(at)}</b></p>
      {!lane && <p className="lane-none">Draw across the steps, or press Record and turn any knob while the pattern plays. Steps left alone follow the knob.</p>}
      <div className="lane-run" style={{ left: `${(-100 * from) / count}%`, width: `${(100 * pat.length) / count}%` }} aria-hidden="true"><div className="head" ref={head} /></div>
    </div>
      <div className="ruler" style={{ '--n': count } as React.CSSProperties} aria-hidden="true">{Array.from({ length: Math.ceil(count / 4) }, (_, i) => <span key={i}>{from + i * 4 + 1}</span>)}</div>
    </div>
  </section>
}

/** In the map a cell is found by its instrument and its scene; -1 is the head of the scene itself. */
type Spot = { k: number; i: number }
/**
 * The song is its map: scenes side by side, as wide as they are long, and in each the pattern every instrument plays. A press on a cell chooses it, and
 * the patterns to put there lie below, with what can be done to the whole scene. From the keyboard, arrows walk the map, and a digit writes a pattern.
 */
export function Song() {
  const { mode, scenes, parts, loopSong, meter, tempo } = useStore((s) => s.project), focus = useStore((s) => s.focus), { bar } = METERS[meter ?? '4/4'], list = useRef<HTMLOListElement>(null), tools = useRef<HTMLDivElement>(null), [spot, choose] = useState<Spot>({ k: focus, i: 0 }), [last, setLast] = useState(focus)
  const i = Math.min(spot.i, scenes.length - 1), k = Math.min(spot.k, parts.length - 1), here: Scene | undefined = scenes[i], row = Math.min(last, parts.length - 1), setSpot = (to: Spot) => { choose(to); if (to.k >= 0) setLast(to.k) }, follow = useUi((u) => u.follow)
  useEffect(() => { let was = -1; return host.onTele(() => {
    const s = state(), on = host.tele[TELE.playing] && s.project.mode === 'song' ? host.tele[TELE.scene] : -1, all = list.current?.children
    if (!all) return
    if (on >= 0 && host.tele[TELE.countIn] <= 0) { let from = 0; for (let n = 0; n < on; n++) from += s.project.scenes[n]?.steps ?? 0; (all[on] as HTMLElement | undefined)?.style.setProperty('--at', `${Math.max(0, Math.min(100, ((host.position(s.project.tempo) - from) / (s.project.scenes[on]?.steps ?? 1)) * 100)).toFixed(1)}%`) }
    if (on === was) return
    was = on
    for (const [n, li] of [...all].entries()) li.classList.toggle('now', n === on)
    // The map goes along with the song, but never under a hand.
    if (on >= 0 && follow && !list.current!.parentElement!.matches(':hover, :focus-within')) all[on]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }) }, [follow])
  const set = (fn: (s: Scene[]) => Scene[], key = '') => { if (!key) endGesture(); edit(key, (p) => ({ ...p, scenes: fn(p.scenes) })) }
  /** What an instrument plays in a scene. -1 is a rest. */
  const put = (i: number, k: number, n: number) => { if (scenes[i]?.patterns[k] === n || n >= parts[k].patterns.length) return; set((s) => s.map((x, m) => (m === i ? { ...x, patterns: parts.map((_, q) => (q === k ? n : x.patterns[q] ?? -1)) } : x))); say(`${LETTERS[k]}: ${n < 0 ? 'rest' : `pattern ${n + 1}`}`) }
  const see = (i: number) => requestAnimationFrame(() => list.current?.children[i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' }))
  const swap = (by: number) => {
    set((s) => { const c = [...s]; [c[i + by], c[i]] = [c[i], c[i + by]]; return c })
    say(`Scene moved to position ${i + by + 1}`)
    setSpot({ k, i: i + by })
    see(i + by)
    // At either end its button is off, so the opposite one takes the focus.
    const to = i + by, end = by < 0 ? to === 0 : to === scenes.length - 1
    requestAnimationFrame(() => tools.current?.querySelector<HTMLElement>(`[data-by="${end ? -by : by}"]`)?.focus())
  }
  const remove = () => {
    endGesture()
    edit('', (p) => ({ ...p, scenes: p.scenes.filter((_, n) => n !== i), mode: p.scenes.length === 1 ? 'pattern' : p.mode }))
    gone(`Scene ${i + 1} deleted.`)
    setSpot({ k, i: Math.max(0, Math.min(i, scenes.length - 2)) })
    if (scenes.length === 1) refocus(list.current?.closest('.song-part') as HTMLElement | null, '.first-scene', 0)
  }
  const add = () => {
    set((s) => [...s, { steps: Math.max(...parts.map((p) => p.patterns[p.active].length)), patterns: parts.map((p) => (p.patterns[p.active].notes.length ? p.active : -1)) }])
    setSpot({ k, i: scenes.length })
    see(scenes.length)
  }
  const keys = (e: React.KeyboardEvent, at: Spot) => {
    const d = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key]
    if (d) { e.preventDefault(); list.current?.querySelector<HTMLElement>(`[data-spot="${at.k + d[0]}:${at.i + d[1]}"]`)?.focus(); return }
    if (at.k < 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
    const n = e.key === 'Delete' || e.key === 'Backspace' ? -1 : /^\d$/.test(e.key) ? Number(e.key) - 1 : null
    if (n === null) return
    e.preventDefault()
    put(at.i, at.k, n)
  }
  const long = scenes.reduce((n, x) => n + x.steps, 0), seconds = Math.round((long * 15) / tempo), bars = (n: number) => { const b = Math.round((n / bar) * 100) / 100; return `${b} ${b === 1 ? 'bar' : 'bars'}` }
  const spotOf = (k_: number, i_: number) => ({ 'data-spot': `${k_}:${i_}`, tabIndex: k_ === k && i_ === i ? 0 : -1, onFocus: () => setSpot({ k: k_, i: i_ }), onClick: () => setSpot({ k: k_, i: i_ }), onKeyDown: (e: React.KeyboardEvent) => keys(e, { k: k_, i: i_ }) })
  return <section className="song-part" aria-labelledby="song-h">
    <h2 id="song-h" className="sr">Song</h2>
    <div className="song-bar">
      <div className="seg" role="group" aria-label="What plays">
        <button type="button" aria-pressed={mode === 'pattern'} onClick={() => edit('', (p) => ({ ...p, mode: 'pattern' }))}>Loop patterns</button>
        <button type="button" aria-pressed={mode === 'song'} disabled={!scenes.length} onClick={() => { edit('', (p) => ({ ...p, mode: 'song' })); if (state().playing) void play(0) }}>Play song</button>
      </div>
      <button type="button" className="icon" aria-label="Repeat song" title="Repeat song: it begins again at its end" aria-pressed={loopSong} onClick={() => edit('', (p) => ({ ...p, loopSong: !p.loopSong }))}><Repeat size={20} /></button>
      {scenes.length > 0 && <p className="song-long"><b>{bars(long)}</b><b>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</b></p>}
    </div>
    {here ? <>
      <div className="song-map glass" style={{ '--tracks': parts.length, '--long': long } as React.CSSProperties}>
        <div className="map-names" aria-hidden="true"><span />{parts.map((p, n) => <span key={n} className={n === k ? 'on' : undefined} title={called(p)}><b>{LETTERS[n]}</b><em>{called(p)}</em></span>)}</div>
        <ol className="scenes" ref={list} tabIndex={-1} aria-label="Scenes">{scenes.map((sc, n) => <li key={n} className={n === i ? 'on' : undefined} style={{ '--w': sc.steps } as React.CSSProperties}>
          <button type="button" className="scene-head" aria-pressed={n === i} aria-label={`Scene ${n + 1}, ${sc.steps} steps`} {...spotOf(-1, n)}><b>{n + 1}</b></button>
          {parts.map((p, m) => { const at = sc.patterns[m] ?? -1, q = p.patterns[at]; return <button key={m} type="button" className={q ? 'cell' : 'cell rest'} aria-pressed={n === i && m === k} aria-label={`Scene ${n + 1}, ${LETTERS[m]} ${called(p)}: ${q ? patternName(p, at) : 'rest'}`} {...spotOf(m, n)}>{q && <b>{at + 1}</b>}{q && <Tune pattern={q} steps={sc.steps} />}</button> })}
        </li>)}</ol>
        <button type="button" className="add-scene" aria-label="Add scene from current patterns" title="Add scene from current patterns" disabled={scenes.length >= 64} onClick={add}><Plus size={20} /></button>
      </div>
      <div className="song-foot">
        <div className="scene-tools" ref={tools} role="group" aria-label={`Scene ${i + 1}`}>
          <h3>Scene {i + 1}</h3>
          <button type="button" className="icon" aria-label={`Play from scene ${i + 1}`} title="Plays the song from here" onClick={() => { edit('', (p) => (p.mode === 'song' ? p : { ...p, mode: 'song' })); void play(scenes.slice(0, i).reduce((n, x) => n + x.steps, 0)) }}><Play size={20} weight="fill" /></button>
          <Field label="Steps">{(id) => <select id={id} value={here.steps} onChange={(e) => set((s) => s.map((x, n) => (n === i ? { ...x, steps: Number(e.target.value) } : x)))}>{[...new Set([8, 16, 32, 48, 64, 96, 128, bar, bar * 2, bar * 4, bar * 8, here.steps])].sort((a, b) => a - b).map((n) => <option key={n}>{n}</option>)}</select>}</Field>
          <div className="scene-acts">
            <button type="button" className="icon" aria-label={`Move scene ${i + 1} earlier`} title="Move earlier" data-by={-1} disabled={i === 0} onClick={() => swap(-1)}><ArrowLeft size={18} /></button>
            <button type="button" className="icon" aria-label={`Move scene ${i + 1} later`} title="Move later" data-by={1} disabled={i === scenes.length - 1} onClick={() => swap(1)}><ArrowRight size={18} /></button>
            <button type="button" className="icon" aria-label={`Duplicate scene ${i + 1}`} title="Duplicate" disabled={scenes.length >= 64} onClick={() => { set((s) => [...s.slice(0, i + 1), structuredClone(s[i]), ...s.slice(i + 1)]); setSpot({ k, i: i + 1 }); see(i + 1) }}><Copy size={18} /></button>
            <button type="button" className="icon" aria-label={`Delete scene ${i + 1}`} title="Delete" data-del onClick={remove}><Trash size={18} /></button>
          </div>
        </div>
        <div className="scene-plays" role="group" aria-label={`${LETTERS[row]} ${called(parts[row])} in scene ${i + 1}`}>
          <p aria-hidden="true"><b>{LETTERS[row]}</b><span>{called(parts[row])}</span></p>
          <div className="seg wrap"><button type="button" aria-pressed={!parts[row].patterns[here.patterns[row] ?? -1]} onClick={() => put(i, row, -1)}>Rest</button>{parts[row].patterns.map((q, n) => <button key={n} type="button" aria-label={patternName(parts[row], n)} title={patternName(parts[row], n)} aria-pressed={here.patterns[row] === n} onClick={() => put(i, row, n)}>{n + 1}{q.name && <small>{q.name}</small>}</button>)}</div>
        </div>
      </div>
    </> : <div className="song-none"><p className="help">A song is a list of scenes, played one after another. In each scene every instrument plays one of its patterns or rests. Set up the patterns you want to hear together, then add them as a scene.</p><button type="button" className="first-scene" onClick={add}><Plus size={16} /> Add scene from current patterns</button></div>}
  </section>
}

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
type Face = 'roll' | 'steps' | 'lanes'
/**
 * The notes of the chosen instrument in one of three forms, with one line of tools over them and one thing at a time to change below. In the studio each
 * form is a panel of its own, which has its name on its bar. `alone`: no other panel beside it has the patterns and the foot.
 */
function Bench({ face, place, alone = true }: { face: Face; /** Here one can go from one form to another. */ place?: boolean; alone?: boolean }) {
  const narrow = useNarrow(), phone = usePhone(), low = useLow(), slim = useSlim(), faces = [['roll', 'Roll'], ['steps', 'Rows'], ['lanes', 'Automation']] as const
  return <div className={`notes notes-of-${face}`}>
    <div className="notes-bar">
      {place && <div className="seg notes-faces" role="group" aria-label="Show the notes as">{faces.map(([id, name]) => <button key={id} type="button" aria-pressed={id === face} aria-label={name} onClick={() => { setUi({ section: id }); toTop() }}>{phone && id === 'lanes' ? 'Auto' : name}</button>)}</div>}
      {alone && <PatternBar folded={phone} />}
      {face === 'lanes' && (!narrow || low) && <LaneTools />}
      <div className="notes-tools">{face === 'roll' && (!narrow || low) && <RollTools grid={!narrow} />}{face === 'steps' && !(slim && alone) && <StepPages />}{face !== 'lanes' && <MoreTools roll={face === 'roll'} />}</div>
    </div>
    {face === 'lanes' && narrow && !low && <LaneTools />}
    {face === 'roll' && <StepInput />}
    {face === 'roll' ? <PianoRoll /> : face === 'steps' ? <Steps /> : <Automation />}
    {face !== 'lanes' && alone && <NoteFoot tools={face === 'steps' ? slim && <StepPages /> : narrow && !low && <RollTools />} />}
  </div>
}
/** The place for notes: they are found in the form they were left in. */
export function Notes() {
  const at = useUi((u) => u.section)
  return <Bench place face={at === 'steps' || at === 'lanes' ? at : 'roll'} />
}
/** The same surfaces as panels of the studio. `alone`: the steps, with the tools for notes, are not on the screen. */
export const SequencePanels = {
  steps: () => <div className="sequence"><Bench face="steps" /></div>,
  roll: ({ alone }: { alone: boolean }) => <div className="sequence"><Bench face="roll" alone={alone} /></div>,
  mixer: () => <div className="sequence"><Mixer /></div>,
  lanes: () => <div className="sequence"><Bench face="lanes" alone={false} /></div>,
  song: () => <div className="sequence"><Song /></div>,
}
