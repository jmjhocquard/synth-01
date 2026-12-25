import type * as React from 'react'
import { ArrowDown } from '@phosphor-icons/react/dist/csr/ArrowDown'
import { ArrowUp } from '@phosphor-icons/react/dist/csr/ArrowUp'
import { CaretLeft } from '@phosphor-icons/react/dist/csr/CaretLeft'
import { CaretRight } from '@phosphor-icons/react/dist/csr/CaretRight'
import { Copy } from '@phosphor-icons/react/dist/csr/Copy'
import { Plus } from '@phosphor-icons/react/dist/csr/Plus'
import { Trash } from '@phosphor-icons/react/dist/csr/Trash'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import type { Scene } from '../dsp/score.ts'
import { DRUMS, isKit } from '../music/kit.ts'
import { inScale, isScale, noteName, noteSpoken } from '../music/theory.ts'
import { MAX_PATTERNS } from '../project/schema.ts'
import { moduleById, mustParam } from '../spec/instrument.ts'
import { formatValue, fromNorm, toNorm } from '../spec/values.ts'
import { AUTOMATABLE as PARAMS, addNote, changeNotes, choosePattern, edit, editPart, editPattern, endGesture, removeNotes, say, setFocus, setLane, setPatternLength, setState, state, useStore } from '../state/store.ts'
import { toTop } from './Header.tsx'
import { Field, Slide } from './parts.tsx'
import { KeyAndScale } from './Perform.tsx'
import { Ideas, NoteEdit, PhraseTools, PianoRoll, hear, nowPlaying, patternHead, select, useHead, usePart, useSel } from './Roll.tsx'
import { refocus, setUi, useNarrow, usePhone, useSlim, useUi } from './ui.ts'

/** The peak that leaves a part or the instrument, from -54 dB to full scale. It falls slowly; the number is the highest of the last two seconds. */
function Level({ read, name }: { read: (tele: ArrayLike<number>) => number; name: string }) {
  const bar = useRef<HTMLElement>(null), text = useRef<HTMLElement>(null)
  useEffect(() => {
    let shown = 0, top = 0, since = 0
    return host.onTele(() => {
      const v = read(host.tele), now = performance.now()
      shown = Math.max(v, shown * 0.9)
      if (v >= top || now - since > 2000) { top = v; since = now }
      const db = 20 * Math.log10(top + 1e-9), at = (x: number) => Math.max(0, Math.min(1, (20 * Math.log10(x + 1e-9) + 54) / 54))
      bar.current?.style.setProperty('transform', `scaleX(${at(shown).toFixed(3)})`)
      bar.current?.classList.toggle('hot', at(shown) > 0.95)
      const t = db < -54 ? 'silent' : `${db.toFixed(0)} dB`
      if (text.current && text.current.textContent !== t) text.current.textContent = t
    })
  }, [read])
  return <p className="level"><span className="sr">{name}: </span><span className="level-bar"><i ref={bar} /></span><b ref={text}>silent</b></p>
}
const outPeak = (t: ArrayLike<number>) => Math.max(t[TELE.peakL], t[TELE.peakR])
/** What leaves the instrument, and how hard its limiter works. */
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
    <Level read={outPeak} name="Level of the output" /><p className="help" ref={hold}>The limiter is at rest</p></fieldset>
}
function Mixer() {
  const parts = useStore((s) => s.project.parts), focus = useStore((s) => s.focus)
  return <div className="mixer" role="group" aria-label="Part mixer">{parts.map((p, i) => (
    <fieldset key={i} className={i === focus ? 'on' : ''}>
      <legend>{`Part ${'ABCD'[i]}`}</legend>
      <button type="button" className="part-pick" aria-pressed={i === focus} onClick={() => setFocus(i)}>{p.name}<span className="sr">: edit this part</span></button>
      <Slide label="Level" value={p.level} min={0} max={1} step={0.01} def={0.8} text={`${Math.round(p.level * 100)}%`} onChange={(level) => editPart('level', (x) => ({ ...x, level }), i)} />
      <Slide label="Pan" value={p.pan} min={-1} max={1} step={0.02} def={0} text={Math.abs(p.pan) < 0.01 ? 'Centre' : `${Math.round(Math.abs(p.pan) * 100)}% ${p.pan < 0 ? 'left' : 'right'}`} onChange={(pan) => editPart('pan', (x) => ({ ...x, pan }), i)} />
      <div className="row">
        <button type="button" aria-pressed={p.mute} onClick={() => editPart('', (x) => ({ ...x, mute: !x.mute }), i)}>Mute</button>
        <button type="button" aria-pressed={p.solo} onClick={() => editPart('', (x) => ({ ...x, solo: !x.solo }), i)}>Solo</button>
      </div>
      <Level read={(t) => t[TELE.parts + i]} name={`Level of part ${'ABCD'[i]}`} />
    </fieldset>
  ))}<Output /></div>
}

function PatternBar() {
  const p = usePart(), cur = p.patterns[p.active], swing = useStore((s) => s.project.swing), choice = useRef<HTMLDivElement>(null)
  // A song often plays another pattern than the one on the screen. Without this mark nothing here would seem to happen.
  useEffect(() => {
    const mark = () => {
      const now = nowPlaying()?.pattern ?? -1
      for (const [i, b] of [...choice.current!.children].entries()) if ((b.getAttribute('aria-current') === 'true') !== (i === now)) b.setAttribute('aria-current', String(i === now))
    }
    const off = host.onTele(mark), stop = useStore.subscribe((s) => s.playing, mark)
    return () => { off(); stop() }
  }, [])
  const copy = () => {
    const to = p.patterns.findIndex((x, i) => i !== p.active && !x.notes.length && !x.lanes.length), at = to >= 0 ? to : p.patterns.length
    if (at >= MAX_PATTERNS) return say('All eight patterns are in use')
    editPart('', (x) => { const patterns = [...x.patterns]; patterns[at] = structuredClone(x.patterns[x.active]); return { ...x, patterns, active: at } })
    say(`Copied to pattern ${at + 1}`)
  }
  return <div className="bar" role="group" aria-label="Pattern">
    <div className="seg" ref={choice}>{Array.from({ length: MAX_PATTERNS }, (_, i) => (
      <button key={i} type="button" aria-pressed={i === p.active} className={p.patterns[i]?.notes.length ? 'has' : ''} aria-label={`Pattern ${i + 1}${p.patterns[i]?.notes.length ? '' : ', empty'}`} onClick={() => choosePattern(i)}>{i + 1}</button>
    ))}</div>
    <Field label="Steps">{(id) => <select id={id} value={cur.length} onChange={(e) => { endGesture(); setPatternLength(Number(e.target.value)) }}>
      {[...new Set([4, 6, 8, 12, 16, 24, 32, 48, 64, cur.length])].sort((a, b) => a - b).map((n) => <option key={n}>{n}</option>)}
    </select>}</Field>
    <button type="button" onClick={copy}><Copy size={16} /> Duplicate</button>
    <button type="button" disabled={!cur.notes.length && !cur.lanes.length} onClick={(e) => { for (const n of cur.notes) keepOf(p).add(n.pitch); endGesture(); editPattern('', (x) => ({ ...x, notes: [], lanes: [] })); refocus(e.currentTarget.parentElement, '[aria-pressed="true"]', 0) }}>Clear</button>
    <Slide label="Swing" value={swing} min={0.5} max={0.75} step={0.01} def={0.5} text={`${Math.round(swing * 100)}%`} onChange={(v) => edit('swing', (x) => ({ ...x, swing: v }))} />
  </div>
}

/** Rows kept on screen for each pattern, so writing or clearing a step never takes a row away. */
const kept = new Map<string, Set<number>>()
function keepOf(p: ReturnType<typeof usePart>) {
  const kit = isKit(p), place = `${state().loads}:${state().focus}:${p.active}:${kit}`
  let keep = kept.get(place)
  if (!keep) kept.set(place, keep = new Set(kit ? [70, 66, 63, 62, 60] : p.patterns[p.active].notes.length ? [] : [60, 63, 67]))
  return keep
}
/** Sixteen steps a page. A press adds a note, a second accents it, a third clears it. */
function Steps() {
  const p = usePart(), pat = p.patterns[p.active], sel = useSel((x) => x.ids), page = useStore((s) => s.page), kit = isKit(p), phone = useSlim(), wide = phone ? 8 : 16, [half, setHalf] = useState(0)
  const key = useStore((s) => s.project.key), scale = useStore((s) => s.project.scale)
  const [added, setAdded] = useState(0), [choice, setChoice] = useState(''), [cell, setCell] = useState('0:0'), keep = keepOf(p)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `added` stands for changes inside the set
  const rows = useMemo(() => [...new Set([...pat.notes.map((n) => n.pitch), ...keep])].sort((a, b) => b - a), [pat.notes, keep, added])
  const pages = Math.ceil(pat.length / wide), first = page * 16 + (phone && page * 16 + 8 < pat.length ? half * 8 : 0), last = Math.min(pat.length, first + wide)
  const head = useRef<HTMLDivElement>(null), grid = useRef<HTMLDivElement>(null)
  // Another part or pattern opens at its first step.
  const which = useStore((s) => `${s.focus}:${s.project.parts[s.focus].active}`)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `which` is what changes
  useLayoutEffect(() => setHalf(0), [which])
  const turnTo = (n: number) => { setState({ page: Math.floor(n / 16) }); setHalf((n % 16) / 8) }
  useEffect(() => host.onTele(() => {
    const el = head.current
    if (!el) return
    const at = Math.floor(patternHead()) - first
    el.style.opacity = at >= 0 && at < wide ? '1' : '0'
    el.style.setProperty('--at', String(Math.max(0, at)))
  }), [first, wide])
  // Notes drawn in the piano roll can add a row up here. The page then scrolls along, so the roll stays under the pointer.
  const tall = useRef(0)
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured whenever the number of rows changes
  useLayoutEffect(() => {
    const h = grid.current!.offsetHeight, by = tall.current ? h - tall.current : 0, box = grid.current!.closest('.sequence')!
    tall.current = h
    if (!by || document.activeElement?.getAttribute('role') !== 'application') return
    (getComputedStyle(box).overflowY === 'visible' ? document.getElementById('main')! : box).scrollTop += by
  }, [rows.length])
  const here = Number(cell.split(':')[0]) < rows.length && Number(cell.split(':')[1]) < wide && first + Number(cell.split(':')[1]) < pat.length
  const press = (step: number, pitch: number) => {
    const n = pat.notes.find((x) => Math.floor(x.start) === step && x.pitch === pitch)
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
  return <section aria-labelledby="steps-h">
    <div className="bar"><h2 id="steps-h">Steps</h2>
      {pages > 1 && phone && <div className="pager" role="group" aria-label="Step page"><button type="button" className="icon" aria-label="Steps before" disabled={first === 0} onClick={() => turnTo(first - 8)}><CaretLeft size={18} /></button><span role="status">{first + 1}–{last}<span> of {pat.length}</span></span><button type="button" className="icon" aria-label="Steps after" disabled={last >= pat.length} onClick={() => turnTo(first + 8)}><CaretRight size={18} /></button></div>}
      {pages > 1 && !phone && <div className="seg" role="group" aria-label="Step page">{Array.from({ length: pages }, (_, i) => <button key={i} type="button" aria-pressed={i === page} onClick={() => setState({ page: i })}>{i * 16 + 1}–{Math.min(pat.length, i * 16 + 16)}</button>)}</div>}
      {!narrow && adding}
    </div>
    <div className="scroll-x"><div className={phone ? 'steps eight' : 'steps'} ref={grid} role="group" aria-label="Step grid. Press once for a note, again for an accent, again to clear.">
      <div className="steps-head" ref={head} aria-hidden="true" />
      {rows.map((pitch, r) => <div className="steps-row" key={pitch}>
        <button type="button" className="steps-name" onClick={() => hear(pitch)} aria-label={`Hear ${kit ? DRUMS[pitch % 12] : noteName(pitch)}`}>{kit ? DRUMS[pitch % 12] : noteName(pitch)}</button>
        {Array.from({ length: wide }, (_, c) => {
          const step = first + c, n = pat.notes.find((x) => Math.floor(x.start) === step && x.pitch === pitch), off = step >= pat.length
          const held = !n && !off && pat.notes.some((x) => x.pitch === pitch && x.start < step && x.start + x.length > step + 0.3)
          return <button key={c} type="button" data-cell={`${r}:${c}`} disabled={off} className={`step${c % 4 === 0 ? ' beat' : ''}${n && sel.has(n.id) ? ' sel' : ''}`} aria-pressed={!!n} data-on={n ? (n.accent ? 2 : 1) : 0} data-held={held || undefined}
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
  const p = usePart(), pat = p.patterns[p.active], [param, setParamId] = useState('filter.cutoff'), d = mustParam(param)
  const lane = pat.lanes.find((l) => l.param === param), row = useRef<HTMLDivElement>(null), head = useRef<HTMLDivElement>(null), drawing = useRef(false), finger = useRef<{ x: number; y: number } | null>(null), [at, setAt] = useState(0)
  useHead(head, pat.length)
  const base = toNorm(d, p.params[param])
  const draw = (e: React.PointerEvent) => {
    const r = row.current!.getBoundingClientRect(), i = Math.floor(((e.clientX - r.left) / r.width) * pat.length)
    if (i >= 0 && i < pat.length) setLane(param, i, Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height)))
  }
  const text = (i: number) => { const v = lane?.values[i]; return v == null ? 'follows the knob' : formatValue(d, fromNorm(d, v)) }
  return <section aria-labelledby="auto-h">
    <div className="bar"><h2 id="auto-h">Automation</h2>
      <Field label="Control">{(id) => <select id={id} value={param} onChange={(e) => setParamId(e.target.value)}>
        {[...new Set(PARAMS.map((x) => x.module))].map((m) => <optgroup key={m} label={moduleById.get(m)!.name}>{PARAMS.filter((x) => x.module === m).map((x) => <option key={x.id} value={x.id}>{x.name}{pat.lanes.some((l) => l.param === x.id) ? ' (in use)' : ''}</option>)}</optgroup>)}
      </select>}</Field>
      <button type="button" aria-pressed={lane?.smooth ?? true} disabled={!lane} onClick={() => editPattern('', (x) => ({ ...x, lanes: x.lanes.map((l) => (l.param === param ? { ...l, smooth: !l.smooth } : l)) }))}>Glide between steps</button>
      <button type="button" disabled={!lane} onClick={(e) => { endGesture(); editPattern('', (x) => ({ ...x, lanes: x.lanes.filter((l) => l.param !== param) })); refocus(e.currentTarget.parentElement, 'select', 0) }}>Clear</button>
    </div>
    <div className="lane-wrap"><div className="lane" ref={row} style={{ '--n': pat.length } as React.CSSProperties}
      onPointerDown={(e) => {
        endGesture()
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
      {Array.from({ length: pat.length }, (_, i) => {
        const v = lane?.values[i]
        return <div key={i} role="slider" tabIndex={i === Math.min(at, pat.length - 1) ? 0 : -1} aria-label={`${d.name}, step ${i + 1}`} aria-orientation="vertical" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((v ?? base) * 100)} aria-valuetext={text(i)}
          className={v == null ? 'none' : ''} style={{ '--v': v ?? base } as React.CSSProperties} onFocus={() => setAt(i)}
          onKeyDown={(e) => {
            const now = v ?? base
            const next = { ArrowUp: now + 0.05, ArrowDown: now - 0.05, Home: 0, End: 1 }[e.key]
            if (next !== undefined) { e.preventDefault(); setLane(param, i, Math.max(0, Math.min(1, next))) }
            else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); setLane(param, i, null) }
            else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); (row.current!.children[i + (e.key === 'ArrowLeft' ? -1 : 1)] as HTMLElement | undefined)?.focus?.() }
          }} />
      })}
      <div className="head" ref={head} aria-hidden="true" />
    </div>
      <div className="ruler" style={{ '--n': pat.length } as React.CSSProperties} aria-hidden="true">{Array.from({ length: Math.ceil(pat.length / 4) }, (_, i) => <span key={i}>{i * 4 + 1}</span>)}</div>
    </div>
    <p className="help">Draw across the steps, or press Record and turn any knob while the pattern plays. Steps left alone follow the knob.<span className="touch-only"> Swipe the step numbers to reach the rest.</span></p>
  </section>
}

function Song() {
  const { mode, scenes, parts, loopSong } = useStore((s) => s.project), now = useRef<HTMLOListElement>(null)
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
    say(`Scene ${i + 1} deleted`)
    refocus(now.current, '[data-del]', i)
  }
  const add = () => set((s) => [...s, { steps: Math.max(...parts.map((p) => p.patterns[p.active].length)), patterns: parts.map((p) => (p.patterns[p.active].notes.length ? p.active : -1)) }])
  return <section aria-labelledby="song-h">
    <div className="bar"><h2 id="song-h">Song</h2>
      <div className="seg" role="group" aria-label="What plays">
        <button type="button" aria-pressed={mode === 'pattern'} onClick={() => edit('', (p) => ({ ...p, mode: 'pattern' }))}>Loop patterns</button>
        <button type="button" aria-pressed={mode === 'song'} disabled={!scenes.length} onClick={() => edit('', (p) => ({ ...p, mode: 'song' }))}>Play song</button>
      </div>
      <button type="button" aria-pressed={loopSong} onClick={() => edit('', (p) => ({ ...p, loopSong: !p.loopSong }))}>Repeat song</button>
    </div>
    <ol className="scenes" ref={now} tabIndex={-1} aria-label="Scenes">{scenes.map((sc, i) => <li key={i}>
      <b>{i + 1}</b>
      <label><span>Steps</span><select value={sc.steps} onChange={(e) => set((s) => s.map((x, k) => (k === i ? { ...x, steps: Number(e.target.value) } : x)))}>{[...new Set([8, 16, 32, 48, 64, 96, 128, sc.steps])].sort((a, b) => a - b).map((n) => <option key={n}>{n}</option>)}</select></label>
      {parts.map((p, k) => <label key={k}><span>{p.name}</span><select value={sc.patterns[k]} onChange={(e) => set((s) => s.map((x, n) => (n === i ? { ...x, patterns: x.patterns.map((q, m) => (m === k ? Number(e.target.value) : q)) } : x)))}><option value={-1}>Rest</option>{p.patterns.map((_, n) => <option key={n} value={n}>Pattern {n + 1}</option>)}</select></label>)}
      <span className="row">
        <button type="button" className="icon" aria-label={`Move scene ${i + 1} earlier`} data-by={-1} disabled={i === 0} onClick={() => swap(i, -1)}><ArrowUp size={16} /></button>
        <button type="button" className="icon" aria-label={`Move scene ${i + 1} later`} data-by={1} disabled={i === scenes.length - 1} onClick={() => swap(i, 1)}><ArrowDown size={16} /></button>
        <button type="button" className="icon" aria-label={`Duplicate scene ${i + 1}`} disabled={scenes.length >= 64} onClick={() => set((s) => [...s.slice(0, i + 1), structuredClone(s[i]), ...s.slice(i + 1)])}><Copy size={16} /></button>
        <button type="button" className="icon" aria-label={`Delete scene ${i + 1}`} data-del onClick={() => remove(i)}><Trash size={16} /></button>
      </span>
    </li>)}</ol>
    <button type="button" disabled={scenes.length >= 64} onClick={add}><Plus size={16} /> Add scene from current patterns</button>
  </section>
}

const SECTIONS = [['steps', 'Steps'], ['roll', 'Roll'], ['mix', 'Mix'], ['lanes', 'Automation'], ['song', 'Song']] as const
export function Sequence() {
  // Another song starts at the top.
  const loads = useStore((s) => s.loads)
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each song
  useEffect(() => toTop(), [loads])
  // What was selected belongs to the pattern it was in.
  const which = useStore((s) => `${s.loads}:${s.focus}:${s.project.parts[s.focus].active}`), phone = usePhone(), at = useUi((u) => u.section)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `which` is what changes
  useEffect(() => select([]), [which])
  // On a phone, one section at a time: all of them together are eleven screens long.
  if (phone) return <div className="sequence">
    <nav className="sections" aria-label="Sections of Sequence">{SECTIONS.map(([id, name]) => <button key={id} type="button" aria-current={id === at ? 'true' : undefined} onClick={() => { setUi({ section: id }); toTop() }}>{name}</button>)}</nav>
    {at === 'steps' && <div className="plate"><PatternBar /><Steps /><NoteEdit /><PhraseTools /><Ideas /></div>}
    {at === 'roll' && <div className="plate first"><PianoRoll /><NoteEdit /><PatternBar /><div className="bar"><KeyAndScale /></div></div>}
    {at === 'mix' && <Mixer />}
    {at === 'lanes' && <div className="plate"><Automation /></div>}
    {at === 'song' && <div className="plate"><Song /></div>}
  </div>
  // The music comes first: the mixer alone would fill most of the screen.
  return <div className="sequence">
    <div className="plate">
      <PatternBar />
      <Steps />
      <NoteEdit />
      <PhraseTools />
      <Ideas />
      <PianoRoll />
      <div className="bar"><KeyAndScale /></div>
    </div>
    <Mixer />
    <div className="plate"><Automation /></div>
    <div className="plate"><Song /></div>
  </div>
}
