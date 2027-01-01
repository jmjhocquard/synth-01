import type * as React from 'react'
import { useEffect, useRef } from 'react'
import { endGesture } from '../state/store.ts'
import { turned } from './gesture.ts'

/** How far a press may stray and still be a press. */
const SLACK = { mouse: 2, touch: 5 }
/** Shift, or a second finger, makes the hand this much finer. */
const FINE = 6
/** The lines beside the slot, in decibels below the level as it is. The lamps of a strip stand on the same lines. */
const MARKS = [0, 3, 6, 9, 12, 18, 24, 36]

/**
 * A fader, upright or `across`: a cap in a slot with its scale. The cap follows the hand from where it stood, one to one, so touching it never makes
 * it jump. A finger has to take the cap itself: beside it the page scrolls, and no level changes because somebody scrolled past. Under it lies a
 * native range input for the keyboard and for screen readers.
 */
export function Fader({ name, value, text, def, top, master, across, onChange }: { name: string; /** 0 to 1. */ value: number; text: string; def: number; /** What it multiplies the level by when it is all the way up. */ top: number; /** The one that counts for everything: it has a yellow cap. */ master?: boolean; /** It lies on its side: to the right is more. */ across?: boolean; onChange: (v: number) => void }) {
  const box = useRef<HTMLDivElement>(null), hold = useRef<{ id: number; at: number; n: number; way: number; slack: number; moved: boolean; fine: boolean } | null>(null)
  const along = (e: React.PointerEvent) => (across ? -e.clientX : e.clientY)
  const put = (v: number) => onChange(Math.round(Math.max(0, Math.min(1, v)) * 100) / 100)
  const home = () => { endGesture(); onChange(def); endGesture() }
  const now = useRef({ value, put })
  now.current = { value, put }
  // The wheel belongs to the page until this fader has the focus.
  useEffect(() => {
    let rest = 0
    const el = box.current!, wheel = (e: WheelEvent) => {
      if (e.ctrlKey || !el.contains(document.activeElement)) return
      e.preventDefault()
      // By how far it was turned: a trackpad sends many small turns, and what is less than one step waits for the next.
      rest += turned(e) / (e.shiftKey ? 100 : 33)
      const steps = Math.trunc(rest)
      if (!steps) return
      rest -= steps
      now.current.put(now.current.value + steps / 100)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])
  const done = (e: React.PointerEvent) => { if (hold.current?.id !== e.pointerId) return; hold.current = null; box.current!.classList.remove('held'); endGesture() }
  // biome-ignore lint/a11y/noStaticElementInteractions: the slider inside is what keyboards and screen readers use
  return <div ref={box} className={`fader${master ? ' master' : ''}${across ? ' across' : ''}`} style={{ '--at': value } as React.CSSProperties} title="Shift moves it slowly. A double click brings the default back" onDoubleClick={home}
    // The arrow keys go on where the hand left off.
    onMouseDown={(e) => { if (e.button) return; e.preventDefault(); box.current!.querySelector('input')!.focus({ preventScroll: true }) }}
    onPointerDown={(e) => {
      if (e.button) return
      const touch = e.pointerType === 'touch'
      if (hold.current) { if (touch) hold.current.fine = true; return }
      const cap = box.current!.querySelector<HTMLElement>('.fader-cap')!
      if (touch && e.target !== cap) return
      e.currentTarget.setPointerCapture(e.pointerId)
      endGesture()
      hold.current = { id: e.pointerId, at: along(e), n: value, way: Math.max(40, across ? box.current!.clientWidth - cap.offsetWidth : box.current!.clientHeight - cap.offsetHeight), slack: touch ? SLACK.touch : SLACK.mouse, moved: false, fine: false }
      box.current!.classList.add('held')
    }}
    onPointerMove={(e) => {
      const h = hold.current
      if (!h || h.id !== e.pointerId) return
      const up = h.at - along(e)
      if (!h.moved) { if (Math.abs(up) < h.slack) return; h.moved = true; h.at = along(e); return }
      h.at = along(e)
      // Counted on from the hand and not from the rounded value, or a slow hand would never get anywhere.
      h.n += up / (h.way * (e.shiftKey || h.fine ? FINE : 1))
      put(h.n)
    }}
    onPointerUp={done} onPointerCancel={done} onLostPointerCapture={done}>
    <span className="fader-marks" aria-hidden="true">{MARKS.map((d) => <i key={d} className={d ? undefined : 'zero'} style={{ '--n': Math.sqrt(10 ** (-d / 20) / top) } as React.CSSProperties}>{d % 6 ? null : <b>{d}</b>}</i>)}</span><i className="fader-slot" aria-hidden="true" /><i className="fader-cap" data-say={text} aria-hidden="true" />
    <input type="range" min={0} max={1} step={0.01} value={value} aria-label={name} aria-valuetext={text} aria-orientation={across ? 'horizontal' : 'vertical'} onChange={(e) => onChange(Number(e.target.value))} onBlur={endGesture} onKeyUp={endGesture}
      onKeyDown={(e) => {
        const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]
        if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); home() } else if (by && e.shiftKey) { e.preventDefault(); put(value + by * 0.05) }
      }} />
  </div>
}
