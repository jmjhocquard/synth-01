import type * as React from 'react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { BY_SIGNAL, CABLE_NAMES, cableColor } from '../patch/colors.ts'
import { checkConnection } from '../patch/rules.ts'
import { INPUTS, MODULES, OUTPUTS, inputById, moduleById, outputById } from '../spec/instrument.ts'
import type { ModuleDef, PortDef } from '../spec/types.ts'
import { aloud, editPart, plug, say, setCable, setState, state, touchJack, unplug, useStore } from '../state/store.ts'
import { Glyph } from './Glyph.tsx'
import { Field, Pop, Slide, portName } from './parts.tsx'
import { GROUPS, SHORT, landOn, refocus, setUi, useNarrow, useSlim, useUi } from './ui.ts'
import { CornersOut, Question, Trash } from './signs.tsx'

const useCables = () => useStore((s) => s.project.parts[s.focus].cables)
/** As short as on the panel, for the diagram. */
const tiny = (p: PortDef) => { const n = shortName(p).replace(/^Input (?=[AB]$)/, 'In ').replace(/^Output (?=[AB]$)/, 'Out ').replace(' channel', '').replace('Channel ', '').replace('Sample-and-hold trigger', 'Trigger').replace('Sample-and-hold input', 'Input').replace('Sample-and-hold', 'Hold').replace('Amplitude modulation', 'AM').replace('Sixteenth clock', 'Clock').replace('Random per note', 'Random'); return n === 'output' ? 'Out' : n }
/** The full name, with the word that is written beside the jack in it. */
const spoken = (p: PortDef) => { const full = portName(p.name).replace(/, output$/, ', Out'), short = tiny(p); return ` ${full.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `.includes(` ${short.toLowerCase()} `) ? full : `${full}, ${short}` }
const shortName = (p: PortDef) => portName(p.name).split(', ')[1]

/** Chooses what feeds an input. Same action as plugging a cable into the panel. */
function Source({ port }: { port: PortDef }) {
  const cables = useCables(), cable = cables.find((c) => c.to === port.id)
  const options = useMemo(() => OUTPUTS.filter((o) => checkConnection(o.id, port.id, cables).ok), [cables, port.id])
  const own = port.normal ? `${portName(outputById.get(port.normal)!.name)} (built in)` : 'Nothing'
  return (
    <Field label={shortName(port)}>{(id) => (
      <select id={id} value={cable?.from ?? ''} onChange={(e) => { if (e.target.value) plug(e.target.value, port.id); else if (cable) unplug(cable.id) }}>
        <option value="">{own}</option>
        {options.map((o) => <option key={o.id} value={o.id}>{portName(o.name)}</option>)}
      </select>
    )}</Field>
  )
}
/** What feeds a module and where it goes, beside its controls. */
export function ModulePorts({ m }: { m: ModuleDef }) {
  const cables = useCables(), probe = useStore((s) => s.probe)
  return <div className="ports">
    {m.inputs.map((p) => <Source key={p.id} port={p} />)}
    {m.outputs.length > 0 && <ul className="outs">{m.outputs.map((o) => {
      const to = cables.filter((c) => c.from === o.id).map((c) => portName(inputById.get(c.to)!.name))
      return <li key={o.id}>
        <span><b>{shortName(o)}</b> {to.length ? `goes to ${to.join(' and ')}` : 'has no cable'}</span>
        <button type="button" className="small" aria-pressed={probe === o.id} onClick={() => setState({ probe: probe === o.id ? null : o.id })}>Show on display<span className="sr">: {portName(o.name)}</span></button>
      </li>
    })}</ul>}
  </div>
}

/** Shape's section of a module, for its colour. */
const sectionOf = new Map(GROUPS.flatMap((g) => g.of.map((id) => [id as string, g.id] as const)))
/** Left to right in the direction signals run, and then the effects in a row below. The arpeggiator has no jacks. */
const COLUMNS = [['control', 'lfo1'], ['env1', 'env2', 'lfo2', 'util'], ['oscA', 'oscB'], ['noise', 'sampler', 'grains'], ['mixer'], ['filter', 'vca']], CHAIN = ['drive', 'phaser', 'chorus', 'delay', 'reverb', 'master']
interface Spot { x: number; y: number }
const bow = (a: Spot, b: Spot) => {
  // Back to the start of the row below: along the gap between the rows, not across the modules.
  if (b.x < a.x - 200 && b.y > a.y + 60) { const y = b.y - 59; return `M${a.x} ${a.y}C${a.x + 26} ${a.y} ${a.x + 26} ${y} ${a.x - 8} ${y}H${b.x + 8}C${b.x - 26} ${y} ${b.x - 26} ${b.y} ${b.x} ${b.y}` }
  const dx = b.x - a.x, pull = dx > 24 ? Math.min(90, dx * 0.5) : 46 + Math.min(80, Math.abs(dx) * 0.18), sag = Math.min(26, Math.hypot(dx, b.y - a.y) * 0.08)
  return `M${a.x} ${a.y}C${a.x + pull} ${a.y + sag} ${b.x - pull} ${b.y + sag} ${b.x} ${b.y}`
}
/** What is wired in inside is drawn as the print on the panel is: straight, with cut corners, each output in a lane of its own. */
const trace = (a: Spot, b: Spot, lane: number) => {
  // Back to a module on the left: out, along behind the modules, and in again.
  if (b.x < a.x + 24) { if (b.x < a.x - 200 && b.y > a.y + 60) return bow(a, b); const out = a.x + 11 + lane * 4, back = b.x - 12 - lane * 4, y = b.y + (a.y < b.y ? -14 : 14); return `M${a.x} ${a.y}H${out}V${y}H${back}V${b.y}H${b.x}` }
  const x = Math.max(a.x + 10, b.x - 12 - lane * 5), down = Math.sign(b.y - a.y), cut = Math.min(6, Math.abs(b.y - a.y) / 2)
  return `M${a.x} ${a.y}H${x - cut}L${x} ${a.y + down * cut}V${b.y - down * cut}L${x + cut} ${b.y}H${b.x}`
}
function Port({ p, dir, onDrag }: { p: PortDef; dir: 'in' | 'out'; onDrag?: (e: React.PointerEvent, id: string) => void }) {
  const pending = useStore((s) => s.pending), cables = useCables(), cable = dir === 'in' ? cables.find((c) => c.to === p.id) : undefined
  const verdict = useMemo(() => (dir === 'in' && pending ? checkConnection(pending, p.id, cables) : null), [dir, pending, p.id, cables])
  const fed = cable ? `from ${portName(outputById.get(cable.from)!.name)}` : p.normal ? `built in, from ${portName(outputById.get(p.normal)!.name)}` : 'free'
  return <button type="button" className={`port ${dir} sig-${p.type}${pending === p.id ? ' held' : ''}${verdict ? (verdict.ok ? ' fits' : ' no') : ''}${(dir === 'in' ? cable : cables.some((c) => c.from === p.id)) ? ' wired' : ''}`} data-port={`${dir}:${p.id}`}
    title={verdict && !verdict.ok ? verdict.reason : undefined} aria-pressed={dir === 'out' ? pending === p.id : undefined} aria-label={`${spoken(p)}, ${dir === 'out' ? 'take a cable from here' : fed}`}
    onPointerDown={dir === 'out' ? (e) => onDrag?.(e, p.id) : undefined} onClick={() => touchJack(dir, p.id)}><i /><span>{tiny(p)}</span></button>
}
/** How small the diagram is drawn so that the whole of it is seen, and how small where it scrolls all the same. */
const WHOLE = 0.74, LEAST = 0.78
/** The whole patch as a flow diagram. Built-in connections are thin lines; cables are thick, coloured, and brighten with the signal in them. */
export function Diagram() {
  const cables = useCables(), pending = useStore((s) => s.pending), chosen = useStore((s) => s.cable), module = useStore((s) => s.module), focus = useStore((s) => s.focus)
  const box = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null), ghost = useRef<SVGPathElement>(null), quit = useRef(() => {}), [spots, setSpots] = useState<ReadonlyMap<string, Spot>>(new Map()), [over, setOver] = useState('')
  const off = useStore((s) => MODULES.filter((m) => s.project.parts[s.focus].params[`${m.id}.on`] === 0).map((m) => m.id).join()).split(','), near = over || module
  const narrow = useNarrow(), fit = useUi((u) => u.fit), scale = useRef(1)
  useLayoutEffect(() => {
    const el = box.current!, wrap = el.parentElement!, read = () => {
      // Fitted, the whole is drawn at its own size and shrunk, so that every jack keeps its place among the others.
      el.style.width = el.style.minHeight = el.style.marginRight = el.style.marginBottom = ''
      const main = document.getElementById('main')!, r = wrap.getBoundingClientRect()
      // On a small screen the page scrolls and the frame is as high as what is in it, so the room is what the page leaves below its top.
      const room = narrow ? Math.max(180, main.clientHeight - (r.top - main.getBoundingClientRect().top + main.scrollTop)) : wrap.clientHeight
      // On a wide page it shrinks a little, to the width and to the height of its room, if that shows the whole. In a room too small for that, only to the width.
      const own = el.offsetWidth, all = Math.min(1, wrap.clientWidth / own, room / el.offsetHeight), by = fit ? all : narrow ? 1 : all >= WHOLE ? all : Math.max(LEAST, Math.min(1, wrap.clientWidth / own)), broad = fit ? Math.floor(wrap.clientWidth / by) : Math.max(own, Math.floor(wrap.clientWidth / by))
      scale.current = by
      // Where the height decides, the modules spread over the whole width.
      if (fit || by < 1) el.style.width = `${broad}px`
      // What shrinking leaves free is not scrolled through.
      el.style.marginRight = !fit && by < 1 ? `${Math.floor(broad * (by - 1))}px` : ''
      el.style.minHeight = !fit && by < 1 ? `${100 / by}%` : ''
      el.style.transform = fit || by < 1 ? `scale(${by})` : ''
      el.style.marginBottom = !fit && by < 1 ? `${Math.floor(el.offsetHeight * (by - 1))}px` : ''
      wrap.style.height = fit && narrow ? `${Math.ceil(el.offsetHeight * by)}px` : ''
      if (!fit) setUi({ wide: wrap.scrollWidth > wrap.clientWidth + 2 })
      const o = el.getBoundingClientRect(), m = new Map<string, Spot>()
      for (const b of el.querySelectorAll<HTMLElement>('[data-port]')) { const r = b.querySelector('i')!.getBoundingClientRect(); m.set(b.dataset.port!, { x: (r.left - o.left + r.width / 2) / by, y: (r.top - o.top + r.height / 2) / by }) }
      setSpots(m)
    }
    read()
    const w = new ResizeObserver(read)
    w.observe(el)
    w.observe(wrap)
    void document.fonts.ready.then(read)
    return () => w.disconnect()
  }, [fit, narrow])
  // Where not all of it fits, it opens at the module that is being worked on.
  useEffect(() => {
    const wrap = box.current!.parentElement!, at = box.current!.querySelector(`[data-node="${state().module}"]`)?.getBoundingClientRect(), r = wrap.getBoundingClientRect()
    if (!narrow && at && at.right > r.right) wrap.scrollLeft = at.right - r.right + 16
  }, [narrow])
  /** From the overview to the module that was pressed, at a size a finger can use. */
  const goTo = (id: string) => {
    setState({ module: id })
    if (!fit) return
    setUi({ fit: false })
    requestAnimationFrame(() => box.current?.querySelector(`[data-node="${id}"]`)?.scrollIntoView({ block: 'center', inline: 'center' }))
  }
  // Tab comes in at one place and leaves after it; the arrows go to the nearest name or jack in their direction.
  const [stop, setStop] = useState('')
  useLayoutEffect(() => {
    const all = [...box.current!.querySelectorAll<HTMLElement>('.node button')], at = all.find((b) => (b.dataset.port ?? b.dataset.name) === stop) ?? all.find((b) => b.dataset.name === module) ?? all[0]
    for (const b of all) b.tabIndex = b === at ? 0 : -1
  })
  const walk = (e: React.KeyboardEvent) => {
    const to = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], from = (e.target as Element).closest('.node button')
    if (!to || !from || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    const mid = (el: Element) => { const r = (el.querySelector('i') ?? el).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }, a = mid(from)
    let best: HTMLElement | null = null, least = Number.POSITIVE_INFINITY
    for (const b of box.current!.querySelectorAll<HTMLElement>('.node button')) {
      const q = mid(b), x = q.x - a.x, y = q.y - a.y, on = x * to[0] + y * to[1], off = Math.abs(x * to[1]) + Math.abs(y * to[0])
      if (b === from || on < 4 || b.closest('[inert]')) continue
      if (on + off * 2.5 < least) { least = on + off * 2.5; best = b }
    }
    best?.focus()
  }
  const enter = (e: React.FocusEvent) => {
    const b = (e.target as Element).closest<HTMLElement>('.node button')
    if (!b) return
    setStop(b.dataset.port ?? b.dataset.name ?? '')
    // The line of a chosen cable hangs over the top of the diagram, where the keyboard could not see what it is on.
    if (narrow && b.matches(':focus-visible') && state().cable) setState({ cable: null })
  }
  // The view can change in the middle of a drag.
  useEffect(() => () => quit.current(), [])
  const built = useMemo(() => INPUTS.filter((i) => i.normal && !cables.some((c) => c.to === i.id)), [cables])
  useEffect(() => host.onTele(() => {
    svg.current?.querySelectorAll<SVGPathElement>('[data-out]').forEach((p) => { p.style.setProperty('--v', String(Math.min(1, Math.sqrt(host.jack(Number(p.dataset.out)))))) })
  }), [])
  /** Dragging from an output to an input does in one move what two presses do. */
  const drag = (e: React.PointerEvent, from: string) => {
    if (e.button || e.pointerType === 'touch') return
    const a = spots.get(`out:${from}`)!, x0 = e.clientX, y0 = e.clientY
    let moved = false
    const move = (q: PointerEvent) => {
      if (!moved && Math.hypot(q.clientX - x0, q.clientY - y0) < 6) return
      if (!moved) setState({ pending: from })
      moved = true
      const o = box.current!.getBoundingClientRect()
      ghost.current?.setAttribute('d', bow(a, { x: (q.clientX - o.left) / scale.current, y: (q.clientY - o.top) / scale.current }))
    }
    const drop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
    }
    const end = (q: PointerEvent) => {
      drop()
      ghost.current?.setAttribute('d', '')
      if (!moved) return
      // The click that follows a drag must not pick the output up again.
      const eat = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault() }
      window.addEventListener('click', eat, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', eat, true), 0)
      const to = q.type === 'pointerup' ? document.elementFromPoint(q.clientX, q.clientY)?.closest<HTMLElement>('[data-port^="in:"]')?.dataset.port?.slice(3) : undefined
      if (to) plug(from, to); else setState({ pending: null })
    }
    quit.current = drop
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }
  return <div className={fit ? 'diagram-wrap fitted' : 'diagram-wrap'}>
    <div className={`diagram${pending ? ' choosing' : ''}${fit ? ' fit' : ''}`} ref={box} role="group" aria-label="Patch diagram, arrow keys go from jack to jack" onKeyDown={walk} onFocus={enter}>
      <svg ref={svg} className="wires" aria-hidden="true">
        {built.map((i) => { const a = spots.get(`out:${i.normal}`), b = spots.get(`in:${i.id}`); return a && b && <path key={i.id} className={`built sig-${i.type}${[i.id, i.normal!].some((x) => x.startsWith(`${near}.`)) ? ' near' : ''}`} d={trace(a, b, OUTPUTS.findIndex((o) => o.id === i.normal) % 5)} /> })}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: a shortcut for the mouse; the list beside it does the same from the keyboard */}
        {cables.map((c) => { const a = spots.get(`out:${c.from}`), b = spots.get(`in:${c.to}`), d = a && b && bow(a, b); return d && <g key={`${focus}${c.id}`} className={chosen === c.id ? 'wire on' : 'wire'} onClick={() => setState({ cable: c.id })}><path className="hit" d={d} /></g> })}
      </svg>
      {[...COLUMNS, ...CHAIN.map((id) => [id])].map((ids, i) => <div key={i} className="col">{ids.map((id) => { const m = moduleById.get(id)!, idle = off.includes(id); return <div key={id} data-node={id} className={`node group-${sectionOf.get(id)}${module === id ? ' chosen' : ''}${idle ? ' idle' : ''}`} onPointerEnter={() => setOver(id)} onPointerLeave={() => setOver('')}>
        <button type="button" className="node-name" data-name={id} aria-pressed={module === id} aria-label={fit ? `Go to ${m.name}` : undefined} onClick={() => goTo(id)}><Glyph name={id} size={fit ? 30 : 16} />{fit ? SHORT[id] ?? m.name : m.name}{idle && !fit && <small>off</small>}</button>
        <div className="node-ports" inert={fit}><div>{m.inputs.map((p) => <Port key={p.id} p={p} dir="in" />)}</div><div>{m.outputs.map((p) => <Port key={p.id} p={p} dir="out" onDrag={drag} />)}</div></div>
      </div> })}</div>)}
      {/* Your own cables lie over the modules, as they do on the instrument, so that each can be followed from end to end. Pressing goes through them. */}
      <svg className="wires over" aria-hidden="true">
        {cables.map((c) => { const a = spots.get(`out:${c.from}`), b = spots.get(`in:${c.to}`), d = a && b && bow(a, b); return d && <g key={`${focus}${c.id}`} className={chosen === c.id ? 'wire on' : 'wire'}><path className="cast" d={d} style={{ strokeWidth: 3 + Math.abs(c.amount) * 3 }} /><path className="seen" d={d} data-out={OUTPUTS.findIndex((o) => o.id === c.from)} style={{ stroke: cableColor(c), strokeWidth: 3 + Math.abs(c.amount) * 3 }} /><path className="sheen" d={d} /></g> })}
        <path ref={ghost} className="ghost" />
      </svg>
    </div>
  </div>
}
const HOW_PANEL = 'Press an output, then an input. An input without a cable gets what is wired in inside. A cable replaces it.'
const HOW = 'Press an output, then an input. The thin lines are wired in already, and those of the module you point at light up. A cable replaces them.'
const HOLDING = (from: string) => `Holding a cable from ${portName(outputById.get(from)!.name)}. Press an input that is lit.`
/** On a phone the list is far below the diagram, so what is in hand, or was pressed, is dealt with here. */
function PatchLine() {
  const pending = useStore((s) => s.pending), cables = useCables(), chosen = useStore((s) => s.cable), c = cables.find((x) => x.id === chosen)
  if (pending) return <div className="patch-line"><p role="status">{HOLDING(pending)}</p><button type="button" onClick={(e) => { setState({ pending: null, announce: aloud('Cable put down') }); landOn(e, '.port.out', '.patch-head button') }}>Put down</button></div>
  if (!c) return null
  const a = portName(outputById.get(c.from)!.name), b = portName(inputById.get(c.to)!.name)
  return <div className="patch-line on"><Slide label={`${a} to ${b}`} value={c.amount} min={-1} max={1} step={0.01} text={`${Math.round(c.amount * 100)}%`} def={1} onChange={(amount) => setCable(c.id, { amount })} />
    <button type="button" className="icon" aria-label={`Remove this cable, from ${a} to ${b}`} onClick={(e) => { unplug(c.id); landOn(e, '.port.out', '.patch-head button') }}><Trash size={20} /></button></div>
}
/** What this view is for and how it works. Beside the diagram on a large screen, above it on a phone. */
export function PatchHead() {
  const pending = useStore((s) => s.pending), diagram = useUi((u) => u.diagram), fit = useUi((u) => u.fit), wide = useUi((u) => u.wide), narrow = useNarrow(), slim = useSlim()
  // One row on a phone. What is in hand takes its place, and a chosen cable hangs below it, so the diagram never moves under a finger.
  return <div className="patch-head">
      {narrow && <PatchLine />}
      {!(narrow && pending) && <div className="bar"><h2>Cables</h2>{narrow && <p>{fit && diagram ? 'Press a module to go to it.' : slim ? 'Tap output, then input.' : 'Press an output, then an input.'}</p>}
        {(narrow || wide || fit) && diagram && <button type="button" className="icon" aria-pressed={fit} aria-label="Fit all" title="The whole patch at once" onClick={() => setUi({ fit: !fit })}><CornersOut size={20} /></button>}
        <div className="seg" role="group" aria-label="Show the patch as"><button type="button" aria-pressed={diagram} onClick={() => setUi({ diagram: true })}>Diagram</button><button type="button" aria-pressed={!diagram} onClick={() => setUi({ diagram: false })}>Panel</button></div>
        <Pop label="How cables work" icon={<Question size={20} />}><p className="help">{diagram ? `${HOW} Press a cable to change or remove it. Slide the diagram sideways to see the rest of it, or press Fit all to see the whole.` : HOW_PANEL}</p></Pop></div>}
      {!narrow && <p className="help" role="status">{pending ? `${HOLDING(pending)} Press the output again, or Escape, to put it down.` : fit && diagram ? 'Press a module to go to it.' : 'Press an output, then an input.'}</p>}
  </div>
}
/** The cable being made, and every cable with its amount. */
export function PatchList() {
  const cables = useCables(), pending = useStore((s) => s.pending), chosen = useStore((s) => s.cable), narrow = useNarrow()
  const [to, setTo] = useState(''), list = useRef<HTMLUListElement>(null)
  const targets = useMemo(() => (pending ? MODULES.flatMap((m) => m.inputs).filter((i) => checkConnection(pending, i.id, cables).ok) : []), [pending, cables])
  return (
    <section className="side" aria-label="Patch cables">
      {!narrow && <PatchHead />}
      <Pop label="Connect from a list" text="From a list"><div className="add">
        <Field label="From output">{(id) => (
          <select id={id} value={pending ?? ''} onChange={(e) => setState({ pending: e.target.value || null })}>
            <option value="">Choose an output</option>{OUTPUTS.map((o) => <option key={o.id} value={o.id}>{portName(o.name)}</option>)}
          </select>)}</Field>
        <Field label="To input">{(id) => (
          <select id={id} value={targets.some((t) => t.id === to) ? to : ''} disabled={!pending} onChange={(e) => setTo(e.target.value)}>
            <option value="">{pending ? 'Choose an input' : 'Output first'}</option>{targets.map((o) => <option key={o.id} value={o.id}>{portName(o.name)}</option>)}
          </select>)}</Field>
        <button type="button" aria-disabled={!pending || !targets.some((t) => t.id === to)} onClick={() => { if (!pending || !targets.some((t) => t.id === to)) return say('Choose an output and an input first'); plug(pending, to); setTo('') }}>Connect</button>
      </div></Pop>
      <h3>{cables.length === 0 ? 'No cables' : `${cables.length} ${cables.length === 1 ? 'cable' : 'cables'}`}</h3>
      <ul className="cables" ref={list} tabIndex={-1} aria-label="Cables">{cables.map((c, i) => {
        const a = portName(outputById.get(c.from)!.name), b = portName(inputById.get(c.to)!.name)
        return <li key={c.id} className={chosen === c.id ? 'on' : ''} onPointerEnter={() => { if (state().cable !== c.id) setState({ cable: c.id }) }} onFocus={() => setState({ cable: c.id })}>
          <div className="cable-top"><i style={{ background: cableColor(c) }} /><span>{a}<br />to {b}</span>
            <button type="button" className="icon" aria-label={`Remove cable from ${a} to ${b}`} onClick={() => { unplug(c.id); refocus(list.current, '.cable-top button', i) }}><Trash size={18} /></button></div>
          <Slide label="Amount" value={c.amount} min={-1} max={1} step={0.01} text={`${Math.round(c.amount * 100)}%`} def={1} onChange={(amount) => setCable(c.id, { amount })} />
          <Field label="Colour">{(id) => <select id={id} value={c.color === BY_SIGNAL ? BY_SIGNAL : c.color % 6} onChange={(e) => setCable(c.id, { color: Number(e.target.value) })}><option value={BY_SIGNAL}>By signal</option>{CABLE_NAMES.map((n, k) => <option key={n} value={k}>{n}</option>)}</select>}</Field>
        </li>
      })}</ul>
      {cables.length > 0 && <button type="button" className="word-key" onClick={() => { editPart('', (p) => ({ ...p, cables: [] })); setState({ cable: null, announce: aloud('All cables removed') }); refocus(list.current, '.cable-top button', 0) }}>Remove all cables</button>}
    </section>
  )
}
