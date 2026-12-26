import { ArrowsOutLineHorizontal } from '@phosphor-icons/react/dist/csr/ArrowsOutLineHorizontal'
import { Magnet } from '@phosphor-icons/react/dist/csr/Magnet'
import { MagnifyingGlassMinus } from '@phosphor-icons/react/dist/csr/MagnifyingGlassMinus'
import { MagnifyingGlassPlus } from '@phosphor-icons/react/dist/csr/MagnifyingGlassPlus'
import { Play } from '@phosphor-icons/react/dist/csr/Play'
import { Repeat } from '@phosphor-icons/react/dist/csr/Repeat'
import { Stop } from '@phosphor-icons/react/dist/csr/Stop'
import type * as React from 'react'
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { host } from '../../audio/host.ts'
import { TELE } from '../../audio/protocol.ts'
import { nearZero, nextZero } from '../../sampling/peaks.ts'
import type { Zone } from '../../sampling/zone.ts'
import { endGesture, useStore } from '../../state/store.ts'
import { useUi } from '../ui.ts'
import { hear } from './act.ts'
import { type Shown, drawNear, drawStrip, drawWave } from './draw.ts'
import type { Loaded } from './sound.ts'
import { type Look, around, clampLook, clock, frameAt, pinch, reveal, xOf, zoomAt } from './view.ts'

/** Which part of a movement of the hand a change is, as `put` in act.ts takes it. */
export type Go = 'first' | 'more'
export interface Handle {
  id: string
  /** Spoken, and the word on its flag. */
  name: string
  flag: string
  at: number
  /** The rows keep handles apart that stand at the same place: edges at the top, fades under them, loops at the bottom. */
  row: 'top' | 'mid' | 'low'
  /** Where its flag lies, so that it is inside what it bounds. */
  side: 1 | -1
  snaps: boolean
  text?: string
  move(at: number, go: Go): void
}
export interface Cuts { list: readonly { id: number; at: number; name: string }[]; chosen: number; pick(id: number): void; move(id: number, at: number, go: Go): void }
interface Props {
  x: Loaded
  zones: readonly Zone[]
  chosen?: Zone
  /** Whether these zones are those of the instrument in focus, whose notes the engine reports. */
  live?: boolean
  handles: readonly Handle[]
  cuts?: Cuts
  proposed?: readonly number[]
  showLoop?: boolean
  sel: readonly [number, number] | null
  setSel(s: [number, number] | null): void
  cursor: number
  setCursor(at: number): void
  /** A press without a movement. */
  onPress?(at: number): void
  /** What is said of the buttons below when nothing is selected. */
  what: string
  /** More buttons beside those for hearing. */
  children?: ReactNode
}
const FLAG = 58, SLACK = { mouse: 3, touch: 8 }
/** Snapping reaches this far, in seconds. The lowest note a speaker plays goes through zero more often. */
const REACH = 0.012
const isTouch = (e: { pointerType: string }) => e.pointerType === 'touch'

/** The place that is heard at this moment, in frames of the recording, or -1: of the stretch played here, or of the newest note that plays one of these zones. */
const heardAt = (zones: readonly Zone[] | null) => {
  if (useStore.getState().previewing?.startsWith('edit:')) return host.listening()
  // Before its first word and after its last one the engine tells nothing that is true now.
  if (!zones || performance.now() - host.teleAt > 250) return -1
  const id = host.tele[TELE.zone]
  return zones.some((z) => z.id === id) ? host.tele[TELE.frame] : -1
}

/** A recording to look into: zoom, select, hear, and handles for whatever is being set on it. */
export function Wave({ x, zones, chosen, live, handles, cuts, proposed = [], showLoop, sel, setSel, cursor, setCursor, onPress, what, children }: Props) {
  const frames = x.peaks.frames, box = useRef<HTMLDivElement>(null), pic = useRef<HTMLCanvasElement>(null), strip = useRef<HTMLCanvasElement>(null), head = useRef<HTMLElement>(null)
  const [w, setW] = useState(0), [asked, setLook] = useState<{ key: string; l: Look } | null>(null), [snap, setSnap] = useState(true), [round, setRound] = useState(false), [near, setNear] = useState<{ at: number; name: string; text?: string; left: boolean } | null>(null)
  const skin = useUi((u) => u.skin), playing = useStore((s) => s.previewing), l = asked?.key === x.key && w ? clampLook(asked.l, w, frames) : around(0, frames, Math.max(1, w), frames)
  const now = useRef({ l, w, frames, key: x.key })
  now.current = { l, w, frames, key: x.key }
  const show = useCallback((f: (l: Look, w: number, frames: number) => Look) => { const n = now.current; n.l = f(n.l, n.w, n.frames); setLook({ key: n.key, l: n.l }) }, [])
  useLayoutEffect(() => {
    const el = box.current!, see = new ResizeObserver(() => setW(el.clientWidth))
    setW(el.clientWidth)
    see.observe(el)
    return () => see.disconnect()
  }, [])
  // Another zone was chosen: it comes into view, and the zoom stays when it is there already.
  const id = chosen?.id, last = useRef(id)
  useEffect(() => {
    if (last.current === id || !chosen) return
    last.current = id
    show((v, width, n) => { const a = xOf(v, chosen.from), b = xOf(v, chosen.to); return b < 24 || a > width - 24 ? reveal(v, chosen.from, width, n) : v })
  }, [id, chosen, show])

  const shown: Shown = { zone: chosen, cuts: (cuts?.list ?? []).map((c) => ({ at: c.at, name: c.name, chosen: c.id === cuts!.chosen })), proposed, sel, cursor, loop: !!showLoop }
  // Drawn after every change: a picture takes one to three milliseconds, whatever the zoom.
  useLayoutEffect(() => { if (w) drawWave(pic.current!, x, l, shown) })
  // biome-ignore lint/correctness/useExhaustiveDependencies: the skin changes the colours the canvas reads
  useLayoutEffect(() => { if (w) drawStrip(strip.current!, x, zones, id ?? -1) }, [x, zones, id, w, skin])
  const here = !!playing?.startsWith('edit:'), played = useRef<readonly Zone[] | null>(null)
  played.current = live ? zones : null
  useEffect(() => {
    if (!here && !live) return
    let raf = 0
    const tick = () => {
      const at = heardAt(played.current), px = at < 0 ? -1 : xOf(now.current.l, at), el = head.current
      if (el) { el.style.opacity = px >= 0 && px <= now.current.w ? '1' : '0'; el.style.transform = `translateX(${px.toFixed(1)}px)` }
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => { cancelAnimationFrame(raf); if (head.current) head.current.style.opacity = '0' }
  }, [here, live])

  const to = (at: number, snaps: boolean) => (snaps && snap ? nearZero(x.mono, at, Math.min(x.rate * REACH, Math.max(2, now.current.l.per * 14))) : Math.max(0, Math.min(frames, Math.round(at))))
  /** Where a pointer is, across the picture. It stays in the picture: whoever wants to go on moves the picture. */
  const across = (e: { clientX: number }) => Math.max(0, Math.min(now.current.w, e.clientX - box.current!.getBoundingClientRect().left))

  // ---- the picture under the hand
  const hands = useRef(new Map<number, { x: number; y: number }>()), act = useRef<{ mode: 'press' | 'select' | 'pinch' | 'cut'; id: number; x: number; y: number; at: number; off: number; cut: number; went: boolean; before: { mid: number; apart: number } } | null>(null)
  const two = () => { const [a, b] = [...hands.current.values()], left = box.current!.getBoundingClientRect().left; return { mid: (a.x + b.x) / 2 - left, apart: Math.hypot(a.x - b.x, a.y - b.y) } }
  const nearCut = (e: React.PointerEvent) => {
    if (!cuts) return undefined
    const r = box.current!.getBoundingClientRect(), px = e.clientX - r.left, far = isTouch(e) ? (e.clientY - r.top > r.height - 64 ? 24 : 0) : 6
    return cuts.list.map((c) => ({ c, d: Math.abs(xOf(l, c.at) - px) })).filter((q) => q.d <= far).sort((a, b) => a.d - b.d)[0]?.c
  }
  const down = (e: React.PointerEvent) => {
    if (e.button || hands.current.size > 1) return
    e.currentTarget.setPointerCapture(e.pointerId)
    hands.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (hands.current.size === 2) { if (act.current?.mode === 'cut') endGesture(); setNear(null); act.current = { mode: 'pinch', id: -1, x: 0, y: 0, at: 0, off: 0, cut: -1, went: true, before: two() }; return }
    const c = nearCut(e), at = frameAt(l, across(e), frames)
    if (c) cuts!.pick(c.id)
    act.current = { mode: c ? 'cut' : 'press', id: e.pointerId, x: e.clientX, y: e.clientY, at, off: c ? c.at - at : 0, cut: c?.id ?? -1, went: false, before: { mid: 0, apart: 0 } }
  }
  const move = (e: React.PointerEvent) => {
    const a = act.current
    if (!a || !hands.current.has(e.pointerId)) return
    hands.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (a.mode === 'pinch') { if (hands.current.size === 2) { const n = two(); show((v, width, m) => pinch(v, a.before, n, width, m)); a.before = n } return }
    if (e.pointerId !== a.id) return
    if (!a.went) {
      if (Math.abs(e.clientX - a.x) < SLACK[isTouch(e) ? 'touch' : 'mouse']) return
      if (a.mode === 'press') a.mode = 'select'
    }
    const go: Go = a.went ? 'more' : 'first', here = frameAt(l, across(e), frames)
    a.went = true
    if (a.mode === 'cut') { const f = to(here + a.off, true); cuts!.move(a.cut, f, go); setNear({ at: f, name: 'Slice', left: across(e) > w / 2 }) } else { const p = to(a.at, true), q = to(here, true); setSel(p === q ? null : p < q ? [p, q] : [q, p]) }
  }
  const up = (e: React.PointerEvent, over = false) => {
    const a = act.current
    if (!hands.current.delete(e.pointerId) || !a) return
    setNear(null)
    if (a.mode === 'cut') endGesture()
    // A second finger that stays goes on with nothing: what it does was never meant as a selection.
    if (a.mode === 'pinch') { if (!hands.current.size) act.current = null; return }
    act.current = null
    if (a.mode === 'press' && !over) { setSel(null); setCursor(to(a.at, true)); onPress?.(a.at) }
  }
  useEffect(() => {
    const el = box.current!
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const by = e.deltaMode === 1 ? 24 : 1, dx = (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * by, dy = e.shiftKey ? 0 : e.deltaY * by, px = e.clientX - el.getBoundingClientRect().left
      if (Math.abs(dx) > Math.abs(dy)) show((v, width, n) => clampLook({ ...v, from: v.from + dx * v.per }, width, n))
      else show((v, width, n) => zoomAt(v, Math.exp(-Math.max(-160, Math.min(160, dy)) * (e.ctrlKey ? 0.01 : 0.0024)), px, width, n))
    }
    // With two fingers the page must not scroll or zoom. One finger up or down still scrolls it.
    const hold = (e: TouchEvent) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault() }
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('touchstart', hold, { passive: false })
    el.addEventListener('touchmove', hold, { passive: false })
    return () => { el.removeEventListener('wheel', wheel); el.removeEventListener('touchstart', hold); el.removeEventListener('touchmove', hold) }
  }, [show])
  const zoom = (by: number) => show((v, width, n) => { const c = sel ? (sel[0] + sel[1]) / 2 : cursor, px = xOf(v, c); return zoomAt(v, by, px >= 0 && px <= width ? px : width / 2, width, n) })
  const listen = () => { const [a, b] = sel ?? (chosen ? [chosen.from, chosen.to] : [0, frames]); void hear('edit:stretch', x, a, b, round) }
  const time = (f: number) => clock(f / x.rate, l.per * 100 < x.rate * 0.01 ? 4 : 3)
  const step = (e: React.KeyboardEvent, at: number, snaps: boolean): number | null => {
    const way = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key] as -1 | 1 | undefined, least = Math.max(1, Math.round(l.per))
    if (way) return e.shiftKey ? Math.max(0, Math.min(frames, at + way * least * 10)) : snaps && snap ? nextZero(x.mono, at, way, least, Math.round(x.rate * REACH)) : Math.max(0, Math.min(frames, at + way * least))
    return e.key === 'PageUp' ? Math.min(frames, at + Math.round(w * l.per * 0.1)) : e.key === 'PageDown' ? Math.max(0, at - Math.round(w * l.per * 0.1)) : e.key === 'Home' ? 0 : e.key === 'End' ? frames : null
  }
  const keys = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === '+' || e.key === '=' || e.key === '-') { e.preventDefault(); return zoom(e.key === '-' ? 1 / 1.6 : 1.6) }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) listen(); return }
    if (e.key === 'Escape' && sel) { e.preventDefault(); e.stopPropagation(); return setSel(null) }
    const to = step(e.shiftKey ? { ...e, key: e.key, shiftKey: false } : e, cursor, true)
    if (to === null) return
    e.preventDefault()
    setCursor(to)
    // With Shift the stretch between where the cursor was and where it goes is selected, as in a text.
    if (e.shiftKey) { const other = sel ? (sel[0] === cursor ? sel[1] : sel[0]) : cursor; setSel(other === to ? null : other < to ? [other, to] : [to, other]) } else setSel(null)
    show((v, width, n) => reveal(v, to, width, n))
  }

  // ---- the strip
  const slide = useRef<{ id: number; off: number } | null>(null), per = frames / Math.max(1, w), left = l.from / per, wide = Math.max(6, (l.per * w) / per), all = l.per >= per * 0.999
  const pan = (px: number) => show((v, width, n) => clampLook({ ...v, from: px * per }, width, n))
  return <div className="ed-sound">
    <div className="ed-wave-box" ref={box}>
      <canvas ref={pic} className="ed-wave" tabIndex={0} role="slider" aria-label="Place in the recording" aria-valuemin={0} aria-valuemax={frames} aria-valuenow={cursor} aria-valuetext={sel ? `${time(sel[0])} to ${time(sel[1])} selected` : time(cursor)} aria-keyshortcuts="+ - Enter"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={(e) => up(e, true)} onKeyDown={keys} />
      <i className="ed-wave-head" ref={head} aria-hidden="true" />
      {w > 0 && handles.map((h) => <Flag key={h.id} h={h} l={l} w={w} others={handles} valueMax={frames} text={h.text ?? time(h.at)} across={across} at={(px) => frameAt(l, px, frames)} to={to} step={step} reveal={(f) => show((v, width, n) => reveal(v, f, width, n))} near={(at, left) => setNear(at === null ? null : { at, name: h.flag, left })} />)}
      {near && <Near x={x} per={l.per} {...near} text={handles.find((h) => h.flag === near.name)?.text ?? time(near.at)} />}
    </div>
    <div className="ed-wave-strip" role="slider" tabIndex={0} aria-label="What is in the picture" aria-valuemin={0} aria-valuemax={frames} aria-valuenow={Math.round(l.from)} aria-valuetext={all ? 'All of the recording' : `${time(l.from)} to ${time(l.from + l.per * w)}`}
      onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); const px = across(e), inside = px >= left - 10 && px <= left + wide + 10; slide.current = { id: e.pointerId, off: inside ? px - left : wide / 2 }; if (!inside) pan(px - wide / 2) }}
      onPointerMove={(e) => { if (slide.current?.id === e.pointerId) pan(across(e) - slide.current.off) }} onPointerUp={() => { slide.current = null }} onPointerCancel={() => { slide.current = null }}
      onKeyDown={(e) => {
        const by = { ArrowLeft: -0.2, ArrowRight: 0.2, PageDown: 1, PageUp: -1 }[e.key]
        if (by) { e.preventDefault(); show((v, width, n) => clampLook({ ...v, from: v.from + by * width * v.per }, width, n)) } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); show((v, width, n) => clampLook({ ...v, from: e.key === 'Home' ? 0 : n }, width, n)) } else if (e.key === '+' || e.key === '=' || e.key === '-') { e.preventDefault(); zoom(e.key === '-' ? 1 / 1.6 : 1.6) }
      }}>
      <canvas ref={strip} />
      <i style={{ left, width: wide }} className={all ? 'all' : ''} aria-hidden="true" />
    </div>
    <div className="ed-wave-tools">
      <button type="button" className="ed-hear" aria-label={playing === 'edit:stretch' ? 'Stop' : sel ? 'Hear selection' : what} onClick={listen}>{playing === 'edit:stretch' ? <Stop size={18} weight="fill" /> : <Play size={18} weight="fill" />}{playing === 'edit:stretch' ? 'Stop' : <span>Hear<span className="ed-hear-what"> {sel ? 'selection' : what.replace('Hear ', '')}</span></span>}</button>
      <button type="button" className="icon" aria-pressed={round} aria-label="Hear it round and round" title="Hear it round and round" onClick={() => setRound(!round)}><Repeat size={20} /></button>
      <span className="ed-wave-sel" role="status">{sel ? `${time(sel[0])} to ${time(sel[1])}` : ''}</span>
      <button type="button" className="icon" aria-pressed={snap} aria-label="Snap to where the wave crosses zero" title="Snap to where the wave crosses zero. A cut there does not click" onClick={() => setSnap(!snap)}><Magnet size={20} /></button>
      <span className="ed-wave-zoom" role="group" aria-label="Zoom">
        <button type="button" className="icon" aria-label="Zoom out" title="Zoom out (−)" disabled={all} onClick={() => zoom(1 / 2)}><MagnifyingGlassMinus size={20} /></button>
        <button type="button" className="icon" aria-label="Zoom in" title="Zoom in (+)" onClick={() => zoom(2)}><MagnifyingGlassPlus size={20} /></button>
        <button type="button" className="icon" aria-label={all && (sel || chosen) ? 'Show only the stretch' : 'Show all of the recording'} title={all && (sel || chosen) ? 'Show only the stretch' : 'Show all of the recording'} onClick={() => { const [a, b] = sel ?? (chosen ? [chosen.from, chosen.to] : [0, frames]); show((_, width, n) => (all ? around(a, b, width, n, 0.06) : around(0, n, width, n))) }}><ArrowsOutLineHorizontal size={20} /></button>
      </span>
      {children && <div className="ed-wave-more">{children}</div>}
    </div>
  </div>
}

/** What is under the hand, enlarged, on the other side of the picture, where the hand does not cover it. */
function Near({ x, at, name, text, left, per }: { x: Loaded; at: number; name: string; text: string; left: boolean; per: number }) {
  const c = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => drawNear(c.current!, x, at, per), [x, at, per])
  return <div className={left ? 'ed-wave-near' : 'ed-wave-near right'} aria-hidden="true"><canvas ref={c} /><span>{name} {text}</span></div>
}

interface FlagProps { h: Handle; l: Look; w: number; others: readonly Handle[]; valueMax: number; text: string; across(e: { clientX: number }): number; at(px: number): number; to(at: number, snaps: boolean): number; step(e: React.KeyboardEvent, at: number, snaps: boolean): number | null; reveal(f: number): void; near(at: number | null, left: boolean): void }
/** One handle: a line and a flag to take it by. A finger moves it from where it stood, so touching it changes nothing. */
function Flag({ h, l, w, others, valueMax, text, across, at, to, step, reveal, near }: FlagProps) {
  const drag = useRef<{ id: number; x: number; off: number; went: boolean } | null>(null), typed = useRef(0), px = xOf(l, h.at), out = px < -1 || px > w + 1
  // Inside what it bounds, unless there it would lie over its neighbour or leave the picture.
  const tight = others.some((o) => o !== h && o.row === h.row && o.side !== h.side && (xOf(l, o.at) - px) * h.side < FLAG * 2 && (xOf(l, o.at) - px) * h.side >= 0), room = (s: number) => (s > 0 ? px + FLAG <= w : px - FLAG >= 0), side = (tight || !room(h.side)) && room(-h.side) ? -h.side : h.side
  const end = (e: React.PointerEvent) => { if (drag.current?.id !== e.pointerId) return; if (drag.current.went) endGesture(); drag.current = null; near(null, false) }
  return <div className={`ed-flag ed-flag-${h.row} ed-flag-${h.id}${out ? ' out' : ''}${side < 0 ? ' back' : ''}`} style={{ transform: `translateX(${Math.max(0, Math.min(w, px)).toFixed(1)}px)` }} role="slider" tabIndex={0} aria-label={h.name} aria-valuemin={0} aria-valuemax={valueMax} aria-valuenow={h.at} aria-valuetext={text}
    onFocus={(e) => { if (out && e.currentTarget.matches(':focus-visible')) reveal(h.at) }}
    onPointerDown={(e) => { if (e.button || drag.current) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); const p = across(e); drag.current = { id: e.pointerId, x: p, off: h.at - at(p), went: false }; e.currentTarget.focus({ preventScroll: true }) }}
    onPointerMove={(e) => {
      const d = drag.current, p = across(e)
      if (d?.id !== e.pointerId || (!d.went && Math.abs(p - d.x) < SLACK[isTouch(e) ? 'touch' : 'mouse'])) return
      const f = to(at(p) + d.off, h.snaps)
      h.move(f, d.went ? 'more' : 'first')
      d.went = true
      near(f, p > w / 2)
    }}
    onPointerUp={end} onPointerCancel={end}
    onKeyDown={(e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const f = step(e, h.at, h.snaps)
      if (f === null) return
      e.preventDefault()
      // Presses in quick succession are one step of Undo.
      const t = performance.now()
      h.move(f, t - typed.current < 700 ? 'more' : 'first')
      typed.current = t
      reveal(f)
    }}><i /><b>{h.flag}</b></div>
}
