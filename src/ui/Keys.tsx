import type * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import { noteOff, noteOn, onKeys, releaseSources } from '../state/engine.ts'
import { noteName, noteSpoken } from '../music/theory.ts'
import { useStore } from '../state/store.ts'

const BLACK = new Set([1, 3, 6, 8, 10])
/** Flat keyboard for touch screens and for browsers without WebGL. Fingers can slide across it. */
export function Keys({ from, count }: { from: number; count: number }) {
  const [on, setOn] = useState<ReadonlySet<number>>(new Set())
  const box = useRef<HTMLDivElement>(null), held = useRef(new Map<number, number>())
  const velocity = useStore((s) => s.touchVelocity)
  useEffect(() => onKeys(setOn), [])
  useEffect(() => () => releaseSources('flat:'), [])
  const notes = Array.from({ length: count }, (_, i) => from + i), whites = notes.filter((n) => !BLACK.has(n % 12))
  const under = (e: React.PointerEvent) => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-note]')
    return el && box.current?.contains(el) ? Number(el.dataset.note) : null
  }
  const lift = (e: React.PointerEvent) => { if (held.current.delete(e.pointerId)) noteOff(`flat:${e.pointerId}`) }
  return (
    <div ref={box} className="keys" role="group" aria-label="Keyboard"
      onPointerDown={(e) => {
        const n = under(e)
        if (n === null || e.button) return
        e.preventDefault()
        ;(e.target as HTMLElement).releasePointerCapture?.(e.pointerId)
        held.current.set(e.pointerId, n)
        noteOn(`flat:${e.pointerId}`, n, velocity)
      }}
      onPointerMove={(e) => {
        const was = held.current.get(e.pointerId), n = was === undefined ? null : under(e)
        if (n !== null && n !== was) { held.current.set(e.pointerId, n); noteOn(`flat:${e.pointerId}`, n, velocity) }
      }}
      onPointerUp={lift} onPointerCancel={lift} onPointerLeave={lift}>
      {notes.map((n) => {
        const black = BLACK.has(n % 12), w = whites.filter((x) => x < n).length
        return (
          <button key={n} type="button" data-note={n} className={`${black ? 'bk' : 'wk'}${on.has(n) ? ' on' : ''}`} aria-label={noteSpoken(n)}
            style={{ left: `${((black ? w - 0.3 : w) / whites.length) * 100}%`, width: `${((black ? 0.6 : 1) / whites.length) * 100}%` }}
            onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); noteOn(`flat:k${n}`, n, velocity) } }}
            // A screen reader may send a bare click, without a pointer.
            onClick={(e) => { if (e.detail === 0) { noteOn(`flat:c${n}`, n, velocity); setTimeout(() => noteOff(`flat:c${n}`), 300) } }}
            onKeyUp={(e) => { if (e.key === 'Enter' || e.key === ' ') noteOff(`flat:k${n}`) }}
            onBlur={() => noteOff(`flat:k${n}`)}>
            {n % 12 === 0 && <span>{noteName(n)}</span>}
          </button>
        )
      })}
    </div>
  )
}
