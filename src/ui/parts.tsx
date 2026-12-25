import type * as React from 'react'
import { type ReactNode, useEffect, useId, useRef } from 'react'
import { CaretDown } from '@phosphor-icons/react/dist/csr/CaretDown'
import { X } from '@phosphor-icons/react/dist/csr/X'
import { endGesture, useStore } from '../state/store.ts'
import { Notices } from './notices.tsx'
import { openDialog } from './ui.ts'

/**
 * Handlers for a range input. The browser moves a slider as soon as a finger lands on it, even when that finger
 * goes on to scroll the page. So a touch only counts once it moves sideways or is lifted.
 */
export function useFinger(apply: (v: number) => void) {
  const touch = useRef<{ x: number; y: number; to: number | null } | null>(null)
  const settle = () => { const t = touch.current; touch.current = null; if (t && t.to !== null) apply(t.to) }
  return {
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => { const v = Number(e.target.value); if (touch.current) touch.current.to = v; else apply(v) },
    onPointerDown: (e: React.PointerEvent) => { touch.current = e.pointerType === 'touch' ? { x: e.clientX, y: e.clientY, to: null } : null },
    onPointerMove: (e: React.PointerEvent) => { const t = touch.current, dx = t ? Math.abs(e.clientX - t.x) : 0; if (t && dx > 6 && dx > Math.abs(e.clientY - t.y)) settle() },
    onPointerUp: () => { settle(); endGesture() },
    onPointerCancel: () => { touch.current = null; endGesture() },
    onBlur: () => { touch.current = null; endGesture() },
  }
}
const ARROWS: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }

/** Subscribes to one value of the focused part. */
export const useParam = (id: string) => useStore((s) => s.project.parts[s.focus].params[id])
const SYNCED: Record<string, string> = { 'delay.time': 'delay.sync', 'lfo1.rate': 'lfo1.sync', 'lfo2.rate': 'lfo2.sync' }
export const useSynced = (id: string) => useStore((s) => !!SYNCED[id] && s.project.parts[s.focus].params[SYNCED[id]] > 0.5)

/** Native modal: focus trapping, Escape and inertness come from the browser. */
export function Dialog({ title, wide, children }: { title: string; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId()
  useEffect(() => {
    const d = ref.current!, back = document.activeElement as HTMLElement | null
    if (!d.open) d.showModal()
    return () => {
      d.close()
      back?.focus?.()
      // The button that opened this may have gone meanwhile.
      if (document.activeElement === document.body) document.getElementById('main')?.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog ref={ref} className={wide ? 'dialog wide' : 'dialog'} aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); openDialog(null) }}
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
/** A labelled plain slider for values that are not panel parameters. `def` is what Delete returns to. */
export function Slide({ label, value, min, max, step, text, def, onChange }: { label: string; value: number; min: number; max: number; step: number; text: string; def?: number; onChange: (v: number) => void }) {
  const finger = useFinger(onChange), id = useId(), k = (v: number) => `${((v - min) / (max - min)) * 100}%`, zero = min < 0 ? 0 : min
  return (
    <div className="ctl ctl-range">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{text}</output>
      <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={text}
        style={{ '--a': k(Math.min(zero, value)), '--b': k(Math.max(zero, value)) } as React.CSSProperties}
        {...finger}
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
export function Pop({ label, text, children }: { label: string; text?: string; children: ReactNode }) {
  const id = useId(), by = useRef<HTMLButtonElement>(null), box = useRef<HTMLDivElement>(null)
  return <>
    <button ref={by} type="button" className={text ? undefined : 'more'} aria-label={text ? undefined : label} title={label} popoverTarget={id}>{text}<CaretDown size={14} weight="bold" /></button>
    <div id={id} ref={box} popover="auto" className="pop" role="group" aria-label={label} onToggle={(e) => {
      if (e.newState !== 'open') return
      const b = by.current!.getBoundingClientRect(), p = box.current!, below = b.bottom + 6 + p.offsetHeight <= innerHeight
      p.style.left = `${Math.max(8, Math.min(innerWidth - p.offsetWidth - 8, b.left - 40))}px`
      p.style.top = `${below ? b.bottom + 6 : Math.max(8, b.top - 6 - p.offsetHeight)}px`
    }}>{children}</div>
  </>
}
