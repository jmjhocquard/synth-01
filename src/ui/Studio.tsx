import type * as React from 'react'
import { ArrowDown } from '@phosphor-icons/react/dist/csr/ArrowDown'
import { ArrowUp } from '@phosphor-icons/react/dist/csr/ArrowUp'
import { Copy } from '@phosphor-icons/react/dist/csr/Copy'
import { Plus } from '@phosphor-icons/react/dist/csr/Plus'
import { Trash } from '@phosphor-icons/react/dist/csr/Trash'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import type { Note, Scene } from '../dsp/score.ts'
import { SCALES, inScale, isScale, noteName, noteSpoken } from '../music/theory.ts'
import { MAX_PATTERNS } from '../project/schema.ts'
import { moduleById, mustParam } from '../spec/instrument.ts'
import { clamp, formatValue, fromNorm, toNorm } from '../spec/values.ts'
import { noteOff, noteOn } from '../state/engine.ts'
import { AUTOMATABLE as PARAMS, addNote, changeNotes, choosePattern, edit, editPart, editPattern, endGesture, pattern, removeNotes, say, setFocus, setLane, setPatternLength, setState, state, useStore } from '../state/store.ts'
import { Field, Slide } from './parts.tsx'
import { refocus, useUi } from './ui.ts'

const usePart = () => useStore((s) => s.project.parts[s.focus])
const DRUMS: Record<number, string> = { 0: 'Kick', 1: 'Rim', 2: 'Snare', 3: 'Clap', 4: 'Low tom', 5: 'Mid tom', 6: 'Closed hat', 7: 'High tom', 8: 'Shaker', 9: 'Crash', 10: 'Open hat', 11: 'Bell' }
const isKit = (p: { params: Record<string, number> }) => p.params['mixer.sampler'] > 0 && p.params['sampler.sample'] === 4
let previewed = 0
function hear(pitch: number, velocity = 0.7) {
  if (state().playing || host.state !== 'running') return
  const id = `edit:${++previewed}`
  noteOn(id, pitch, velocity)
  setTimeout(() => noteOff(id), 180)
}
/** Position in the active pattern, or -1. Mirrors the kernel, including song mode. */
export function patternHead(): number {
  const f = host.tele, s = state(), p = s.project.parts[s.focus]
  if (!s.playing || f[TELE.countIn] > 0) return -1
  const pos = host.position(s.project.tempo)
  if (s.project.mode === 'pattern') return pos % p.patterns[p.active].length
  let at = 0
  for (const sc of s.project.scenes) {
    if (pos < at + sc.steps) return sc.patterns[s.focus] === p.active ? (pos - at) % p.patterns[p.active].length : -1
    at += sc.steps
  }
  return -1
}
/** Moves a line across an editor without re-rendering it. */
function useHead(ref: React.RefObject<HTMLElement | null>, len: number) {
  useEffect(() => host.onTele(() => {
    const el = ref.current
    if (!el) return
    const p = patternHead()
    el.style.opacity = p < 0 ? '0' : '1'
    el.style.left = `${(p / len) * 100}%`
  }), [ref, len])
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
    </fieldset>
  ))}</div>
}

function PatternBar() {
  const p = usePart(), cur = p.patterns[p.active], swing = useStore((s) => s.project.swing)
  const copy = () => {
    const to = p.patterns.findIndex((x, i) => i !== p.active && !x.notes.length && !x.lanes.length), at = to >= 0 ? to : p.patterns.length
    if (at >= MAX_PATTERNS) return say('All eight patterns are in use')
    editPart('', (x) => { const patterns = [...x.patterns]; patterns[at] = structuredClone(x.patterns[x.active]); return { ...x, patterns, active: at } })
    say(`Copied to pattern ${at + 1}`)
  }
  return <div className="bar" role="group" aria-label="Pattern">
    <div className="seg">{Array.from({ length: MAX_PATTERNS }, (_, i) => (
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
  const p = usePart(), pat = p.patterns[p.active], page = useStore((s) => s.page), kit = isKit(p)
  const key = useStore((s) => s.project.key), scale = useStore((s) => s.project.scale)
  const [added, setAdded] = useState(0), [choice, setChoice] = useState(''), [cell, setCell] = useState('0:0'), keep = keepOf(p)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `added` stands for changes inside the set
  const rows = useMemo(() => [...new Set([...pat.notes.map((n) => n.pitch), ...keep])].sort((a, b) => b - a), [pat.notes, keep, added])
  const addRow = () => {
    if (!choice) return say('Choose a note first')
    keep.add(Number(choice))
    setAdded((n) => n + 1)
    setChoice('')
    say(`Row added for ${kit ? DRUMS[Number(choice) % 12] : noteSpoken(Number(choice))}`)
  }
  const head = useRef<HTMLDivElement>(null), grid = useRef<HTMLDivElement>(null)
  useEffect(() => host.onTele(() => {
    const el = head.current
    if (!el) return
    const at = Math.floor(patternHead()) - page * 16
    el.style.opacity = at >= 0 && at < 16 ? '1' : '0'
    el.style.setProperty('--at', String(Math.max(0, at)))
  }), [page])
  // Notes drawn in the piano roll can add a row up here. The page then scrolls along, so the roll stays under the pointer.
  const tall = useRef(0)
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured whenever the number of rows changes
  useLayoutEffect(() => {
    const h = grid.current!.offsetHeight, by = tall.current ? h - tall.current : 0, box = grid.current!.closest('.studio')!
    tall.current = h
    if (!by || document.activeElement?.getAttribute('role') !== 'application') return
    if (getComputedStyle(box).overflowY === 'visible') window.scrollBy({ top: by, behavior: 'instant' }); else box.scrollTop += by
  }, [rows.length])
  const pages = Math.ceil(pat.length / 16), first = page * 16
  const here = Number(cell.split(':')[0]) < rows.length && first + Number(cell.split(':')[1]) < pat.length
  const press = (step: number, pitch: number) => {
    const n = pat.notes.find((x) => Math.floor(x.start) === step && x.pitch === pitch)
    endGesture()
    keep.add(pitch)
    if (!n) { addNote({ start: step, pitch, length: 0.9 }); hear(pitch) } else if (!n.accent) changeNotes(new Set([n.id]), (x) => ({ ...x, accent: true }), '')
    else removeNotes(new Set([n.id]))
  }
  const move = (e: React.KeyboardEvent, r: number, c: number) => {
    const d = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key]
    if (!d) return
    e.preventDefault()
    grid.current?.querySelector<HTMLElement>(`[data-cell="${r + d[0]}:${c + d[1]}"]`)?.focus()
  }
  const free = Array.from({ length: 61 }, (_, i) => 24 + i).filter((n) => !rows.includes(n) && (kit ? n >= 60 && n < 72 : isScale(scale) ? inScale(n, key, scale) : true)).reverse()
  return <section aria-labelledby="steps-h">
    <div className="bar"><h2 id="steps-h">Steps</h2>
      {pages > 1 && <div className="seg" role="group" aria-label="Step page">{Array.from({ length: pages }, (_, i) => <button key={i} type="button" aria-pressed={i === page} onClick={() => setState({ page: i })}>{i * 16 + 1}–{Math.min(pat.length, i * 16 + 16)}</button>)}</div>}
      <Field label="Row">{(id) => <select id={id} value={choice} onChange={(e) => setChoice(e.target.value)}><option value="">Note</option>{free.map((n) => <option key={n} value={n}>{kit ? DRUMS[n % 12] : noteName(n)}</option>)}</select>}</Field>
      <button type="button" onClick={addRow}><Plus size={16} /> Add row</button>
    </div>
    <div className="scroll-x"><div className="steps" ref={grid} role="group" aria-label="Step grid. Press once for a note, again for an accent, again to clear.">
      <div className="steps-head" ref={head} aria-hidden="true" />
      {rows.map((pitch, r) => <div className="steps-row" key={pitch}>
        <button type="button" className="steps-name" onClick={() => hear(pitch)} aria-label={`Hear ${kit ? DRUMS[pitch % 12] : noteName(pitch)}`}>{kit ? DRUMS[pitch % 12] : noteName(pitch)}</button>
        {Array.from({ length: 16 }, (_, c) => {
          const step = first + c, n = pat.notes.find((x) => Math.floor(x.start) === step && x.pitch === pitch), off = step >= pat.length
          return <button key={c} type="button" data-cell={`${r}:${c}`} disabled={off} className={`step${c % 4 === 0 ? ' beat' : ''}`} aria-pressed={!!n} data-on={n ? (n.accent ? 2 : 1) : 0}
            tabIndex={`${r}:${c}` === cell || (r + c === 0 && !here) ? 0 : -1} onFocus={() => setCell(`${r}:${c}`)} onKeyDown={(e) => move(e, r, c)} onClick={() => press(step, pitch)}
            style={n ? { '--v': n.velocity } as React.CSSProperties : undefined}
            aria-label={`${kit ? DRUMS[pitch % 12] : noteSpoken(pitch)}, step ${step + 1}${n ? (n.accent ? ', accented' : ', on') : ''}`} />
        })}
      </div>)}
    </div></div>
  </section>
}

const LOW = 24, HIGH = 96, ROW = 14
type Grab = { kind: 'move' | 'size' | 'box'; x: number; y: number; from: Note[]; step: number; pitch: number; moved: boolean }
function PianoRoll() {
  const p = usePart(), pat = p.patterns[p.active], quant = useUi((u) => u.quantize)
  const key = useStore((s) => s.project.key), raw = useStore((s) => s.project.scale), scale = isScale(raw) ? raw : 'chromatic', kit = isKit(p)
  const [sel, setSel] = useState<ReadonlySet<number>>(new Set()), [cur, setCur] = useState({ step: 0, pitch: 60 }), [box, setBox] = useState<[number, number, number, number] | null>(null)
  const grab = useRef<Grab | null>(null), svg = useRef<SVGSVGElement>(null), head = useRef<HTMLDivElement>(null), scroller = useRef<HTMLDivElement>(null)
  useHead(head, pat.length)
  const H = (HIGH - LOW + 1) * ROW, len = pat.length, unit = quant || 0.25
  const focus = useStore((x) => x.focus), loads = useStore((x) => x.loads)
  // biome-ignore lint/correctness/useExhaustiveDependencies: centre once per pattern, not after every note
  useEffect(() => {
    const ns = pat.notes.map((n) => n.pitch), mid = ns.length ? (Math.min(...ns) + Math.max(...ns)) / 2 : 62, el = scroller.current
    if (el) el.scrollTop = (HIGH - mid) * ROW - el.clientHeight / 2
    setSel(new Set())
  }, [p.active, focus, loads])
  const chosen = pat.notes.filter((n) => sel.has(n.id)), one = chosen[0]
  const at = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect()
    return { step: ((e.clientX - r.left) / r.width) * len, pitch: HIGH - Math.floor((e.clientY - r.top) / ROW) }
  }
  const snapTo = (v: number) => (quant ? Math.round(v / quant) * quant : v)
  const down = (e: React.PointerEvent) => {
    if (e.button) return
    const q = at(e), el = (e.target as Element).closest<SVGElement>('[data-id]'), n = el && pat.notes.find((x) => x.id === Number(el.dataset.id))
    svg.current!.setPointerCapture(e.pointerId)
    svg.current!.focus()
    endGesture()
    if (n) {
      const next = sel.has(n.id) ? sel : e.shiftKey ? new Set([...sel, n.id]) : new Set([n.id])
      setSel(next)
      const edge = (e.target as Element).classList.contains('grip')
      grab.current = { kind: edge ? 'size' : 'move', x: q.step, y: q.pitch, from: pat.notes.filter((x) => next.has(x.id)), step: q.step, pitch: q.pitch, moved: false }
      setCur({ step: Math.floor(n.start), pitch: n.pitch })
      hear(n.pitch, n.velocity)
    } else grab.current = { kind: 'box', x: q.step, y: q.pitch, from: [], step: q.step, pitch: q.pitch, moved: false }
  }
  const drag = (e: React.PointerEvent) => {
    const g = grab.current
    if (!g) return
    const q = at(e), dx = q.step - g.x, dy = q.pitch - g.y
    if (Math.abs(dx) * (svg.current!.clientWidth / len) > 4 || dy) g.moved = true
    if (!g.moved) return
    if (g.kind === 'box') return setBox([Math.min(g.x, q.step), Math.min(g.y, q.pitch), Math.max(g.x, q.step), Math.max(g.y, q.pitch)])
    const was = new Map(g.from.map((n) => [n.id, n])), lo = -Math.min(...g.from.map((n) => n.start))
    const ds = Math.max(lo, snapTo(dx))
    changeNotes(new Set(was.keys()), (n) => {
      const o = was.get(n.id)!
      return g.kind === 'size' ? { ...n, length: Math.min(64, Math.max(unit / 2, o.length + snapTo(dx))) }
        : { ...n, start: Math.min(len - 0.05, o.start + ds), pitch: Math.max(0, Math.min(127, o.pitch + dy)) }
    }, 'roll')
  }
  const up = (e: React.PointerEvent) => {
    const g = grab.current
    grab.current = null
    endGesture()
    if (!g) return
    if (g.kind === 'box') {
      if (box) setSel(new Set(pat.notes.filter((n) => n.start < box[2] && n.start + n.length > box[0] && n.pitch >= box[1] && n.pitch <= box[3]).map((n) => n.id)))
      else if (sel.size > 1 && !e.shiftKey) setSel(new Set())
      else {
        const start = quant ? Math.floor(g.step / quant) * quant : g.step, id = addNote({ start, pitch: g.pitch, length: Math.max(unit, 1) * 0.95 })
        if (id > 0) { setSel(new Set([id])); setCur({ step: Math.floor(start), pitch: g.pitch }); hear(g.pitch) }
      }
      setBox(null)
    }
  }
  const describe = (step: number, pitch: number) => {
    const n = pattern().notes.find((x) => x.pitch === pitch && x.start < step + 1 && x.start + x.length > step)
    say(`${noteSpoken(pitch)}, step ${step + 1}, ${n ? 'note' : 'empty'}`)
  }
  const show = (pitch: number) => {
    const el = scroller.current, y = (HIGH - pitch) * ROW
    if (el && (y < el.scrollTop || y > el.scrollTop + el.clientHeight - ROW * 2)) el.scrollTop = y - el.clientHeight / 2
  }
  // A finger on a note moves the note; anywhere else it scrolls. Only a cancelled touchstart does that in every browser.
  useEffect(() => {
    const el = svg.current!, f = (e: TouchEvent) => { if ((e.target as Element).closest('[data-id]')) e.preventDefault() }
    el.addEventListener('touchstart', f, { passive: false })
    return () => el.removeEventListener('touchstart', f)
  }, [])
  const shift = (key: string, by: (n: Note) => Partial<Note>) => changeNotes(sel, (n) => ({ ...n, ...by(n) }), key)
  const keyed = (e: React.KeyboardEvent) => {
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]
    if (arrow) {
      e.preventDefault()
      if (sel.size && e.shiftKey) {
        const k = one!.id, starts = chosen.map((n) => n.start), pitches = chosen.map((n) => n.pitch)
        // The group stops at an edge as a whole, so its rhythm and its chords survive.
        const right = clamp(arrow[0] * unit, -Math.min(...starts), Math.max(0, len - 0.05 - Math.max(...starts))), up = clamp(arrow[1], -Math.min(...pitches), 127 - Math.max(...pitches))
        changeNotes(sel, (n) => ({ ...n, start: n.start + right, pitch: n.pitch + up }), 'roll')
        const n = pattern().notes.find((x) => x.id === k)!
        setCur({ step: Math.floor(n.start), pitch: n.pitch })
        show(n.pitch)
        return say(`${sel.size > 1 ? `${sel.size} notes, first at ` : ''}${noteSpoken(n.pitch)}, step ${Math.round((n.start + 1) * 100) / 100}`)
      }
      const step = Math.max(0, Math.min(len - 1, cur.step + arrow[0])), pitch = Math.max(LOW, Math.min(HIGH, cur.pitch + arrow[1]))
      setCur({ step, pitch })
      describe(step, pitch)
      return show(pitch)
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      const n = pat.notes.find((x) => x.pitch === cur.pitch && x.start < cur.step + 1 && x.start + x.length > cur.step)
      if (n) { setSel(new Set([n.id])); say(`Selected ${noteSpoken(n.pitch)}`) } else { const id = addNote({ start: cur.step, pitch: cur.pitch, length: 0.95 }); setSel(new Set([id])); hear(cur.pitch); say(`Added ${noteSpoken(cur.pitch)}`) }
    } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (sel.size) { say(`Deleted ${sel.size}`); removeNotes(sel); setSel(new Set()) } }
    else if (e.key === 'Escape') setSel(new Set())
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); setSel(new Set(pat.notes.map((n) => n.id))); say(`${pat.notes.length} selected`) }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && chosen.length) {
      e.preventDefault()
      const lo = Math.min(...chosen.map((n) => n.start)), hi = Math.max(...chosen.map((n) => n.start + n.length)), by = Math.max(1, Math.ceil(hi - lo)), ids: number[] = []
      for (const n of chosen) if (n.start + by < len) ids.push(addNote({ ...n, start: n.start + by }, 'dup'))
      endGesture()
      if (ids.length) setSel(new Set(ids))
    }
  }
  const set = (k: string, f: (n: Note) => Note) => changeNotes(sel, f, k)
  return <section aria-labelledby="roll-h">
    <div className="bar"><h2 id="roll-h">Piano roll</h2>
      <Field label="Grid">{(id) => <select id={id} value={quant} onChange={(e) => useUi.setState({ quantize: Number(e.target.value) })}><option value={4}>1/4</option><option value={2}>1/8</option><option value={1}>1/16</option><option value={0.5}>1/32</option><option value={0}>Free</option></select>}</Field>
      <button type="button" disabled={!pat.notes.length || !quant} onClick={() => { const ids = sel.size ? sel : new Set(pat.notes.map((n) => n.id)); endGesture(); changeNotes(ids, (n) => ({ ...n, start: Math.min(len - unit, Math.round(n.start / unit) * unit) }), '') }}>Quantize</button>
    </div>
    <div className="roll" ref={scroller} style={{ '--h': `${H}px` } as React.CSSProperties}>
      <div className="roll-keys" aria-hidden="true">{Array.from({ length: HIGH - LOW + 1 }, (_, i) => HIGH - i).map((n) => <div key={n} className={[1, 3, 6, 8, 10].includes(n % 12) ? 'b' : ''}>{kit && n >= 60 && n < 72 ? DRUMS[n % 12] : n % 12 === 0 ? noteName(n) : ''}</div>)}</div>
      <div className="roll-grid" style={{ minWidth: len * 17 }}>
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the editor is one composite widget */}
        <svg ref={svg} width="100%" height={H} viewBox={`0 0 ${len} ${HIGH - LOW + 1}`} preserveAspectRatio="none" tabIndex={0} role="application"
          aria-label="Piano roll. Arrow keys move the cursor, Enter adds or selects a note, Shift with arrows moves it, Delete removes it."
          onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={() => { grab.current = null; setBox(null); endGesture() }} onKeyDown={keyed}>
          {Array.from({ length: HIGH - LOW + 1 }, (_, i) => HIGH - i).map((n) => <rect key={n} x={0} y={HIGH - n} width={len} height={1} className={`rr${inScale(n, key, scale) ? ' in' : ''}${(n - key + 120) % 12 === 0 ? ' root' : ''}`} />)}
          {Array.from({ length: len + 1 }, (_, i) => <line key={i} x1={i} x2={i} y1={0} y2={HIGH - LOW + 1} className={i % 16 === 0 ? 'l1' : i % 4 === 0 ? 'l2' : 'l3'} vectorEffect="non-scaling-stroke" />)}
          <rect x={cur.step} y={HIGH - cur.pitch} width={1} height={1} className="cur" vectorEffect="non-scaling-stroke" />
          {pat.notes.filter((n) => n.pitch >= LOW && n.pitch <= HIGH && n.start < len).map((n) => <g key={n.id} data-id={n.id}>
            <rect x={n.start} y={HIGH - n.pitch + 0.06} width={Math.min(n.length, len - n.start)} height={0.88} className={`nt${sel.has(n.id) ? ' sel' : ''}${n.accent ? ' acc' : ''}`} style={{ opacity: 0.45 + n.velocity * 0.55 }} vectorEffect="non-scaling-stroke" />
            <rect x={n.start + Math.max(n.length * 0.6, n.length - 0.35)} y={HIGH - n.pitch} width={Math.min(0.45, n.length * 0.4)} height={1} className="grip" />
          </g>)}
          {box && <rect x={box[0]} y={HIGH - box[3]} width={box[2] - box[0]} height={box[3] - box[1] + 1} className="lasso" vectorEffect="non-scaling-stroke" />}
        </svg>
        <div className="head" ref={head} aria-hidden="true" />
      </div>
    </div>
    <div className="note-edit" role="group" aria-label="Selected notes">
      {one ? <>
        <p>{sel.size === 1 ? `${noteName(one.pitch)} at step ${Math.round((one.start + 1) * 100) / 100}` : `${sel.size} notes`}</p>
        <Slide label="Pitch" value={one.pitch} min={0} max={127} step={1} text={noteName(one.pitch)} onChange={(v) => shift('pitch', (n) => ({ pitch: Math.max(0, Math.min(127, n.pitch + v - one.pitch)) }))} />
        <Slide label="Start" value={one.start} min={0} max={Math.max(unit, len - unit)} step={unit} text={`step ${Math.round((one.start + 1) * 100) / 100}`} onChange={(v) => shift('start', (n) => ({ start: Math.max(0, Math.min(len - 0.05, n.start + v - one.start)) }))} />
        <Slide label="Velocity" value={one.velocity} min={0.05} max={1} step={0.01} text={`${Math.round(one.velocity * 127)}`} onChange={(velocity) => set('vel', (n) => ({ ...n, velocity }))} />
        <Slide label="Length" value={Math.min(16, one.length)} min={0.1} max={16} step={0.05} text={`${one.length.toFixed(2)} steps`} onChange={(length) => set('len', (n) => ({ ...n, length }))} />
        <Slide label="Chance" value={one.probability} min={0} max={1} step={0.05} text={`${Math.round(one.probability * 100)}%`} onChange={(probability) => set('prob', (n) => ({ ...n, probability }))} />
        <button type="button" aria-pressed={one.accent} onClick={() => { endGesture(); set('', (n) => ({ ...n, accent: !one.accent })) }}>Accent</button>
        <button type="button" onClick={() => { say(`Deleted ${sel.size} ${sel.size === 1 ? 'note' : 'notes'}`); removeNotes(sel); setSel(new Set()); svg.current?.focus() }}>Delete</button>
      </> : <p>Press the grid to add a note. Drag across empty space to select several.</p>}
    </div>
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
    <p className="help">Draw across the steps. Steps left alone follow the knob.<span className="touch-only"> Swipe the step numbers to reach the rest.</span></p>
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

export function Studio() {
  const key = useStore((s) => s.project.key), scale = useStore((s) => s.project.scale)
  return <div className="studio">
    <Mixer />
    <div className="plate">
      <PatternBar />
      <Steps />
    </div>
    <div className="plate"><PianoRoll />
      <div className="bar">
        <Field label="Key">{(id) => <select id={id} value={key} onChange={(e) => edit('', (p) => ({ ...p, key: Number(e.target.value) }))}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{noteName(i + 60).replace(/\d/, '')}</option>)}</select>}</Field>
        <Field label="Scale">{(id) => <select id={id} value={scale} onChange={(e) => edit('', (p) => ({ ...p, scale: e.target.value }))}>{Object.entries(SCALES).map(([k, s]) => <option key={k} value={k}>{s.name}</option>)}</select>}</Field>
      </div>
    </div>
    <div className="plate"><Automation /></div>
    <div className="plate"><Song /></div>
  </div>
}
