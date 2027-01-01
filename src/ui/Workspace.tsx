import type * as React from 'react'
import { flushSync } from 'react-dom'
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { say, useStore } from '../state/store.ts'
import { BAR, DEFAULTS, GAP, type Layout, type Line, PANELS, PANEL_IDS, type PanelId, type Rect, type Side, type ViewId, close, dock, float, fold, isOpen, isShown, land, maximise, nudge, panelsOf, pull, show, solve } from '../workspace/layout.ts'
import { Browser } from './Browser.tsx'
import { Inside } from './Inside.tsx'
import { Quick } from './Live.tsx'
import { Diagram, PatchList } from './Patch.tsx'
import { Glass } from './Perform.tsx'
import { SequencePanels, useSequence } from './Sequence.tsx'
import { StagePanel } from './Stage.tsx'
import { StageSlot } from './StageView.tsx'
import { Field, Pop } from './parts.tsx'
import { glide } from './motion.ts'
import { refocus, setUi, useCoarse, useUi } from './ui.ts'
import { asked, backTo, change, removeOwn, renameOwn, resetAll, resetView, saveOwn, showPanel, useWork } from './work.ts'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Copy, CornersIn, CornersOut, DotsThreeVertical, Minus, PencilSimple, Plus, X } from './signs.tsx'

const WAYS = { left: ArrowLeft, right: ArrowRight, up: ArrowUp, down: ArrowDown }
/** The height of a bar that a finger can press. */
const FINGER = 44
const px = (r: Rect): React.CSSProperties => ({ left: r.x, top: r.y, width: r.w, height: r.h })
const swap = (l: Layout, a: PanelId, b: PanelId): Layout => {
  const f = (p: PanelId) => (p === a ? b : p)
  return { columns: l.columns.map((c) => ({ ...c, cells: c.cells.map((x) => ({ ...x, tabs: x.tabs.map(f) })) })), floats: l.floats.map((x) => ({ ...x, panel: f(x.panel) })), max: l.max && f(l.max) }
}
/** What a panel shows. It is drawn again only when `other` changes, not for every step of a line being dragged. `other`: for the sounds, the open instrument takes their place; for the roll, the steps are not beside it. */
const Content = memo(function Content({ id, other }: { id: PanelId; other: boolean }) {
  switch (id) {
    case 'stage': return <StageSlot />
    case 'screen': return <div className="strip"><Glass /><Quick /></div>
    case 'sounds': return other ? <Inside /> : <aside className="side" aria-label="Sounds"><Browser /></aside>
    case 'shape': return <StagePanel />
    case 'diagram': return <Diagram />
    case 'cables': return <PatchList />
    case 'roll': return <SequencePanels.roll alone={other} />
    default: { const P = SequencePanels[id]; return <P /> }
  }
})

const same = (a: Drag['to'], b: Drag['to']) => a?.by === b?.by && a?.side === b?.side
interface Drag { panel: PanelId; id: number; x: number; y: number; on: boolean; from?: Rect; to: { by: PanelId; side: Side; rect: Rect } | null }
/** A floating panel goes a tenth of the page one way. `mend` keeps it on the page. */
const shove = (l: Layout, p: PanelId, way: 'left' | 'right' | 'up' | 'down') => { const f = l.floats.find((x) => x.panel === p)!, by = way === 'left' || way === 'up' ? -0.1 : 0.1; return float(l, p, way === 'left' || way === 'right' ? { x: f.x + by } : { y: f.y + by }) }
/** A floating panel starts with some room to spare, and not so large that it hides the page. */
const roomy = (p: PanelId) => { const el = document.querySelector('.work')!; return { w: Math.min(0.7, (PANELS[p].w * 1.25) / el.clientWidth), h: Math.min(0.8, (PANELS[p].h * 1.7) / el.clientHeight) } }
/** The bar over a panel: its name or its tabs, a place to take hold of it, and everything it can do without dragging. */
function Bar({ tabs, front, rect, floating, max, folded, foldable, only, others, act, tab, hold }: { tabs: PanelId[]; front: PanelId; rect: Rect; floating?: boolean; max?: boolean; folded?: boolean; foldable?: boolean; only: boolean; /** The other panels that have a place, to share it with. */ others: PanelId[]; act: (what: string, f: (l: Layout) => Layout) => void; tab?: (p: PanelId) => void; hold: (e: React.PointerEvent, p: PanelId) => void }) {
  const { name } = PANELS[front], pick = (what: string, f: (l: Layout) => Layout) => (e: React.MouseEvent) => { e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover(); act(what, f); backTo(front) }
  // Names that have no room beside the others are in the menu of the place. The open one is always in sight.
  const row = useRef<HTMLDivElement>(null), [hid, setHid] = useState<readonly PanelId[]>([]), all = tabs.join()
  // biome-ignore lint/correctness/useExhaustiveDependencies: what is measured changes with these
  useLayoutEffect(() => {
    const el = row.current
    const see = () => {
      if (!el) return
      const keys = [...el.children] as HTMLElement[]
      for (const k of keys) k.hidden = false
      const w = keys.map((k) => k.offsetWidth + 2), at = tabs.indexOf(front), out: PanelId[] = []
      let left = el.clientWidth - 8 - (at < 0 ? 0 : w[at])
      tabs.forEach((t, i) => { if (i === at) return; if (out.length || w[i] > left) out.push(t); else left -= w[i] })
      keys.forEach((k, i) => { k.hidden = out.includes(tabs[i]) })
      setHid((was) => (was.join() === out.join() ? was : out))
    }
    see()
    void document.fonts?.ready.then(see)
  }, [all, front, rect.w])
  return <div className={floating ? 'panel-bar floating' : 'panel-bar'} data-bar={front} style={{ ...px(rect), height: useCoarse() ? FINGER : BAR }} onPointerDown={(e) => { if (!(e.target as Element).closest('.pop, .panel-tools')) hold(e, ((e.target as Element).closest('[data-tab]') as HTMLElement | null)?.dataset.tab as PanelId ?? front) }}>
    {tabs.length > 1 ? <div className="panel-tabs" ref={row} role="group" aria-label="Panels in this place">{tabs.map((t) => <button key={t} type="button" data-tab={t} aria-pressed={t === front && !folded} onClick={() => tab?.(t)}>{PANELS[t].name}</button>)}</div> : <b>{name}</b>}
    <div className="panel-tools">
      {max && <button type="button" onClick={pick(`${name} back in its place`, (l) => maximise(l, null))}><CornersIn size={18} /> Back in place</button>}
      <Pop label={`${name}, panel`} icon={<DotsThreeVertical size={20} weight="bold" />}>
        <div className="panel-menu">
          {hid.map((t) => <button key={t} type="button" onClick={(e) => { e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover(); tab?.(t) }}><ArrowRight size={18} />{PANELS[t].name}</button>)}
          {!max && <div className="seg" role="group" aria-label={`Move ${name}`}>{(Object.keys(WAYS) as (keyof typeof WAYS)[]).map((w) => { const Arrow = WAYS[w]; return <button key={w} type="button" aria-label={w[0].toUpperCase() + w.slice(1)} title={`Move ${w}`} onClick={pick(`${name} moved ${w}`, (l) => (floating ? shove(l, front, w) : nudge(l, front, w)))}><Arrow size={18} /></button> })}</div>}
          {!max && <button type="button" onClick={pick(`${name} fills the page. Escape puts it back`, (l) => maximise(l, front))}><CornersOut size={18} />Fill the page</button>}
          {!max && !only && <button type="button" onClick={pick(floating ? `${name} back among the panels` : `${name} floats`, (l) => (floating ? land(l, front) : float(l, front, roomy(front))))}>{floating ? <CornersIn size={18} /> : <Copy size={18} />}{floating ? 'Put back among the panels' : 'Float over the page'}</button>}
          {!max && others.length > 0 && <Field label="Together with">{(id) => <select id={id} value="" onChange={(e) => { const by = e.target.value as PanelId; e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover(); act(`${name} together with ${PANELS[by].name}`, (l) => dock(l, front, by, 'tab')); backTo(front) }}><option value="" disabled>Choose a panel</option>{others.map((p) => <option key={p} value={p}>{PANELS[p].name}</option>)}</select>}</Field>}
          {!max && !floating && <button type="button" disabled={!folded && !foldable} title={!folded && !foldable ? 'The only open panel of its column stays open' : undefined} onClick={pick(folded ? `${name} opened` : `${name} folded`, (l) => fold(l, front, !folded))}>{folded ? <Plus size={18} /> : <Minus size={18} />}{folded ? 'Open' : 'Fold away'}</button>}
          {!only && <button type="button" onClick={pick(`${name} closed. Panels, beside the views, brings it back`, (l) => close(l, front))}><X size={18} />Close panel</button>}
        </div>
      </Pop>
    </div>
  </div>
}
/** The line between two panels. It can be dragged, or moved with the arrow keys. Pressed twice, it goes to where it was at first. */
function Divider({ line, name, W, H, move, first }: { line: Line; name: string; W: number; H: number; /** Moves the line by some pixels. */ move: (line: Line, by: number) => void; /** The share of the first of the two at the beginning. */ first: number }) {
  const down = useRef<{ id: number; from: number; line: number } | null>(null), across = line.r === undefined
  return <div className={across ? 'divider across' : 'divider'} role="separator" tabIndex={0} aria-orientation={across ? 'vertical' : 'horizontal'} aria-label={`${across ? 'Width' : 'Height'} of ${name}`}
    aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((100 * (line.at - line.lo)) / Math.max(1, line.hi - line.lo))} style={px(line)}
    onPointerDown={(e) => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); down.current = { id: e.pointerId, from: across ? e.clientX : e.clientY, line: line.at } }}
    onPointerMove={(e) => { const d = down.current; if (!d || d.id !== e.pointerId) return; const at = across ? e.clientX : e.clientY; const by = at - d.from - (line.at - d.line); if (by) move(line, by) }}
    onPointerUp={() => { down.current = null }} onPointerCancel={() => { down.current = null }} onLostPointerCapture={() => { down.current = null }}
    onDoubleClick={() => move(line, first * (line.hi - line.lo - GAP) - (line.at - line.lo))}
    onKeyDown={(e) => { const n = { ArrowLeft: across ? -1 : 0, ArrowRight: across ? 1 : 0, ArrowUp: across ? 0 : -1, ArrowDown: across ? 0 : 1 }[e.key]; if (n) { e.preventDefault(); move(line, n * (e.shiftKey ? 0.005 : 0.025) * (across ? W : H)) } }} />
}

/**
 * The panels of a wide screen. Every panel is a sibling with a key of its own, and only its place and size change. So a panel that is moved, floated or
 * made to fill the page stays the same element: the 3D instrument is never built anew, and nothing it does is interrupted.
 */
export function Workspace() {
  useSequence()
  const view = useStore((s) => s.mode), diagram = useUi((u) => u.diagram), inside = useUi((u) => u.inside), kept = useWork((w) => w.views[view]), arrange = useWork((w) => w.arrange), recent = useWork((w) => w.recent)
  const bar = useCoarse() ? FINGER : BAR, box = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 0, h: 0 }), [drag, setDrag] = useState<Drag | null>(null), held = useRef<Drag | null>(null)
  useLayoutEffect(() => {
    const el = box.current!, see = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight })), ro = new ResizeObserver(see)
    see()
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // Patch shows either the diagram or the instrument's own jacks in the same place.
  const turned = view === 'patch' && !diagram && !isOpen(kept, 'stage')
  let l = turned ? swap(kept, 'diagram', 'stage') : kept
  // The open instrument explains itself where the sounds are, and beside it when they are closed or lie behind it.
  if (inside && isShown(l, 'stage') && !isShown(l, 'sounds') && !l.max) { const own = l.columns.flatMap((c) => c.cells).find((x) => x.tabs.includes('sounds')); l = own && !own.tabs.includes('stage') ? show(l, 'sounds') : dock(l, 'sounds', 'stage', 'right') }
  const put = (f: (l: Layout) => Layout) => change((x) => (turned ? swap(f(swap(x, 'diagram', 'stage')), 'stage', 'diagram') : f(x)), view)
  const { w: W, h: H } = size, all = arrange || view === 'studio', bars = { bar, all }, solved = solve(l, W, H, recent, bars), { cells, lines, floats } = solved, whole = { x: 0, y: 0, w: W, h: H }
  const front = new Map<PanelId, { rect: Rect; bar: boolean; z: number }>(), only = panelsOf(l).length < 2, docked = l.columns.flatMap((c) => c.cells.flatMap((x) => x.tabs))
  const named = (tabs: number) => all || tabs > 1
  if (l.max) front.set(l.max, { rect: whole, bar: true, z: 1 })
  else {
    for (const { cell, rect } of cells) if (!cell.folded) front.set(cell.tabs[cell.at], { rect, bar: named(cell.tabs.length), z: 1 })
    for (const [i, f] of floats.entries()) front.set(f.panel, { rect: f.rect, bar: true, z: 4 + 2 * i })
  }
  const shown = (p: PanelId) => front.has(p), stageOn = shown('stage'), [ever, setEver] = useState(stageOn)
  useLayoutEffect(() => { setUi({ stageOn }); if (stageOn) setEver(true) }, [stageOn])
  useEffect(() => { if (inside && !stageOn) setUi({ inside: false }) }, [inside, stageOn])
  // Panels that were moved glide from where they were, so that the eye can follow them. Only their place: what is in them has its new size at once.
  const places = useRef<Map<Element, DOMRect> | null>(null)
  const leave = () => { places.current = new Map([...box.current!.querySelectorAll('.panel:not([hidden]), .panel-bar')].map((e) => [e, e.getBoundingClientRect()])) }
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured after the layout that a move led to
  useLayoutEffect(() => {
    const was = places.current
    places.current = null
    for (const [e, a] of was ?? []) glide(e, a)
  }, [kept])
  const act = (what: string, f: (l: Layout) => Layout) => {
    const was = JSON.stringify(useWork.getState().views[view])
    leave()
    put(f)
    const still = JSON.stringify(useWork.getState().views[view]) === was
    if (still) places.current = null
    say(still ? 'Nothing moved: there is no place that way' : what)
  }
  const tab = (p: PanelId) => { asked(p); put((x) => show(x, p)); say(PANELS[p].name) }
  const move = (line: Line, by: number) => put((x) => pull(x, solved, line, by, bars))
  /** Where a line stands in the first layout of this view, as the share of what comes before it. */
  const first = (line: Line) => { const d = DEFAULTS[view], now = line.r === undefined ? l.columns : l.columns[line.c].cells, list = line.r === undefined ? d.columns : d.columns[line.c]?.cells, i = line.r ?? line.c; return list?.length === now.length ? list[i].size / (list[i].size + list[i + 1].size) : 0.5 }

  const target = (x: number, y: number, panel: PanelId): Drag['to'] => {
    const hit = cells.find(({ rect: r }) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)
    if (!hit) return null
    const by = hit.cell.tabs.find((t) => t !== panel), { rect: r } = hit
    if (!by) return null
    const fx = (x - r.x) / r.w, fy = (y - r.y) / r.h, near = Math.min(fx, 1 - fx, fy, 1 - fy)
    if (near > 0.26 || y - r.y < bar) return hit.cell.tabs.includes(panel) ? null : { by, side: 'tab', rect: r }
    if (near === fx) return { by, side: 'left', rect: { ...r, w: r.w / 2 } }
    if (near === 1 - fx) return { by, side: 'right', rect: { ...r, x: r.x + r.w / 2, w: r.w / 2 } }
    return near === fy ? { by, side: 'above', rect: { ...r, h: r.h / 2 } } : { by, side: 'below', rect: { ...r, y: r.y + r.h / 2, h: r.h / 2 } }
  }
  const hold = (e: React.PointerEvent, panel: PanelId) => {
    if (e.button || l.max || held.current) return
    const from = floats.find((f) => f.panel === panel)?.rect
    if (from) put((x) => show(x, panel))
    held.current = { panel, id: e.pointerId, x: e.clientX, y: e.clientY, on: false, from, to: null }
  }
  // The hand may leave the bar, and the bar may go away under it, so the page as a whole follows it.
  const fresh = useRef({ target, put, leave, W, H })
  fresh.current = { target, put, leave, W, H }
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = held.current, now = fresh.current
      if (!d || d.id !== e.pointerId) return
      // Let go where the page could not see it, outside the window.
      if (e.pointerType === 'mouse' && !(e.buttons & 1)) return end(e)
      const dx = e.clientX - d.x, dy = e.clientY - d.y
      if (!d.on && Math.hypot(dx, dy) < 7) return
      const was = d.to, began = !d.on
      if (!d.on) try { box.current!.setPointerCapture(e.pointerId) } catch { /* It has just been let go. */ }
      d.on = true
      if (d.from) { const { from } = d; now.put((x) => float(x, d.panel, { x: (from.x + dx) / now.W, y: (from.y + dy) / now.H, w: from.w / now.W, h: from.h / now.H })) } else {
        const r = box.current!.getBoundingClientRect()
        d.to = now.target(e.clientX - r.left, e.clientY - r.top, d.panel)
      }
      if (began || !same(was, d.to)) setDrag({ ...d })
    }
    const end = (e: PointerEvent | KeyboardEvent) => {
      const d = held.current
      if (!d || ('pointerId' in e ? d.id !== e.pointerId : e.key !== 'Escape')) return
      held.current = null
      setDrag(null)
      if (!d.on) return
      // The press that ended a drag is not a press on what lies under it.
      const over = new AbortController(), { signal } = over
      addEventListener('click', (c) => { c.stopPropagation(); c.preventDefault() }, { capture: true, once: true, signal })
      addEventListener('pointerdown', () => over.abort(), { capture: true, once: true, signal })
      setTimeout(() => over.abort(), 60)
      if (e.type === 'pointerup' && d.to) { const { by, side } = d.to; fresh.current.leave(); fresh.current.put((x) => dock(x, d.panel, by, side)); say(`${PANELS[d.panel].name} ${side === 'tab' ? 'together with' : side === 'left' || side === 'right' ? `${side} of` : side} ${PANELS[by].name}`) }
    }
    addEventListener('pointermove', move)
    addEventListener('pointerup', end)
    addEventListener('pointercancel', end)
    addEventListener('keydown', end)
    return () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); removeEventListener('keydown', end) }
  }, [])

  const body = (p: PanelId) => {
    const at = front.get(p), top = at?.bar ? bar : 0
    return <div key={p} className={`panel p-${p}${at && at.z > 1 ? ' floating' : ''}${at?.bar ? ' barred' : ''}`} hidden={!at} style={at && { ...px({ ...at.rect, y: at.rect.y + top, h: Math.max(0, at.rect.h - top) }), zIndex: at.z }}
      onPointerDown={at && at.z > 1 ? () => put((x) => (x.floats.at(-1)?.panel === p ? x : show(x, p))) : undefined}><Content id={p} other={p === 'sounds' ? inside && stageOn : p === 'roll' && !shown('steps')} /></div>
  }
  return <div className={drag?.on ? 'work dragging' : 'work'} ref={box}>
    {W > 0 && PANEL_IDS.filter((p) => shown(p) || (p === 'stage' && ever)).map(body)}
    {l.max ? <Bar key="b-max" tabs={[l.max]} front={l.max} rect={whole} max only={only} others={[]} act={act} hold={hold} />
      : <>
        {cells.filter(({ cell }) => cell.folded || named(cell.tabs.length)).map(({ cell, rect, c, r }) => <Bar key={`b-${cell.tabs[0]}`} tabs={cell.tabs} front={cell.tabs[cell.at]} rect={rect} folded={cell.folded} foldable={cells.some((x) => x.c === c && x.r !== r && !x.cell.folded)} only={only} others={docked.filter((p) => !cell.tabs.includes(p))} act={act} tab={tab} hold={hold} />)}
        {/* In a fixed order, or the element under a hand would be moved in the page and let go. */ floats.map((f, i) => ({ ...f, i })).sort((a, b) => a.panel.localeCompare(b.panel)).map(({ panel, rect, i }) => <div key={`f-${panel}`} style={{ position: 'absolute', zIndex: 5 + 2 * i }}><Bar tabs={[panel]} front={panel} rect={rect} floating only={only} others={docked} act={act} hold={hold} /><Corner panel={panel} rect={rect} W={W} H={H} put={put} /></div>)}
        {lines.map((line) => <Divider key={`${line.c}:${line.r ?? 'w'}`} line={line} W={W} H={H} move={move} first={first(line)} name={PANELS[(line.r === undefined ? l.columns[line.c]?.cells[0] : l.columns[line.c]?.cells[line.r])?.tabs[0] ?? 'stage'].name} />)}
      </>}
    {drag?.on && drag.to && <div className="drop" style={px(drag.to.rect)}><b>{PANELS[drag.panel].name}</b></div>}
  </div>
}
/** The corner that sizes a floating panel, by hand or with the arrow keys. */
function Corner({ panel, rect, W, H, put }: { panel: PanelId; rect: Rect; W: number; H: number; put: (f: (l: Layout) => Layout) => void }) {
  const down = useRef<{ id: number; x: number; y: number; w: number; h: number } | null>(null), end = () => { down.current = null }
  const to = (w: number, h: number) => put((l) => float(l, panel, { x: rect.x / W, y: rect.y / H, w: Math.min(1 - rect.x / W, w / W), h: Math.min(1 - rect.y / H, h / H) }))
  return <button type="button" className="corner" aria-label={`Size of ${PANELS[panel].name}. Use the arrow keys`} style={{ left: rect.x + rect.w - 24, top: rect.y + rect.h - 24 }}
    onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); down.current = { id: e.pointerId, x: e.clientX, y: e.clientY, w: rect.w, h: rect.h } }}
    onPointerMove={(e) => { const d = down.current; if (d?.id === e.pointerId) to(d.w + e.clientX - d.x, d.h + e.clientY - d.y) }}
    onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
    onKeyDown={(e) => { const s = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[e.key]; if (s) { e.preventDefault(); to(rect.w + s[0], rect.h + s[1]) } }} />
}

/** Which panels are open in this view, layouts to start from, and the way back. */
export function Panels() {
  const [open, setOpen] = useState(false)
  return <Pop label="Panels" text="Panels" wide onOpen={(on) => flushSync(() => setOpen(on))}>{open && <PanelList />}</Pop>
}
/** A layout drawn small: where its panels stand. */
function Plan({ l }: { l: Layout }) {
  const W = 52, H = 32
  let x = 0
  return <svg className="plan" viewBox={`-1 -1 ${W + 2} ${H + 2}`} width={54} height={34} aria-hidden="true">{l.columns.flatMap((c, i) => {
    const left = x, w = c.size * W
    let y = 0
    x += w
    return c.cells.map((cell, k) => { const top = y, h = cell.size * H; y += h; return <rect key={`${i}:${k}`} x={left + 1} y={top + 1} width={w - 2} height={h - 2} rx={1} /> })
  })}{l.floats.map((f) => <rect key={f.panel} className="over" x={f.x * W} y={f.y * H} width={f.w * W} height={f.h * H} rx={1} />)}</svg>
}
function PanelList() {
  const view = useStore((s) => s.mode), l = useWork((w) => w.views[view]), own = useWork((w) => w.own), arrange = useWork((w) => w.arrange), [name, setName] = useState(''), [renaming, setRenaming] = useState<string | null>(null)
  const start: [ViewId, string][] = [['perform', 'Play'], ['shape', 'Sound design'], ['sequence', 'Compose'], ['studio', 'Studio']]
  return <div className="panels">
      <div className="toggle"><label htmlFor="arrange">Show a bar on every panel, to move it by hand</label><input id="arrange" type="checkbox" role="switch" checked={arrange} onChange={(e) => useWork.setState({ arrange: e.target.checked })} /></div>
      <fieldset><legend>Open in this view</legend><div className="panel-list">{PANEL_IDS.map((p) => { const open = isOpen(l, p); return <label key={p}><input type="checkbox" checked={open} disabled={open && panelsOf(l).length < 2} onChange={() => { if (open) change((x) => close(x, p)); else showPanel(p); say(`${PANELS[p].name} ${open ? 'closed' : 'opened'}`) }} />{PANELS[p].name}</label> })}</div></fieldset>
      <div role="group" aria-label="Arrange this view like"><p>Arrange this view like</p><div className="plans">{start.map(([id, n]) => <button key={id} type="button" onClick={() => { change(() => DEFAULTS[id]); say(`Arranged like ${n}`) }}><Plan l={DEFAULTS[id]} />{n}</button>)}</div></div>
      {own.length > 0 && <ul className="own-layouts" aria-label="Your layouts">{own.map((o) => <li key={o.name}>{renaming === o.name
        ? <input aria-label={`New name for ${o.name}`} defaultValue={o.name} maxLength={40} ref={(el) => { if (el && document.activeElement !== el) { el.focus(); el.select() } }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setRenaming(null); refocus(e.currentTarget.closest('.panels'), '.own-layouts li > :first-child', own.indexOf(o)) } }} onBlur={(e) => { const to = e.currentTarget.value.trim(); if (to && !own.some((x) => x.name === to)) renameOwn(o.name, to); setRenaming(null); refocus(e.currentTarget.closest('.panels'), '.own-layouts li > :first-child', own.indexOf(o)) }} />
        : <button type="button" onClick={() => { change(() => o.layout); say(`Arranged like ${o.name}`) }}><Plan l={o.layout} /><span>{o.name}</span></button>}
        <button type="button" className="icon" aria-label={`Rename ${o.name}`} title="Rename" onClick={() => setRenaming(o.name)}><PencilSimple size={18} /></button><button type="button" className="icon" aria-label={`Delete ${o.name}`} onClick={(e) => { refocus(e.currentTarget.closest('.panels'), '.own-layouts li > :first-child, .own-name', own.indexOf(o)); removeOwn(o.name) }}><X size={16} /></button></li>)}</ul>}
      <form className="save-own" onSubmit={(e) => { e.preventDefault(); const n = name.trim(); if (!n) return; saveOwn(n); setName(''); say(`Layout ${n} saved`) }}><input className="own-name" aria-label="Name for this layout" placeholder="Name for this layout" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /><button type="submit" disabled={!name.trim()}>Save layout</button></form>
      <div className="resets"><button type="button" onClick={() => resetView()}>Reset this view</button><button type="button" onClick={resetAll}>Reset every view</button></div>
    </div>
}
