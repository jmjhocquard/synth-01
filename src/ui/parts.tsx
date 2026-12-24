import type * as React from 'react'
import { type ReactNode, useEffect, useId, useRef } from 'react'
import { X } from '@phosphor-icons/react/dist/csr/X'
import { mustParam } from '../spec/instrument.ts'
import type { ParamDef } from '../spec/types.ts'
import { divisionFromNorm, formatValue, fromNorm, isStepped, toNorm } from '../spec/values.ts'
import { endGesture, setParam, setState, useStore } from '../state/store.ts'
import { Notices } from './notices.tsx'
import { openDialog, useUi } from './ui.ts'

/**
 * Handlers for a range input. The browser moves a slider as soon as a finger lands on it, even when that finger
 * goes on to scroll the page. So a touch only counts once it moves sideways or is lifted.
 */
function useFinger(apply: (v: number) => void) {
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

/** One panel control as a native form control, so keyboard, touch and screen readers all work. */
export function ParamControl({ p }: { p: ParamDef }) {
  const v = useParam(p.id), synced = useSynced(p.id), id = useId()
  const learning = useStore((s) => s.learn === p.id), midi = useUi((u) => u.midi === 'on')
  const cc = useStore((s) => Object.keys(s.ccMap).find((k) => s.ccMap[Number(k)] === p.id))
  const learn = midi && !p.options && (
    <button type="button" className="learn" aria-pressed={learning} title="Move a knob on your controller to assign it" onClick={() => setState({ learn: learning ? null : p.id })}>
      {learning ? 'Move a knob' : cc ? `CC ${cc}` : 'Assign'}
      <span className="sr"> a MIDI controller to {p.name}</span>
    </button>
  )
  const finger = useFinger((x) => setParam(p.id, fromNorm(p, x)))
  if (p.options?.length === 2) return (
    <div className="ctl ctl-switch">
      <label htmlFor={id}>{p.name}</label>
      <input id={id} type="checkbox" role="switch" checked={v > 0.5} onChange={(e) => { endGesture(); setParam(p.id, e.target.checked ? 1 : 0); endGesture() }} />
    </div>
  )
  if (p.options) return (
    <div className="ctl ctl-select">
      <label htmlFor={id}>{p.name}</label>
      <select id={id} value={v} onChange={(e) => { endGesture(); setParam(p.id, Number(e.target.value)); endGesture() }}>
        {p.options.map((o, i) => <option key={o} value={p.min + i}>{o}</option>)}
      </select>
    </div>
  )
  const step = isStepped(p) ? 1 / (p.max - p.min) : synced ? 1 / 9 : 0.001
  const norm = synced ? divisionFromNorm(toNorm(p, v)) / 9 : toNorm(p, v), text = formatValue(p, v, synced)
  const zero = p.min < 0 ? -p.min / (p.max - p.min) : 0
  return (
    <div className="ctl ctl-range">
      <label htmlFor={id}>{p.name}</label>
      {learn}
      <output htmlFor={id}>{text}</output>
      <input
        id={id} type="range" min={0} max={1} step={step} value={norm} aria-valuetext={text} aria-describedby={p.help ? `${id}h` : undefined}
        style={{ '--a': `${Math.min(zero, norm) * 100}%`, '--b': `${Math.max(zero, norm) * 100}%` } as React.CSSProperties}
        {...finger}
        onDoubleClick={() => { endGesture(); setParam(p.id, p.def); endGesture() }}
        onKeyDown={(e) => {
          if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); endGesture(); setParam(p.id, p.def); endGesture() }
          const by = e.shiftKey && !isStepped(p) && !synced ? ARROWS[e.key] : undefined
          if (by) { e.preventDefault(); setParam(p.id, fromNorm(p, norm + by * 0.05)) }
        }}
      />
      {p.help && <p id={`${id}h`} className="ctl-help">{p.help}</p>}
    </div>
  )
}
export const Param = ({ id }: { id: string }) => <ParamControl p={mustParam(id)} />

/** Native modal: focus trapping, Escape and inertness come from the browser. */
export function Dialog({ title, wide, children }: { title: string; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId()
  useEffect(() => {
    const d = ref.current!, back = document.activeElement as HTMLElement | null
    if (!d.open) d.showModal()
    return () => { d.close(); back?.focus?.() }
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
        <header>
          <h2 id={id}>{title}</h2>
          <button type="button" className="icon" onClick={() => openDialog(null)} aria-label="Close"><X size={20} /></button>
        </header>
        {children}
      </div>
      <Notices />
    </dialog>
  )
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
