import type * as React from 'react'
import { useEffect, useId, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { DIVISIONS } from '../spec/instrument.ts'
import type { ParamDef } from '../spec/types.ts'
import { divisionFromNorm, formatValue, fromNorm, isStepped, parseValue, toNorm } from '../spec/values.ts'
import { endGesture, say, setParam, useStore } from '../state/store.ts'
import { rangeOf, showReading, useReading } from './Adjust.tsx'
import { SWEEP, Turn, hub, kind, useSolid } from './gesture.ts'
import { Learn } from './midi/Learn.tsx'
import { useParam, useSynced } from './parts.tsx'
import { setUi } from './ui.ts'

// The pointer travels SWEEP degrees, from lower left to lower right.
const at = (n: number, r: number) => { const a = ((n - 0.5) * SWEEP * Math.PI) / 180; return [32 + r * Math.sin(a), 32 - r * Math.cos(a)] as const }
const arc = (a: number, b: number, r: number) => {
  const lo = Math.min(a, b), hi = Math.max(a, b), [x0, y0] = at(lo, r), [x1, y1] = at(hi, r)
  return `M${x0} ${y0}A${r} ${r} 0 ${(hi - lo) * SWEEP > 180 ? 1 : 0} 1 ${x1} ${y1}`
}

/*
 * The parts are those of the 3D instrument (docs/INDUSTRIAL_DESIGN.md): a round fluted knob for what goes on without steps, a bar grip on a round
 * skirt for what has positions. Light falls from above and stays there while the knob turns.
 */
const ARC = 25.6
/** The scale is engraved into the plate: eleven lines, or one for each position. The ends and the zero are longer. */
const scale = (steps: number, zero: number) => {
  const n = steps > 1 && steps <= 13 ? steps - 1 : 10
  const line = (k: number, r: number) => { const [a, b] = at(k, 28.6), [c, d] = at(k, r); return `M${a.toFixed(2)} ${b.toFixed(2)}L${c.toFixed(2)} ${d.toFixed(2)}` }
  return Array.from({ length: n + 1 }, (_, i) => line(i / n, i === 0 || i === n || Math.abs(i / n - zero) < 0.001 ? 32.4 : 30.8)).join('')
}
/** The rim of the knob, with grooves for the fingers. They make it plain to see that it turns. */
const RIM = `M${Array.from({ length: 144 }, (_, i) => { const a = (i * Math.PI) / 72, r = 19.4 + 0.9 * Math.min(1, 1.6 * Math.abs(Math.cos(8 * a)) - 0.4); return `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}` }).join('L')}Z`

export interface DialProps {
  name: string
  /** Short text under the dial; the full name is spoken. */
  label?: string
  norm: number
  text: string
  /** Number of positions when it moves in steps. */
  steps?: number
  /** Where the filled arc starts, 0 to 1. */
  zero?: number
  size?: 'l' | 'm' | 's'
  help?: string
  /** From where to where it goes, to follow "It goes". */
  range?: string
  onNorm: (n: number) => void
  onReset?: () => void
  /** Reads a typed value. Returns false when it makes no sense. */
  onType?: (typed: string) => boolean
  /** Moves the live marker: gives the value in use now, 0 to 1, or null when it is the one set. */
  live?: () => number | null
  /** The parameter or macro, for whoever wants to explain or adjust it. */
  id?: string
  children?: React.ReactNode
}
/** Whether what was pressed last was a finger. Fingers get the panel with large controls, a mouse types into the page. */
let finger = false
if (typeof window !== 'undefined') window.addEventListener('pointerdown', (e) => { finger = e.pointerType === 'touch' }, true)

/**
 * A rotary control. It turns with a hand moving up and down or sideways, relative to where it stood, so touching it never makes it jump. Shift, or
 * a second finger, makes the move fine. A tap opens large controls for the exact value. Under it lies a native range input for the keyboard and
 * screen readers. Its value can be typed.
 */
export function Dial({ name, label, norm, text, steps = 0, zero = 0, size = 'm', help, range, onNorm, onReset, onType, live, id: param, children }: DialProps) {
  const id = useId(), [typing, setTyping] = useState(false), left = useRef(false), drag = useRef<Turn | null>(null), face = useRef<HTMLDivElement>(null)
  const dot = useRef<SVGCircleElement>(null), tap = useRef(0), liveRef = useRef(live)
  liveRef.current = live
  const watching = !!live
  useSolid(face)
  // The arrow keys go on where the mouse left off, and nothing around the knob is selected.
  useEffect(() => {
    const el = face.current!, take = (e: MouseEvent) => { if (e.button) return; e.preventDefault(); el.querySelector('input')!.focus({ preventScroll: true }) }
    el.addEventListener('mousedown', take)
    return () => el.removeEventListener('mousedown', take)
  }, [])
  useEffect(() => {
    if (!watching) return
    return host.onTele(() => {
      const c = dot.current, v = liveRef.current?.() ?? null
      if (!c) return
      c.style.opacity = v === null ? '0' : '1'
      if (v !== null) { const [x, y] = at(Math.max(0, Math.min(1, v)), ARC); c.setAttribute('cx', String(x)); c.setAttribute('cy', String(y)) }
    })
  }, [watching])
  // The view, the part or the control itself can change under a hand that is still turning. The turn then ends: it belongs to what was there.
  const focus = useStore((s) => s.focus)
  // biome-ignore lint/correctness/useExhaustiveDependencies: run when either changes, and at the end
  useEffect(() => () => { if (drag.current) { drag.current = null; face.current?.classList.remove('turning'); showReading(null); endGesture() } }, [param, focus])
  // While a finger covers the dial, its value is shown above it.
  const above = useReading((r) => r?.id === id)
  useEffect(() => { if (above) showReading({ id, name, text }) }, [above, id, name, text])
  const jump = steps > 1 ? 1 / (steps - 1) : 0.01
  const done = () => { drag.current = null; face.current?.classList.remove('turning'); showReading(null); endGesture() }
  /** Says beside the field what it can be. */
  const wrong = (el: HTMLInputElement) => { el.setAttribute('aria-invalid', 'true'); say(`${name} cannot be ${el.value}.${range ? ` It goes ${range}.` : ''}`); showReading({ id: '', name: `${name} cannot be “${el.value.slice(0, 16)}”`, text: range ? `It goes ${range}` : 'Try another value', why: true, by: el.getBoundingClientRect() }) }
  const open = () => { if (param) setUi({ adjust: { id: param, name, by: face.current!.getBoundingClientRect() } }) }
  return (
    <div className={`dial dial-${size}`} data-param={param}>
      <div className="dial-face" ref={face}
        onPointerDown={(e) => {
          if (e.button) return
          if (drag.current && e.pointerType === 'touch' && !e.isPrimary) { drag.current.fine = true; return }
          e.currentTarget.setPointerCapture(e.pointerId)
          endGesture()
          drag.current = new Turn(e.pointerId, e.clientX, e.clientY, norm, kind(e), steps, hub(e.currentTarget))
          e.currentTarget.classList.add('turning')
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d || d.id !== e.pointerId) return
          const n = d.to(e.clientX, e.clientY, e.shiftKey)
          if (d.moved && !useReading.getState()) showReading({ id, name, text, by: e.currentTarget.getBoundingClientRect() })
          // The middle of a control that goes both ways is easy to find again.
          if (n !== null) onNorm(!d.fine && !e.shiftKey && zero > 0 && Math.abs(n - zero) < 0.012 ? zero : n)
        }}
        onPointerUp={(e) => {
          const d = drag.current
          if (!d || d.id !== e.pointerId) return
          if (!d.moved) {
            if (e.pointerType === 'touch') open()
            // Two quick presses put the control back to its default.
            else if (e.timeStamp - tap.current < 350 && onReset) { onReset(); tap.current = 0 } else tap.current = e.timeStamp
          }
          done()
        }}
        onPointerCancel={(e) => { if (drag.current?.id === e.pointerId) done() }} onLostPointerCapture={(e) => { if (drag.current?.id === e.pointerId) done() }}>
        <svg viewBox="0 0 64 64" aria-hidden="true">
          <path className="dial-scale" d={scale(steps, zero)} />
          <path className="dial-track" d={arc(0, 1, ARC)} />
          {Math.abs(norm - zero) > 0.002 && <path className="dial-fill" d={arc(zero, norm, ARC)} />}
          <circle className="dial-cast" cx={32} cy={34.2} r={20.6} /><circle className="dial-cast" cx={32} cy={33.2} r={20.4} />
          {steps > 1 ? <>
            <circle className="dial-cap" cx={32} cy={32} r={19.6} /><path className="dial-lit" d={arc(0.22, 0.78, 19)} />
            <g transform={`rotate(${((norm - 0.5) * SWEEP).toFixed(2)} 32 32)`}><rect className="dial-top" x={26.2} y={13} width={11.6} height={38} rx={3.4} /><path className="dial-mark" d="M32 30V15.2" /></g>
          </> : <>
            <g transform={`translate(32 32) rotate(${((norm - 0.5) * SWEEP).toFixed(2)})`}><path className="dial-cap" d={RIM} /></g>
            <circle className="dial-top" cx={32} cy={32} r={14.6} /><path className="dial-lit" d={arc(0.16, 0.84, 14.2)} /><path className="dial-dim" d={arc(0.16, 0.84, 14.2)} transform="rotate(180 32 32)" />
            <path className="dial-mark" d="M32 24V13.4" transform={`rotate(${((norm - 0.5) * SWEEP).toFixed(2)} 32 32)`} />
          </>}
          {watching && <circle ref={dot} className="dial-live" r={3.4} style={{ opacity: 0 }} />}
        </svg>
        <input id={id} type="range" min={0} max={1} step={steps > 1 ? jump : 0.001} value={norm} aria-label={name} aria-valuetext={text} aria-describedby={help ? `${id}h` : undefined}
          onChange={(e) => onNorm(Number(e.target.value))} onBlur={endGesture} onKeyUp={endGesture}
          onKeyDown={(e) => {
            const up = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key]
            if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); endGesture(); onReset?.(); endGesture() }
            else if (e.key === 'Enter' && onType) { e.preventDefault(); setTyping(true) }
            else if (up) { e.preventDefault(); onNorm(Math.max(0, Math.min(1, norm + up * jump * (e.shiftKey && !steps && Math.abs(up) === 1 ? 0.2 : 1)))) }
          }} />
      </div>
      {label !== '' && <span className="dial-label" aria-hidden="true">{label ?? name}</span>}
      {typing && onType ? <input className="dial-type" aria-label={`${name}, type a value`} defaultValue={text} autoCapitalize="off" autoCorrect="off" spellCheck={false}
        ref={(el) => { if (el && document.activeElement !== el) { el.focus(); el.select() } }}
        onFocus={() => { left.current = false }}
        onKeyDown={(e) => {
          // Moving the focus away also ends the typing, so it has to know that this was settled here.
          const back = () => { left.current = true; setTyping(false); showReading(null); document.getElementById(id)?.focus() }
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); back() }
          if (e.key !== 'Enter') return
          if (e.currentTarget.value === e.currentTarget.defaultValue || onType(e.currentTarget.value)) back(); else { wrong(e.currentTarget) }
        }}
        onBlur={(e) => { if (left.current) return; if (e.currentTarget.value !== e.currentTarget.defaultValue) onType(e.currentTarget.value); setTyping(false); showReading(null) }} onChange={(e) => { if (e.currentTarget.hasAttribute('aria-invalid')) { e.currentTarget.removeAttribute('aria-invalid'); showReading(null) } }} />
        : <button type="button" className="dial-value" tabIndex={-1} aria-label={`${name}: ${text}. Type a value`} disabled={!onType} onClick={() => (finger && param ? open() : setTyping(true))}>{text}</button>}
      {children}
      {help && <span id={`${id}h`} className="sr">{help}</span>}
    </div>
  )
}

/** One control of the instrument as a dial, tied to the part being edited. */
export function ParamDial({ p, size, label }: { p: ParamDef; size?: 'l' | 'm' | 's'; label?: string }) {
  const v = useParam(p.id), synced = useSynced(p.id)
  const steps = synced ? DIVISIONS.length : isStepped(p) ? p.max - p.min + 1 : 0
  const norm = synced ? divisionFromNorm(toNorm(p, v)) / (DIVISIONS.length - 1) : toNorm(p, v)
  const lane = useStore((s) => { const x = s.project.parts[s.focus]; return x.patterns[x.active].lanes.some((l) => l.param === p.id) })
  // Spoken as it is written: away from its module a knob says whose it is.
  const name = label && !p.name.toLowerCase().includes(label.toLowerCase()) ? label : p.name
  return <Dial name={name} id={p.id} label={label} norm={norm} text={formatValue(p, v, synced)} steps={steps} zero={p.min < 0 ? -p.min / (p.max - p.min) : 0} size={size} help={p.help} range={rangeOf(p, synced)}
    onNorm={(n) => setParam(p.id, fromNorm(p, n))}
    onReset={() => { endGesture(); setParam(p.id, p.def); endGesture(); say(`${p.name} back to ${formatValue(p, p.def)}`) }}
    onType={(t) => { const x = parseValue(p, t, v, synced); if (x === null) return false; endGesture(); setParam(p.id, x); endGesture(); return true }}
    live={lane ? () => { const x = host.param(p.index); return x === undefined ? null : toNorm(p, x) } : undefined}>
    <Learn id={p.id} name={name} />
  </Dial>
}
