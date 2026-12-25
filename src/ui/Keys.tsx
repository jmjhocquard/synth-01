import type * as React from 'react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { DRUMS, isKit } from '../music/kit.ts'
import { degree, inScale, isScale, noteName, noteSpoken } from '../music/theory.ts'
import { noteOff, noteOn, onKeys, releaseSources } from '../state/engine.ts'
import { state, useStore } from '../state/store.ts'
import { useUi } from './ui.ts'

const BLACK = new Set([1, 3, 6, 8, 10])
let press = 0
/** Everything keys and pads have in common: several fingers, sliding, holding, and how hard. */
function Surface({ label, className, children }: { label: string; className: string; children: (on: ReadonlySet<number>, touch: (n: number) => React.ButtonHTMLAttributes<HTMLButtonElement>) => ReactNode }) {
  const [on, setOn] = useState<ReadonlySet<number>>(new Set()), hold = useUi((u) => u.hold)
  const box = useRef<HTMLDivElement>(null), held = useRef(new Map<number, { note: number; src: string }>())
  useEffect(() => onKeys(setOn), [])
  useEffect(() => () => releaseSources('flat:'), [])
  // biome-ignore lint/correctness/useExhaustiveDependencies: letting go of Hold ends what it held
  useEffect(() => () => releaseSources('flat:'), [hold])
  const under = (e: React.PointerEvent) => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-note]')
    if (!el || !box.current?.contains(el)) return null
    const r = el.getBoundingClientRect(), base = state().touchVelocity
    return { note: Number(el.dataset.note), vel: useUi.getState().dynamic ? Math.max(0.05, Math.min(1, base * (0.55 + 0.6 * ((e.clientY - r.top) / r.height)))) : base }
  }
  const play = (id: number, x: { note: number; vel: number }) => {
    const src = `flat:${++press}`
    held.current.set(id, { note: x.note, src })
    noteOn(src, x.note, x.vel)
  }
  const lift = (e: React.PointerEvent) => { const h = held.current.get(e.pointerId); if (held.current.delete(e.pointerId) && !hold) noteOff(h!.src) }
  return (
    <div ref={box} className={className} role="group" aria-label={label}
      onPointerDown={(e) => {
        const x = under(e)
        if (!x || e.button) return
        e.preventDefault()
        ;(e.target as HTMLElement).releasePointerCapture?.(e.pointerId)
        // With Hold on, a new chord replaces the one that was held.
        if (hold && !held.current.size) releaseSources('flat:')
        play(e.pointerId, x)
      }}
      onPointerMove={(e) => {
        const was = held.current.get(e.pointerId), x = was && under(e)
        if (x && x.note !== was.note) { noteOff(was.src); play(e.pointerId, x) }
      }}
      onPointerUp={lift} onPointerCancel={lift} onPointerLeave={lift}>
      {children(on, (n) => ({
        type: 'button', 'data-note': n, 'aria-label': noteSpoken(n),
        onKeyDown: (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); noteOn(`flat:k${n}`, n, state().touchVelocity) } },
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
/** Flat keyboard for touch screens and for browsers without WebGL. Fingers can slide across it. */
export function Keys({ from, count }: { from: number; count: number }) {
  const { key, scale } = useScale()
  const notes = Array.from({ length: count }, (_, i) => from + i), whites = notes.filter((n) => !BLACK.has(n % 12))
  return <Surface label="Keyboard" className="keys">{(on, touch) => notes.map((n) => {
    const black = BLACK.has(n % 12), w = whites.filter((x) => x < n).length, fits = scale !== 'chromatic' && inScale(n, key, scale)
    return (
      <button key={n} {...touch(n)} className={`${black ? 'bk' : 'wk'}${on.has(n) ? ' on' : ''}${fits ? ' fits' : ''}${(n - key + 120) % 12 === 0 ? ' root' : ''}`}
        style={{ left: `${((black ? w - 0.3 : w) / whites.length) * 100}%`, width: `${((black ? 0.6 : 1) / whites.length) * 100}%` }}>
        {n % 12 === 0 && <span>{noteName(n)}</span>}
      </button>
    )
  })}</Surface>
}
/** Sixteen notes of the project's scale, or the twelve drums when the sound is the kit. Low notes are at the bottom. */
export function Pads({ from }: { from: number }) {
  const { key, scale } = useScale(), kit = useStore((s) => isKit(s.project.parts[s.focus]))
  const root = from + ((key - from) % 12 + 12) % 12
  const notes = kit ? Array.from({ length: 12 }, (_, i) => 60 + i) : Array.from({ length: 16 }, (_, i) => degree(root, i, key, scale))
  const rows = Array.from({ length: Math.ceil(notes.length / 4) }, (_, r) => notes.slice(r * 4, r * 4 + 4)).reverse()
  return <Surface label={kit ? 'Drum pads' : 'Pads'} className="pads">{(on, touch) => rows.flat().map((n) => (
    <button key={n} {...touch(n)} aria-label={kit ? DRUMS[n % 12] : noteSpoken(n)} className={`${on.has(n) ? 'on' : ''}${!kit && (n - key + 120) % 12 === 0 ? ' root' : ''}`}>{kit ? DRUMS[n % 12] : noteName(n)}</button>
  ))}</Surface>
}
