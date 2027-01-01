import type * as React from 'react'
import { useEffect, useId, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { CAP_MOD as MOD, DIVISIONS } from '../spec/instrument.ts'
import type { ParamDef } from '../spec/types.ts'
import { divisionFromNorm, formatValue, fromNorm, isStepped, parseValue, toNorm } from '../spec/values.ts'
import { endGesture, say, setParam, useStore } from '../state/store.ts'
import { rangeOf, showReading, useReading } from './Adjust.tsx'
import { LONG, SWEEP, Turn, hub, kind, useSolid, turned as turnedBy } from './gesture.ts'
import { Learn } from './midi/Learn.tsx'
import { useParam, useSynced } from './parts.tsx'
import { setUi, useUi } from './ui.ts'

// The pointer travels SWEEP degrees, from lower left to lower right.
const at = (n: number, r: number) => { const a = ((n - 0.5) * SWEEP * Math.PI) / 180; return [32 + r * Math.sin(a), 32 - r * Math.cos(a)] as const }
const arc = (a: number, b: number, r: number) => {
  const lo = Math.min(a, b), hi = Math.max(a, b), [x0, y0] = at(lo, r), [x1, y1] = at(hi, r)
  return `M${x0} ${y0}A${r} ${r} 0 ${(hi - lo) * SWEEP > 180 ? 1 : 0} 1 ${x1} ${y1}`
}

/*
 * The parts are those of the 3D instrument, seen from above: a knurled barrel, a flat cap and one line across both for what goes on without steps; a bar
 * with a pointer for what has positions. Light falls from above and stays there while the knob turns. From the plate up: the shade, the cut, the barrel with
 * its lit edge and its grooves, the chamfer of the cap and the dish in it.
 */
const ARC = 26.2
/** The scale is printed on the plate: eleven lines, or one for each position. The ends and the zero are longer. */
const scale = (steps: number, zero: number) => {
  const n = steps > 1 && steps <= 13 ? steps - 1 : 10
  const line = (k: number, r: number) => { const [a, b] = at(k, 28.4), [c, d] = at(k, r); return `M${a.toFixed(2)} ${b.toFixed(2)}L${c.toFixed(2)} ${d.toFixed(2)}` }
  return Array.from({ length: n + 1 }, (_, i) => line(i / n, i === 0 || i === n || Math.abs(i / n - zero) < 0.001 ? 32.6 : 30.4)).join('')
}
/** The grooves of the barrel. They make it plain to see that it turns. */
const KNURL = Array.from({ length: 44 }, (_, i) => { const a = (i * Math.PI) / 22, s = Math.sin(a), c = Math.cos(a); return `M${(17 * s).toFixed(2)} ${(17 * c).toFixed(2)}L${(20.2 * s).toFixed(2)} ${(20.2 * c).toFixed(2)}` }).join('')
/** The collar under a knob that sets how much one thing moves another: six sides, like the jacks that carry such a signal. */
const HEX = Array.from({ length: 6 }, (_, i) => { const a = (i * Math.PI) / 3; return `${i ? 'L' : 'M'}${(32 + 24.4 * Math.sin(a)).toFixed(2)} ${(32 - 24.4 * Math.cos(a)).toFixed(2)}` }).join('') + 'Z'
/** A fader: how far its block goes, in the units of its picture, and the lines of its scale. */
const FADER = { top: 12, run: 76, scale: Array.from({ length: 11 }, (_, i) => { const y = 12 + i * 7.6, w = i % 5 ? 3 : 6; return `M${13 - w} ${y}H13M35 ${y}h${w}` }).join('') }
/** What a knob is for shows on it, as on the instrument: a blue collar for how much one thing moves another, a yellow cap for the main control of the whole. */
const cap = (id?: string) => (!id ? '' : id === 'filter.cutoff' || id === 'master.volume' ? ' dial-main' : MOD.has(id) ? ' dial-mod' : '')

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
  /** What the instrument has printed there, for where there is no room for more. */
  print?: string
  /** It slides in a slot instead of turning. */
  fader?: boolean
  help?: string
  /** The value as the plate shows it, where the whole words are too long. */
  brief?: string
  /** From where to where it goes, to follow "It goes". */
  range?: string
  onNorm: (n: number) => void
  onReset?: () => void
  /** Where its default lies, 0 to 1: a mark on the tape. */
  home?: number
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
 * A rotary control. It turns with a hand moving sideways or up and down, relative to where it stood, so touching it never makes it jump. Shift, or
 * a second finger, makes the move fine. A tap opens large controls for the exact value. Under it lies a native range input for the keyboard and
 * screen readers. Its value can be typed.
 */
export function Dial({ name, label, norm, text, steps = 0, zero = 0, size = 'm', fader, print, home, help, brief, range, onNorm, onReset, onType, live, id: param, children }: DialProps) {
  const id = useId(), [typing, setTyping] = useState(false), left = useRef(false), drag = useRef<Turn | null>(null), face = useRef<HTMLDivElement>(null)
  const dot = useRef<SVGCircleElement>(null), tap = useRef(0), liveRef = useRef(live)
  liveRef.current = live
  const now = useRef({ norm, steps, onNorm })
  now.current = { norm, steps, onNorm }
  // A hand that goes round starts in any direction, so the page cannot have the way up and down.
  const watching = !!live, round = useUi((u) => u.turn === 'round')
  useSolid(face)
  // The arrow keys go on where the mouse left off, and nothing around the knob is selected.
  useEffect(() => {
    const el = face.current!, take = (e: MouseEvent) => { if (e.button) return; e.preventDefault(); el.querySelector('input')!.focus({ preventScroll: true }) }
    // The wheel belongs to the page until this knob has the focus: nothing changes because a page was scrolled past it.
    let rest = 0
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || !el.contains(document.activeElement)) return
      e.preventDefault()
      const s = now.current, by = turnedBy(e)
      if (s.steps > 1) { rest += by; if (Math.abs(rest) < 40) return; s.onNorm(Math.max(0, Math.min(1, s.norm + Math.sign(rest) / (s.steps - 1)))); rest = 0 } else s.onNorm(Math.max(0, Math.min(1, s.norm + by / (e.shiftKey ? 24000 : 4000))))
    }
    el.addEventListener('mousedown', take)
    el.addEventListener('wheel', wheel, { passive: false })
    return () => { el.removeEventListener('mousedown', take); el.removeEventListener('wheel', wheel) }
  }, [])
  useEffect(() => {
    if (!watching) return
    return host.onTele(() => {
      const c = dot.current, v = liveRef.current?.() ?? null
      if (!c) return
      c.style.opacity = v === null ? '0' : '1'
      if (v !== null) { const k = Math.max(0, Math.min(1, v)), [x, y] = fader ? [24, FADER.top + (1 - k) * FADER.run] : at(k, ARC); c.setAttribute('cx', String(x)); c.setAttribute('cy', String(y)) }
    })
  }, [watching, fader])
  // The view, the part or the control itself can change under a hand that is still turning. The turn then ends: it belongs to what was there.
  const focus = useStore((s) => s.focus)
  // biome-ignore lint/correctness/useExhaustiveDependencies: run when either changes, and at the end
  useEffect(() => () => { if (drag.current) { drag.current = null; face.current?.classList.remove('turning'); showReading(null); endGesture() } }, [param, focus])
  // While a finger covers the dial, its value is shown above it.
  const above = useReading((r) => r?.id === id)
  useEffect(() => { if (above) showReading({ id, name, text, tape: { norm, steps, zero, home } }) }, [above, id, name, text, norm, steps, zero, home])
  const jump = steps > 1 ? 1 / (steps - 1) : 0.01, angle = ((norm - 0.5) * SWEEP).toFixed(2), turned = `rotate(${angle} 32 32)`
  const done = () => { drag.current = null; face.current?.classList.remove('turning'); showReading(null); endGesture() }
  /** Says beside the field what it can be. */
  const wrong = (el: HTMLInputElement) => { el.setAttribute('aria-invalid', 'true'); say(`${name} cannot be ${el.value}.${range ? ` It goes ${range}.` : ''}`); showReading({ id: '', name: `${name} cannot be “${el.value.slice(0, 16)}”`, text: range ? `It goes ${range}` : 'Try another value', why: true, by: el.getBoundingClientRect() }) }
  const open = () => { if (param) setUi({ adjust: { id: param, name, by: face.current!.getBoundingClientRect() } }) }
  return (
    <div className={`dial dial-${size}${fader ? ' dial-slide' : cap(param)}`} data-param={param}>
      <div className={fader ? 'dial-face slide' : 'dial-face'} ref={face} style={round && !fader ? { touchAction: 'none' } : undefined}
        onPointerDown={(e) => {
          if (e.button) return
          if (drag.current && e.pointerType === 'touch' && !e.isPrimary) { drag.current.fine = true; return }
          e.currentTarget.setPointerCapture(e.pointerId)
          endGesture()
          drag.current = new Turn(e.pointerId, e.clientX, e.clientY, norm, kind(e), steps, fader ? undefined : hub(e.currentTarget), fader ? (e.currentTarget.clientHeight * FADER.run) / 100 : size === 'l' ? LONG * 320 : undefined)
          drag.current.sideways = e.pointerType === 'touch' && getComputedStyle(e.currentTarget).touchAction === 'pan-y'
          e.currentTarget.classList.add('turning')
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d || d.id !== e.pointerId) return
          const n = d.to(e.clientX, e.clientY, e.shiftKey)
          if (d.moved && !useReading.getState()) showReading({ id, name, text, tape: { norm, steps, zero, home }, by: e.currentTarget.getBoundingClientRect(), plate: e.currentTarget.closest('.lead, .sub, .quick, .inst, .panel')?.getBoundingClientRect(), slim: e.pointerType !== 'touch' })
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
        {fader ? <svg viewBox="0 0 48 100" aria-hidden="true">
          <path className="dial-scale" d={FADER.scale} /><path className="slide-lip" d="M27.5 7.5V92.5Q27.5 94.5 25.5 94.5H22.5" /><rect className="slide-slot" x={21} y={6} width={6} height={88} rx={2} /><path className="slide-run" d={`M24 ${FADER.top + (1 - zero) * FADER.run}V${(FADER.top + (1 - norm) * FADER.run).toFixed(2)}`} />
          <g transform={`translate(0 ${((1 - norm) * FADER.run).toFixed(2)})`}><rect className="slide-cast" x={10.5} y={8} width={30} height={19} rx={4} /><rect className="slide-block" x={11} y={4} width={26} height={16} rx={2.5} /><path className="slide-lit" d="M12.6 4.9H35.4" /><path className="slide-mark" d="M11.6 12H36.4" /></g>
          {watching && <circle ref={dot} className="dial-live" r={3.4} style={{ opacity: 0 }} />}
        </svg> : <svg viewBox="0 0 64 64" aria-hidden="true">
          <path className="dial-scale" d={scale(steps, zero)} />
          {Math.abs(norm - zero) > 0.002 && <path className="dial-fill" d={arc(zero, norm, ARC)} />}
          {MOD.has(param ?? '') && <><path className="dial-hex" d={HEX} /><path className="dial-bevel" d={HEX} /></>}
          <circle className="dial-cast" cx={34.6} cy={38.6} r={25} />
          <circle className="dial-contact" cx={32.7} cy={33.6} r={23.4} /><circle className="dial-cut" cx={32} cy={32} r={21.2} /><circle className="dial-cap" cx={32} cy={32} r={20.6} />
          {steps > 1 ? <><circle className="dial-edge" cx={32} cy={32} r={20.1} /><g transform={turned}><rect className="dial-side" x={25.2} y={11.4} width={13.6} height={41.2} rx={4} /><rect className="dial-top" x={26.6} y={12.2} width={10.8} height={39.6} rx={2.8} /><path className="dial-mark" d="M32 29V12.6" /></g></>
            : <><path className="dial-knurl" d={KNURL} transform={`translate(32 32) rotate(${angle})`} /><path className="dial-knurl lit" d={KNURL} transform={`translate(32 32) rotate(${Number(angle) + 3.2})`} /><circle className="dial-edge" cx={32} cy={32} r={20.1} /><circle className="dial-top" cx={32} cy={32} r={15.8} /><circle className="dial-dish" cx={32} cy={32} r={13.4} /><circle className="dial-rim" cx={32} cy={32} r={15.1} /><g transform={turned}><path className="dial-mark out" d="M32 16.4V11.6" /><path className="dial-mark" d="M32 27.5V16.4" /></g></>}
          {watching && <circle ref={dot} className="dial-live" r={3.4} style={{ opacity: 0 }} />}
        </svg>}
        <input id={id} type="range" min={0} max={1} step={steps > 1 ? jump : 0.001} value={norm} aria-label={name} aria-valuetext={text} aria-describedby={help ? `${id}h` : undefined}
          onChange={(e) => onNorm(Number(e.target.value))} onBlur={endGesture} onKeyUp={endGesture}
          onKeyDown={(e) => {
            const up = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key]
            if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); endGesture(); onReset?.(); endGesture() }
            else if (e.key === 'Enter' && onType) { e.preventDefault(); setTyping(true) }
            else if (up) { e.preventDefault(); onNorm(Math.max(0, Math.min(1, norm + up * jump * (e.shiftKey && !steps && Math.abs(up) === 1 ? 0.2 : 1)))) }
          }} />
      </div>
      {label !== '' && <span className="dial-label" aria-hidden="true" data-print={print}>{label ?? name}</span>}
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
        : <button type="button" className="dial-value" tabIndex={-1} aria-label={`${name}: ${brief ? `${brief}, ` : ''}${text}. Type a value`} disabled={!onType} onClick={() => (finger && param ? open() : setTyping(true))}>{brief ?? text}</button>}
      {children}
      {help && <span id={`${id}h`} className="sr">{help}</span>}
    </div>
  )
}

/** One control of the instrument as a dial, tied to the part being edited. */
export function ParamDial({ p, size, label, short, turn }: { p: ParamDef; size?: 'l' | 'm' | 's'; label?: string; /** As a knob, also where the instrument has a fader: a low place has no room for one. */ turn?: boolean; /** What is printed under it, where its name is too long. */ short?: string }) {
  const v = useParam(p.id), synced = useSynced(p.id)
  const steps = synced ? DIVISIONS.length : isStepped(p) ? p.max - p.min + 1 : 0
  const norm = synced ? divisionFromNorm(toNorm(p, v)) / (DIVISIONS.length - 1) : toNorm(p, v)
  const lane = useStore((s) => { const x = s.project.parts[s.focus]; return x.patterns[x.active].lanes.some((l) => l.param === p.id) })
  // Spoken as it is written: away from its module a knob says whose it is.
  const name = label && !p.name.toLowerCase().includes(label.toLowerCase()) ? label : p.name
  return <Dial name={name} id={p.id} label={short ?? label} fader={p.kind === 'fader' && !turn} print={p.label} norm={norm} text={formatValue(p, v, synced)} steps={steps} home={synced ? undefined : toNorm(p, p.def)} zero={p.min < 0 ? -p.min / (p.max - p.min) : 0} size={size} help={p.help} range={rangeOf(p, synced)}
    onNorm={(n) => setParam(p.id, fromNorm(p, n))}
    onReset={() => { endGesture(); setParam(p.id, p.def); endGesture(); say(`${p.name} back to ${formatValue(p, p.def)}`) }}
    onType={(t) => { const x = parseValue(p, t, v, synced); if (x === null) return false; endGesture(); setParam(p.id, x); endGesture(); return true }}
    live={lane ? () => { const x = host.param(p.index); return x === undefined ? null : toNorm(p, x) } : undefined}>
    <Learn id={p.id} name={name} />
  </Dial>
}
