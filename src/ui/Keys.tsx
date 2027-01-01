import type * as React from 'react'
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { DRUMS, isKit } from '../music/kit.ts'
import { degree, inScale, isScale, noteName, noteSpoken } from '../music/theory.ts'
import { PIANO, typedBase } from '../input/keyboard.ts'
import { legends, useLearned } from '../input/layout.ts'
import { DECK } from '../spec/plan.ts'
import { noteOff, noteOn, onKeys, releaseSources } from '../state/engine.ts'
import { state, useStore } from '../state/store.ts'
import { useSolid } from './gesture.ts'
import { useCoarse, useUi } from './ui.ts'

const BLACK = new Set([1, 3, 6, 8, 10])
let press = 0
/**
 * Everything keys and pads have in common: several fingers, sliding, holding, and how hard. The surface keeps each finger until it is lifted, wherever it
 * goes, so the end of a touch can never be missed. Outside the keys a finger is silent; when it comes back, it plays again.
 */
function Surface({ label, className, box, notes, up, first, children }: { label: string; className: string; /** In the order of the page. */ notes: readonly number[]; /** How many places further the one above is. */ up: number; /** Where Tab comes in the first time. */ first?: number; box: React.RefObject<HTMLDivElement | null>; children: (on: ReadonlySet<number>, touch: (n: number) => React.ButtonHTMLAttributes<HTMLButtonElement>) => ReactNode }) {
  const [on, setOn] = useState<ReadonlySet<number>>(new Set())
  /** Every finger that started here, with the note it plays now, if any. */
  const held = useRef(new Map<number, { note: number; src: string; finger: boolean }>())
  useSolid(box)
  // Tab comes in at one key and leaves after it; the arrows go from key to key, as on a real one.
  const [at, setAt] = useState(-1), stop = notes.includes(at) ? at : first !== undefined && notes.includes(first) ? first : notes[0]
  const walk = (e: React.KeyboardEvent, n: number) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: up, ArrowDown: -up, Home: -notes.length, End: notes.length }[e.key]
    if (!by || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    const i = notes.indexOf(n) + by, to = Math.abs(by) === notes.length || Math.abs(by) === 1 ? Math.max(0, Math.min(notes.length - 1, i)) : i
    box.current?.querySelector<HTMLElement>(`[data-note="${notes[to]}"]`)?.focus()
  }
  useEffect(() => onKeys(setOn), [])
  useEffect(() => () => { held.current.clear(); releaseSources('flat:') }, [])
  const under = (e: React.PointerEvent) => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-note]')
    if (!el || !box.current?.contains(el)) return null
    const r = el.getBoundingClientRect(), base = state().touchVelocity
    return { note: Number(el.dataset.note), vel: useUi.getState().dynamic ? Math.max(0.05, Math.min(1, base * (0.55 + 0.6 * ((e.clientY - r.top) / r.height)))) : base }
  }
  const lift = (id: number) => { const h = held.current.get(id); held.current.delete(id); if (h && h.note >= 0) noteOff(h.src) }
  const end = (e: React.PointerEvent) => lift(e.pointerId)
  return (
    <div ref={box} className={className} role="group" aria-label={label}
      onPointerDown={(e) => {
        const x = under(e)
        if (!x || e.button) return
        e.preventDefault()
        // The first finger on the glass: whatever another finger still holds here was never reported as lifted.
        if (e.pointerType === 'touch' && e.isPrimary) for (const [id, h] of held.current) if (h.finger) lift(id)
        try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* Lifted already. */ }
        const src = `flat:${++press}`
        held.current.set(e.pointerId, { note: x.note, src, finger: e.pointerType === 'touch' })
        noteOn(src, x.note, x.vel)
      }}
      onPointerMove={(e) => {
        const was = held.current.get(e.pointerId)
        if (!was) return
        const x = under(e), note = x?.note ?? -1
        if (note === was.note) return
        was.note = note
        if (x) noteOn(was.src, x.note, x.vel); else noteOff(was.src)
      }}
      onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
      {children(on, (n) => ({
        type: 'button', 'data-note': n, 'aria-label': noteSpoken(n), tabIndex: n === stop ? 0 : -1, onFocus: () => setAt(n),
        onKeyDown: (e) => { walk(e, n); if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); noteOn(`flat:k${n}`, n, state().touchVelocity) } },
        onKeyUp: (e) => { if (e.key === 'Enter' || e.key === ' ') noteOff(`flat:k${n}`) },
        onBlur: () => noteOff(`flat:k${n}`),
        // A screen reader may send a bare click, without a pointer.
        onClick: (e) => { if (e.detail === 0) { noteOn(`flat:c${n}`, n, state().touchVelocity); setTimeout(() => noteOff(`flat:c${n}`), 300) } },
      } as React.ButtonHTMLAttributes<HTMLButtonElement>))}
    </div>
  )
}
const useScale = () => {
  const key = useStore((s) => s.project.key), raw = useStore((s) => s.project.scale)
  return { key, scale: isScale(raw) ? raw : 'chromatic' as const }
}
/** Semitones from a C to each of its white keys. */
const WHITE = [0, 2, 4, 5, 7, 9, 11]
/** A cap, as a part of its pitch: the same for both rows, on the page and on the instrument. */
const CAP = DECK.keys.blackW / DECK.keys.whitePitch
/** How wide a white key should be: a fingertip on a touch screen, less for a mouse. */
const KEY = { touch: 43, mouse: 35 }
/** More keys that are narrower, or fewer that are wider, for those who want that. */
export type KeySize = 'large' | 'normal' | 'small'
const SIZES: Record<KeySize, number> = { large: 1.35, normal: 1, small: 0.68 }
/**
 * What the keyboard on the screen shows: as many keys as fit at a width that can be played, one to five octaves, from a C to a white key. Where there is
 * room for more than three octaves, it starts one lower, so that the letter keys stay near the middle.
 */
export function span(width: number, octave: number, touch: boolean, size: KeySize = 'normal') {
  const whites = Math.max(7, Math.min(size === 'small' ? 52 : 36, Math.round(width / ((touch ? KEY.touch : KEY.mouse) * SIZES[size])))), count = Math.floor((whites - 1) / 7) * 12 + WHITE[(whites - 1) % 7] + 1
  const from = Math.min(120, Math.max(0, 48 + octave * 12 - (whites > 24 ? 12 : 0)))
  return { from, count: Math.min(count, 128 - from) }
}
/** Which keys are on the screen, for those who name them. */
export const useShown = create<{ from: number; count: number }>()(() => ({ from: 48, count: 15 }))
/** The row above another. It never runs out of keys: near the top it starts lower and ends on the last note, so both rows share some. */
export function higher(below: { from: number; count: number }, step: number) {
  const last = 128 - below.count, top = BLACK.has(last % 12) ? last - 1 : last, from = Math.min(below.from + step, top)
  return { from, count: from === top ? 128 - from : below.count }
}
/** The same for the large keyboard, whose two rows count as one range. */
export const useRange = create<{ from: number; count: number }>()(() => ({ from: 48, count: 24 }))
/** Flat keyboard for touch screens and for browsers without WebGL. Fingers can slide across it. */
export function Keys({ row = 0, full }: { row?: number; full?: boolean }) {
  const octave = useStore((s) => s.octave), box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(0), touch = useCoarse(), mode = useStore((s) => s.mode)
  useLayoutEffect(() => {
    const el = box.current?.parentElement
    if (!el) return
    const w = new ResizeObserver(() => setWidth(full ? el.clientWidth : box.current?.clientWidth ?? 0))
    w.observe(full ? el : box.current!)
    return () => w.disconnect()
  }, [full])
  // Views leave different room for the keys. The observer alone answers one frame late, and that frame showed the old number of keys squeezed or stretched.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the view is the reason to measure again
  useLayoutEffect(() => setWidth((full ? box.current?.parentElement : box.current)?.clientWidth ?? 0), [mode])
  // The first note of the key always has its sign. The others are marked while the keys are held to them.
  const lock = useStore((s) => s.lock)
  const { key, scale } = useScale(), size = useUi((u) => u.keySize), typing = useUi((u) => u.typing), layout = useUi((u) => u.layout), learned = useLearned((s) => s.names)
  const first = span(width || 390, octave, touch, size), rowStep = Math.max(12, Math.floor((first.count + 1) / 12) * 12)
  const { from, count } = row ? higher(first, rowStep) : { from: first.from, count: Math.max(0, Math.min(first.count, 128 - first.from)) }
  useLayoutEffect(() => { if (!full) useShown.setState({ from, count }); else if (!row) useRange.setState({ from, count: rowStep + first.count }) }, [full, row, from, count, rowStep, first.count])
  // Which letter plays which key, where there is a computer keyboard to play with.
  const base = typedBase(octave), names = typing && !touch ? legends(layout, learned, navigator.language) : null, letter = new Map(names ? Object.entries(PIANO).map(([code, n]) => [base + n, names[code]]) : [])
  const notes = Array.from({ length: count }, (_, i) => from + i), whites = notes.filter((n) => !BLACK.has(n % 12))
  if (!count) return <div ref={box} />
  return <Surface label={row ? 'Keyboard, higher keys' : 'Keyboard'} className="keys" box={box} notes={notes} up={12} first={notes.find((n) => n >= 60 && n % 12 === 0)}>{(on, touch) => notes.map((n) => {
    const black = BLACK.has(n % 12), w = whites.filter((x) => x < n).length, fits = lock && scale !== 'chromatic' && inScale(n, key, scale)
    return (
      <button key={n} {...touch(n)} className={`${black ? 'bk' : 'wk'}${on.has(n) ? ' on' : ''}${fits ? ' fits' : ''}${(n - key + 120) % 12 === 0 ? ' root' : ''}`}
        style={{ left: `${((black ? w - CAP / 2 : w) / whites.length) * 100}%`, width: `${((black ? CAP : 1) / whites.length) * 100}%` }}>
        {letter.has(n) && <i className="kb" data-key={letter.get(n)} />}
        {n % 12 === 0 && <span>{noteName(n)}</span>}
      </button>
    )
  })}</Surface>
}
/** Sixteen notes of the project's scale, or the twelve drums when the sound is the kit. Low notes are at the bottom. In two rows, each going up from left to right, as the front edge is low and wide. */
export function Pads({ from }: { from: number }) {
  const { key, scale } = useScale(), kit = useStore((s) => isKit(s.project.parts[s.focus])), box = useRef<HTMLDivElement>(null), wide = kit ? 6 : 8
  const root = from + ((key - from) % 12 + 12) % 12
  const notes = kit ? Array.from({ length: 12 }, (_, i) => 60 + i) : Array.from({ length: 16 }, (_, i) => degree(root, i, key, scale))
  const rows = Array.from({ length: Math.ceil(notes.length / wide) }, (_, r) => notes.slice(r * wide, r * wide + wide)).reverse()
  return <Surface label={kit ? 'Drum pads' : 'Pads'} className={`pads by${wide}`} box={box} notes={rows.flat()} up={-wide} first={notes[0]}>{(on, touch) => rows.flat().map((n) => (
    <button key={n} {...touch(n)} aria-label={kit ? DRUMS[n % 12] : noteSpoken(n)} className={`${on.has(n) ? 'on' : ''}${!kit && (n - key + 120) % 12 === 0 ? ' root' : ''}`}>{kit ? DRUMS[n % 12] : noteName(n)}</button>
  ))}</Surface>
}
