import type * as React from 'react'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { endGesture, useStore } from '../state/store.ts'
import { round } from './focus.ts'
import { Notices } from './notices.tsx'
import { openDialog } from './ui.ts'
import { CaretDown, X } from './signs.tsx'

/**
 * Handlers for a range input. The browser moves a slider to a finger as soon as it lands, even when that finger goes on to scroll the page.
 * So a touch only counts once it moves sideways, and then it moves the slider from where it stood; or once it is lifted as a plain tap, which sets it there.
 */
export function useFinger(apply: (v: number) => void) {
  const touch = useRef<{ id: number; x: number; y: number; from: number; to: number | null; on: boolean; fine?: boolean } | null>(null)
  return {
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => { const v = Number(e.target.value); if (touch.current) touch.current.to = v; else apply(v) },
    onMouseDown: (e: React.MouseEvent<HTMLInputElement>) => { if (e.shiftKey) { e.preventDefault(); e.currentTarget.focus({ preventScroll: true }) } },
    // With Shift the mouse moves the slider from where it stands, six times slower.
    onPointerDown: (e: React.PointerEvent<HTMLInputElement>) => { if (e.pointerType !== 'touch') { touch.current = null; if (e.shiftKey && !e.button) { e.currentTarget.setPointerCapture(e.pointerId); touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: Number(e.currentTarget.value), to: null, on: false, fine: true } } } else if (!touch.current || e.isPrimary) touch.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: Number(e.currentTarget.value), to: null, on: false } },
    onPointerMove: (e: React.PointerEvent<HTMLInputElement>) => {
      const t = touch.current
      if (!t || t.id !== e.pointerId) return
      const dx = e.clientX - t.x
      if (!t.on && Math.abs(dx) > (t.fine ? 1 : 6) && Math.abs(dx) > Math.abs(e.clientY - t.y)) { t.on = true; endGesture() }
      if (!t.on) return
      const { min, max, step, clientWidth } = e.currentTarget, lo = Number(min), hi = Number(max), by = Number(step) || 0.01
      apply(Number(Math.max(lo, Math.min(hi, lo + Math.round((t.from - lo + (dx / Math.max(80, clientWidth - 14) / (t.fine ? 6 : 1)) * (hi - lo)) / by) * by)).toFixed(4)))
    },
    onPointerUp: (e: React.PointerEvent) => { const t = touch.current; if (t && t.id !== e.pointerId) return; touch.current = null; if (t && !t.on && t.to !== null) apply(t.to); endGesture() },
    onPointerCancel: (e: React.PointerEvent) => { if (touch.current && touch.current.id !== e.pointerId) return; touch.current = null; endGesture() },
    onBlur: () => { touch.current = null; endGesture() },
  }
}
const ARROWS: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }

/** Subscribes to one value of the focused part. */
export const useParam = (id: string) => useStore((s) => s.project.parts[s.focus].params[id])
const SYNCED: Record<string, string> = { 'delay.time': 'delay.sync', 'lfo1.rate': 'lfo1.sync', 'lfo2.rate': 'lfo2.sync' }
export const useSynced = (id: string) => useStore((s) => !!SYNCED[id] && s.project.parts[s.focus].params[SYNCED[id]] > 0.5)

/** A plate in the place of a window that has just closed, for the moment it takes to sink. The window itself is gone at once, so nothing waits for it. */
function sink({ left, top, width, height }: DOMRect, low: boolean) {
  if (!width || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const el = document.createElement('div')
  el.className = 'sinking'
  el.ariaHidden = 'true'
  Object.assign(el.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` })
  document.body.append(el)
  const away = () => el.remove()
  el.animate([{ opacity: 1, translate: '0 0' }, { opacity: low ? 1 : 0, translate: low ? `0 ${height}px` : '0 8px' }], { duration: low ? 160 : 110, easing: 'cubic-bezier(.4, 0, .8, .4)' }).finished.then(away, away)
}
/**
 * Native modal: focus trapping, Escape and inertness come from the browser. `foot` holds the actions of the whole window, which stay in sight at its
 * lower edge. `kind` names a window that has a size of its own.
 */
export function Dialog({ title, wide, kind, foot, children }: { title: string; wide?: boolean; kind?: string; foot?: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId()
  useEffect(() => {
    const d = ref.current!, back = document.activeElement as HTMLElement | null
    if (!d.open) d.showModal()
    return () => {
      const was = d.getBoundingClientRect()
      d.close()
      sink(was, was.width >= innerWidth)
      back?.focus?.()
      // The button that opened this may have gone meanwhile.
      if (document.activeElement === document.body) document.getElementById('main')?.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog ref={ref} className={`dialog${wide ? ' wide' : ''}${kind ? ` ${kind}` : ''}`} aria-labelledby={id}
      // A file chooser that is closed without a file says "cancel" too, and that must not close the window it was opened from.
      onCancel={(e) => { if (e.target !== ref.current) return; e.preventDefault(); openDialog(null) }}
      onPointerDown={(e) => {
        // Outside the box only: a press on the dialog's own scrollbar also has the dialog as its target.
        const r = ref.current!.getBoundingClientRect()
        if (e.target === ref.current && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) openDialog(null)
      }}>
      <div className="dialog-in">
        <div className="dialog-top">
          <h2 id={id}>{title}</h2>
          <button type="button" className="icon" onClick={() => openDialog(null)} aria-label="Close"><X size={20} /></button>
        </div>
        {children}
        {foot && <div className="dialog-foot">{foot}</div>}
      </div>
      <Notices />
    </dialog>
  )
}

export function Import({ label, accept, onFile }: { label: string; accept: string; onFile: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  return <><button type="button" onClick={() => ref.current?.click()}>{label}</button>
    <input ref={ref} type="file" hidden accept={accept} aria-label={label} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} /></>
}
export function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return <div className="field"><label htmlFor={id}>{label}</label>{children(id)}</div>
}
/** A number that is typed. It counts as soon as it makes sense, and what does not is put right when the field is left. */
export function Count({ label, value, min, max, step = 1, onChange, onLeave }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; onLeave?: () => void }) {
  const [text, setText] = useState<string | null>(null), near = (v: number) => Math.max(min, Math.min(max, step === 1 ? Math.round(v) : v))
  return <Field label={label}>{(id) => <input id={id} type="number" inputMode={step === 1 ? 'numeric' : 'decimal'} min={min} max={max} step={step} value={text ?? value} onChange={(e) => { setText(e.target.value); const v = e.target.valueAsNumber; if (Number.isFinite(v)) onChange(near(v)) }} onBlur={() => { setText(null); onLeave?.() }} />}</Field>
}
/** A labelled plain slider for values that are not panel parameters. `def` is what Delete returns to. */
export function Slide({ label, value, min, max, step, text, def, onChange }: { label: string; value: number; min: number; max: number; step: number; text: string; def?: number; onChange: (v: number) => void }) {
  const finger = useFinger(onChange), id = useId(), k = (v: number) => `${((v - min) / (max - min)) * 100}%`, zero = min < 0 ? 0 : min
  return (
    <div className="ctl ctl-range">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{text}</output>
      <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={text}
        style={{ '--a': k(Math.min(zero, value)), '--b': k(Math.max(zero, value)) } as React.CSSProperties}
        {...finger} title={def === undefined ? undefined : 'Shift moves it slowly. A double click brings the default back'} onDoubleClick={() => { if (def !== undefined) { endGesture(); onChange(def); endGesture() } }}
        onKeyDown={(e) => {
          if (def !== undefined && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); endGesture(); onChange(def); endGesture() }
          const by = e.shiftKey ? ARROWS[e.key] : undefined
          if (by) { e.preventDefault(); onChange(Math.max(min, Math.min(max, value + by * Math.max(step, Math.round(((max - min) * 0.05) / step) * step)))) }
        }} />
    </div>
  )
}

/** "Oscillator A, FM", or just "Oscillator A" when the port is the module's only voice. */
export function portName(name: string): string {
  const [a, b] = name.split(' · ')
  return !b || a.toLowerCase().startsWith(b.toLowerCase()) ? `${a}, output` : `${a}, ${b}`
}
/** A button that opens a small panel beside it. The browser closes it on Escape or a press elsewhere, and gives the focus back. */
export function Pop({ label, text, icon, wide, onOpen, children }: { label: string; text?: string; icon?: ReactNode; wide?: boolean; /** Told just before it opens and once it is closed. */ onOpen?: (open: boolean) => void; children: ReactNode }) {
  const id = useId(), by = useRef<HTMLButtonElement>(null), box = useRef<HTMLDivElement>(null)
  return <>
    <button ref={by} type="button" className={text ? undefined : icon ? 'icon' : 'more'} aria-label={text ? undefined : label} title={label} popoverTarget={id}>{icon}{text}{!icon && <CaretDown size={14} weight="bold" />}</button>
    <div id={id} ref={box} popover="auto" className={wide ? 'pop pop-wide' : 'pop'} role="group" aria-label={label} onKeyDown={(e) => round(e, box.current!)} onBeforeToggle={(e) => { if (e.newState === 'open') onOpen?.(true) }} onToggle={(e) => {
      if (e.newState !== 'open') onOpen?.(false)
      if (e.newState !== 'open') return
      const b = by.current!.getBoundingClientRect(), p = box.current!, below = b.bottom + 6 + p.offsetHeight <= innerHeight
      p.style.left = `${Math.max(8, Math.min(innerWidth - p.offsetWidth - 8, b.left - 40))}px`
      p.style.top = `${below ? b.bottom + 6 : Math.max(8, b.top - 6 - p.offsetHeight)}px`
    }}><div className="pop-top"><b>{label}</b><button type="button" className="icon" aria-label="Close" onClick={() => { box.current?.hidePopover(); by.current?.focus() }}><X size={20} /></button></div>{children}</div>
  </>
}
