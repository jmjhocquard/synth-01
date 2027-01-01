import type * as React from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { DIVISIONS, moduleById, paramById } from '../spec/instrument.ts'
import type { ParamDef } from '../spec/types.ts'
import { divisionFromNorm, formatValue, fromNorm, isStepped, nudge, parseValue, toNorm } from '../spec/values.ts'
import { endGesture, macroOf, part, partMacros, say, setMacro, setParam, useStore } from '../state/store.ts'
import { Turn, kind, useSolid } from './gesture.ts'
import { useSynced } from './parts.tsx'
import { setUi, useUi } from './ui.ts'
import { ArrowCounterClockwise, Minus, Plus, X } from './signs.tsx'

/** The control a finger is turning: its value stands above the finger that hides it. */
interface Shown { id: string; name: string; text: string; by?: DOMRect; /** The plate it stands on, which the scale does not leave. */ plate?: DOMRect; /** Where it stands on its scale, 0 to 1, with its positions, its zero and its default. */ tape?: { norm: number; steps: number; zero: number; home?: number }; /** A sentence and not a value. */ why?: true; /** A mouse hides nothing: the scale alone is enough, below the value. */ slim?: boolean }
export const useReading = create<Shown | null>()(() => null)
export const showReading = (r: Shown | null) => { const was = useReading.getState(); if (r || was) useReading.setState(r && { ...r, by: r.by ?? was?.by, plate: r.plate ?? (r.by ? undefined : was?.plate), slim: r.slim ?? was?.slim }, true) }
/** From where to where a control goes, in words that can follow "It goes". */
export const rangeOf = (p: ParamDef, synced: boolean) => (synced ? 'by parts of a bar, such as 1/8' : `from ${formatValue(p, p.min)} to ${formatValue(p, p.max)}`)
/** The whole way of a control on the tape, in pixels: a hand that turns it sees the scale go by under a line that stays. */
const TAPE = 620
/** A scale behind glass, like the dial of a radio. It shows where the ends, the zero and the default are. */
function Tape({ norm, steps, zero, home }: NonNullable<Shown['tape']>) {
  const few = steps > 1, n = few ? steps - 1 : 50, w = few ? n * 30 : TAPE, mark = (i: number, h: number) => `M${((i / n) * w).toFixed(1)} 0V${h}`, all = Array.from({ length: n + 1 }, (_, i) => i), great = (i: number) => few || i % 5 === 0
  return <div className="tape" aria-hidden="true"><svg aria-hidden="true" width={w} style={{ transform: `translateX(${(-norm * w).toFixed(1)}px)` }}>
    <path className="tape-minor" d={all.filter((i) => !great(i)).map((i) => mark(i, 6)).join('')} /><path d={`M0 .5H${w}${all.filter(great).map((i) => mark(i, i === 0 || i === n ? 22 : 11)).join('')}`} />
    <path className="tape-run" d={`M${(Math.min(zero, norm) * w).toFixed(1)} 1.5H${(Math.max(zero, norm) * w).toFixed(1)}`} />{home !== undefined && <path className="tape-def" d={`M${(home * w).toFixed(1)} 13l4.5 7h-9z`} />}
  </svg></div>
}
export function Reading() {
  const r = useReading(), box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el || !r?.by) return
    const w = el.offsetWidth, x = r.by.left + r.by.width / 2 - w / 2, y = r.slim ? r.by.bottom + 46 : r.by.top - el.offsetHeight - 14
    const from = Math.max(6, (r.plate?.left ?? 0) + 6), to = Math.min(innerWidth - 6, (r.plate?.right ?? innerWidth) - 6) - w
    el.style.left = `${to < from ? Math.max(6, Math.min(innerWidth - w - 6, x)) : Math.max(from, Math.min(to, x))}px`
    el.style.top = `${r.slim ? (y + el.offsetHeight < innerHeight ? y : r.by.top - el.offsetHeight - 6) : y > 4 ? y : r.by.bottom + 14}px`
  }, [r])
  return r?.by ? <div ref={box} className={r.why ? 'reading why' : r.slim ? 'reading slim' : 'reading'} aria-hidden="true"><span>{r.name}</span><b>{r.text}</b>{r.tape && <Tape {...r.tape} />}</div> : null
}

/** A value being typed counts before anything else changes it. The panel keeps touches to itself, so the field is not left by itself. */
const leaveField = () => { const el = document.activeElement; if (el instanceof HTMLInputElement && el.classList.contains('adjust-value')) el.blur() }
/** Repeats while it is held, faster after a moment. */
function Hold({ label, onStep, children }: { label: string; onStep: () => void; children: React.ReactNode }) {
  const timer = useRef(0), step = useRef(onStep), held = useRef<number | null>(null), ref = useRef<HTMLButtonElement>(null)
  step.current = onStep
  useSolid(ref)
  const stop = (e: React.PointerEvent) => { if (held.current !== e.pointerId) return; clearTimeout(timer.current); held.current = null; endGesture() }
  useEffect(() => () => clearTimeout(timer.current), [])
  return <button ref={ref} type="button" aria-label={label} onPointerDown={(e) => {
    // One finger at a time: a second one would start a second row of steps that nothing ends.
    if (e.button || held.current !== null) return
    e.currentTarget.setPointerCapture(e.pointerId)
    leaveField()
    endGesture()
    held.current = e.pointerId
    let n = 0
    const go = () => { step.current(); timer.current = window.setTimeout(go, n++ ? (n > 12 ? 35 : 80) : 380) }
    go()
  }} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
    // The pointer has done its work already. A keyboard or a screen reader sends a click alone.
    onClick={(e) => { if (e.detail === 0) { endGesture(); step.current(); endGesture() } }}>{children}</button>
}
/** The width of the cap on the long track, as in controls.css: the way of its line is the track less this. */
const CAP = 24
/** A long track for one finger: it follows the finger from where the value stands, and never jumps to it. */
function Track({ name, norm, zero, steps, text, onNorm }: { name: string; norm: number; zero: number; steps: number; text: string; onNorm: (n: number) => void }) {
  const box = useRef<HTMLDivElement>(null), turn = useRef<{ t: Turn; x: number; n: number } | null>(null)
  useSolid(box)
  const off = (e: React.PointerEvent) => { if (turn.current?.t.id === e.pointerId) { turn.current = null; endGesture() } }
  return <div ref={box} className="track" style={{ '--a': Math.min(zero, norm), '--b': Math.max(zero, norm), '--n': norm } as React.CSSProperties}
    onPointerDown={(e) => { if (e.button || turn.current) return; e.currentTarget.setPointerCapture(e.pointerId); leaveField(); endGesture(); turn.current = { t: new Turn(e.pointerId, e.clientX, e.clientY, norm, kind(e)), x: e.clientX, n: norm } }}
    onPointerMove={(e) => {
      const d = turn.current
      if (!d || d.t.id !== e.pointerId) return
      d.t.to(e.clientX, e.clientY)
      if (d.t.moved) onNorm(Math.max(0, Math.min(1, d.n + (e.clientX - d.x) / (e.currentTarget.clientWidth - CAP))))
    }} onPointerUp={off} onPointerCancel={off} onLostPointerCapture={off}>
    <i /><input type="range" min={0} max={1} step={steps > 1 ? 1 / (steps - 1) : 0.005} value={norm} aria-label={name} aria-valuetext={text} onChange={(e) => onNorm(Number(e.target.value))} onBlur={endGesture} onKeyUp={endGesture} />
  </div>
}

interface Handle { range: string; title: string; norm: number; text: string; zero: number; steps: number; help: string; def: string; set: (n: number) => void; step: (by: 1 | -1) => void; type: (t: string) => boolean; reset: () => void }
function useHandle(id: string, name: string): Handle {
  const p = useStore((s) => s.project.parts[s.focus]), synced = useSynced(id), n = macroOf(id)
  if (n >= 0) {
    const m = partMacros(p)[n], put = (v: number) => setMacro(n, Math.max(0, Math.min(1, v)))
    return { range: 'from 0% to 100%', title: m.name, norm: m.value, text: `${Math.round(m.value * 100)}%`, zero: 0, steps: 0, help: 'A macro: one knob for several controls.', def: '0%', set: put, step: (by) => put(Math.round(partMacros(part())[n].value * 100 + by) / 100), reset: () => put(0),
      type: (t) => { const v = Number.parseFloat(t.replace(',', '.')); if (!Number.isFinite(v)) return false; put(v / 100); return true } }
  }
  const d = paramById.get(id)!, v = p.params[id], owner = moduleById.get(d.module)!.name
  return {
    range: rangeOf(d, synced), title: name.toLowerCase().includes(d.name.toLowerCase()) || d.name.toLowerCase().startsWith(owner.toLowerCase()) ? (owner === d.name ? d.name : `${owner}, ${d.name.toLowerCase()}`) : name, text: formatValue(d, v, synced), help: d.help, def: formatValue(d, d.def, synced), zero: d.min < 0 ? -d.min / (d.max - d.min) : 0,
    norm: synced ? divisionFromNorm(toNorm(d, v)) / (DIVISIONS.length - 1) : toNorm(d, v), steps: synced ? DIVISIONS.length : isStepped(d) ? d.max - d.min + 1 : 0,
    set: (x) => setParam(id, fromNorm(d, x)), step: (by) => setParam(id, nudge(d, part().params[id], by, synced)), reset: () => setParam(id, d.def),
    type: (t) => { const x = parseValue(d, t, v, synced); if (x === null) return false; setParam(id, x); return true },
  }
}
/**
 * Large controls for one knob: a plus and a minus, a long track, a field, and the way back to its default. It opens with a tap on a knob, close to
 * it and never over it or over the keys, which can be played meanwhile. A press anywhere else closes it.
 */
export function Adjust() {
  const on = useUi((u) => u.adjust), mode = useStore((s) => s.mode), focus = useStore((s) => s.focus)
  // biome-ignore lint/correctness/useExhaustiveDependencies: another view or part has other knobs
  useEffect(() => () => setUi({ adjust: null }), [mode, focus])
  return on && (macroOf(on.id) >= 0 || paramById.has(on.id)) ? <Panel key={on.id} id={on.id} name={on.name} by={on.by} /> : null
}
const shut = () => setUi({ adjust: null })
function Panel({ id, name, by }: { id: string; name: string; by: DOMRect }) {
  const h = useHandle(id, name), [wrong, setWrong] = useState(''), box = useRef<HTMLElement>(null), [typed, setTyped] = useState<string | null>(null), draft = useRef<string | null>(null), type = (t: string | null) => { draft.current = t; setTyped(t) }, once = (f: () => void) => { endGesture(); f(); endGesture() }
  useLayoutEffect(() => {
    // Over the 3D instrument of a phone, the page with its keys lies hidden behind.
    const place = () => {
      const el = box.current!, tall = el.offsetHeight, scene = el.closest('dialog'), top = scene ? 60 : (document.querySelector('.plate-head .burger')?.getBoundingClientRect().bottom ?? 0) + 4, keys = (scene ? [] : [...document.querySelectorAll('.edge')]).map((k) => k.getBoundingClientRect()).find((r) => r.height > 0 && r.top < innerHeight), end = Math.min(keys?.top ?? innerHeight, innerHeight) - 4
      const under = by.bottom + 8, over = by.top - 8 - tall
      // Where there is no room beside the knob, the track and the help are left out: the knob itself is in reach.
      if (under + tall > end && over < top && !el.classList.contains('slight')) { el.classList.add('slight'); place(); return }
      el.style.top = `${under + tall <= end ? under : over >= top ? over : Math.max(top, Math.min(end - tall, innerHeight - tall - 4))}px`
    }
    place()
    // The keyboard of a phone may make the window smaller while a value is typed.
    const turned = () => { if (!box.current?.contains(document.activeElement)) shut() }
    window.addEventListener('resize', turned)
    return () => window.removeEventListener('resize', turned)
  }, [by])
  useEffect(() => {
    const away = (e: Event) => { const to = e.target as Element; if (!to.closest?.('.adjust')) leaveField(); if (!to.closest?.('.adjust, .keys, .pads, .dial-face, .dial-value, .fp-ctl, .edge')) shut() }
    // Escape closes the panel alone, not the 3D view it may lie over.
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); shut() } }
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', key) }
  }, [])
  const settle = (el: HTMLInputElement) => { if (draft.current === null) return; let ok = false; once(() => { ok = h.type(el.value) }); if (ok) type(null); else { el.setAttribute('aria-invalid', 'true'); const why = `${h.title} cannot be “${el.value.slice(0, 16)}”. It goes ${h.range}.`; setWrong(why); say(why) } }
  // It is told to a screen reader by taking the focus, which goes back to the control when the panel closes. No keyboard opens on a phone for it.
  useEffect(() => {
    const el = box.current!
    el.focus({ preventScroll: true })
    return () => { if (!useUi.getState().adjust && (el.contains(document.activeElement) || document.activeElement === document.body)) (document.querySelector<HTMLElement>(`[data-param="${CSS.escape(id)}"] input[type='range']`) ?? document.getElementById('main'))?.focus({ preventScroll: true }) }
  }, [id])
  return <section ref={box} tabIndex={-1} className="adjust" role="dialog" aria-label={`Adjust ${h.title}`}>
    <div className="adjust-top"><h2>{h.title}</h2>
      <button type="button" className="word-key act" aria-label={`Back to ${h.def}`} title="Back to its default" onClick={() => { once(h.reset); type(null) }}><ArrowCounterClockwise size={18} />{h.def}</button>
      <button type="button" className="icon" aria-label="Close" onClick={shut}><X size={20} /></button></div>
    <div className="adjust-row">
      <Hold label={`Less ${name}`} onStep={() => h.step(-1)}><Minus size={20} weight="bold" /></Hold>
      <input className="adjust-value" aria-label={`${h.title}, value`} value={typed ?? h.text} inputMode={h.zero > 0 || h.steps > 0 ? 'text' : 'decimal'} enterKeyHint="done" autoCapitalize="off" autoCorrect="off" spellCheck={false}
        onFocus={(e) => { const el = e.currentTarget; requestAnimationFrame(() => el.select()) }} onChange={(e) => { e.target.removeAttribute('aria-invalid'); setWrong(''); type(e.target.value) }}
        onKeyDown={(e) => { if (e.key === 'Enter') { settle(e.currentTarget); if (!e.currentTarget.hasAttribute('aria-invalid')) e.currentTarget.blur() } }} onBlur={(e) => { settle(e.currentTarget); type(null); setWrong(''); e.currentTarget.removeAttribute('aria-invalid') }} />
      <Hold label={`More ${name}`} onStep={() => h.step(1)}><Plus size={20} weight="bold" /></Hold>
    </div>
    <Track name={h.title} norm={h.norm} zero={h.zero} steps={h.steps} text={h.text} onNorm={h.set} />
    <p className={wrong ? 'adjust-help wrong' : 'adjust-help'}>{wrong || h.help}</p>
  </section>
}
