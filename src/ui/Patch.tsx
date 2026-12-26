import type * as React from 'react'
import { Question } from '@phosphor-icons/react/dist/csr/Question'
import { Trash } from '@phosphor-icons/react/dist/csr/Trash'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { CABLE_COLORS, CABLE_NAMES, wireColor } from '../patch/colors.ts'
import { checkConnection } from '../patch/rules.ts'
import { INPUTS, MODULES, OUTPUTS, inputById, moduleById, outputById } from '../spec/instrument.ts'
import type { ModuleDef, PortDef } from '../spec/types.ts'
import { aloud, editPart, plug, say, setCable, setState, state, touchJack, unplug, useStore } from '../state/store.ts'
import { Glyph } from './Glyph.tsx'
import { Field, Pop, Slide, portName } from './parts.tsx'
import { GROUPS, landOn, refocus, setUi, useNarrow, useUi } from './ui.ts'

const useCables = () => useStore((s) => s.project.parts[s.focus].cables)
/** As short as on the panel, for the diagram. */
const tiny = (p: PortDef) => { const n = shortName(p).replace(' channel', '').replace('Channel ', '').replace('Sample-and-hold trigger', 'Trigger').replace('Sample-and-hold input', 'Input').replace('Sample-and-hold', 'Hold').replace('Amplitude modulation', 'AM').replace('Sixteenth clock', 'Clock').replace('Random per note', 'Random'); return n === 'output' ? 'Out' : n }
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
function Port({ p, dir, onDrag }: { p: PortDef; dir: 'in' | 'out'; onDrag?: (e: React.PointerEvent, id: string) => void }) {
  const pending = useStore((s) => s.pending), cables = useCables(), cable = dir === 'in' ? cables.find((c) => c.to === p.id) : undefined
  const verdict = useMemo(() => (dir === 'in' && pending ? checkConnection(pending, p.id, cables) : null), [dir, pending, p.id, cables])
  const fed = cable ? `from ${portName(outputById.get(cable.from)!.name)}` : p.normal ? `built in, from ${portName(outputById.get(p.normal)!.name)}` : 'free'
  return <button type="button" className={`port ${dir} sig-${p.type}${pending === p.id ? ' held' : ''}${verdict ? (verdict.ok ? ' fits' : ' no') : ''}${cable ? ' wired' : ''}`} data-port={`${dir}:${p.id}`}
    title={verdict && !verdict.ok ? verdict.reason : undefined} aria-pressed={dir === 'out' ? pending === p.id : undefined} aria-label={`${spoken(p)}, ${dir === 'out' ? 'take a cable from here' : fed}`}
    onPointerDown={dir === 'out' ? (e) => onDrag?.(e, p.id) : undefined} onClick={() => touchJack(dir, p.id)}><i />{tiny(p)}</button>
}
/** The whole patch as a flow diagram. Built-in connections are thin lines; cables are thick, coloured, and brighten with the signal in them. */
export function Diagram() {
  const cables = useCables(), pending = useStore((s) => s.pending), chosen = useStore((s) => s.cable), module = useStore((s) => s.module), focus = useStore((s) => s.focus)
  const box = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null), ghost = useRef<SVGPathElement>(null), quit = useRef(() => {}), [spots, setSpots] = useState<ReadonlyMap<string, Spot>>(new Map()), [over, setOver] = useState('')
  const off = useStore((s) => MODULES.filter((m) => s.project.parts[s.focus].params[`${m.id}.on`] === 0).map((m) => m.id).join()).split(','), near = over || module
  useLayoutEffect(() => {
    const el = box.current!, read = () => {
      const o = el.getBoundingClientRect(), m = new Map<string, Spot>()
      for (const b of el.querySelectorAll<HTMLElement>('[data-port]')) { const r = b.querySelector('i')!.getBoundingClientRect(); m.set(b.dataset.port!, { x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height / 2 }) }
      setSpots(m)
    }
    read()
    const w = new ResizeObserver(read)
    w.observe(el)
    void document.fonts.ready.then(read)
    return () => w.disconnect()
  }, [])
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
      ghost.current?.setAttribute('d', bow(a, { x: q.clientX - o.left, y: q.clientY - o.top }))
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
  return <div className="diagram-wrap">
    <div className={pending ? 'diagram choosing' : 'diagram'} ref={box} role="group" aria-label="Patch diagram">
      <svg ref={svg} className="wires" aria-hidden="true">
        {built.map((i) => { const a = spots.get(`out:${i.normal}`), b = spots.get(`in:${i.id}`); return a && b && <path key={i.id} className={[i.id, i.normal!].some((x) => x.startsWith(`${near}.`)) ? 'built near' : 'built'} d={bow(a, b)} /> })}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: a shortcut for the mouse; the list beside it does the same from the keyboard */}
        {cables.map((c) => { const a = spots.get(`out:${c.from}`), b = spots.get(`in:${c.to}`), d = a && b && bow(a, b); return d && <g key={`${focus}${c.id}`} className={chosen === c.id ? 'wire on' : 'wire'} onClick={() => setState({ cable: c.id })}>
          <path className="hit" d={d} /><path className="seen" d={d} data-out={OUTPUTS.findIndex((o) => o.id === c.from)} style={{ stroke: wireColor(c.color), strokeWidth: 2 + Math.abs(c.amount) * 3 }} /></g> })}
        <path ref={ghost} className="ghost" />
      </svg>
      {[...COLUMNS, ...CHAIN.map((id) => [id])].map((ids, i) => <div key={i} className="col">{ids.map((id) => { const m = moduleById.get(id)!, idle = off.includes(id); return <div key={id} className={`node group-${sectionOf.get(id)}${module === id ? ' chosen' : ''}${idle ? ' idle' : ''}`} onPointerEnter={() => setOver(id)} onPointerLeave={() => setOver('')}>
        <button type="button" className="node-name" aria-pressed={module === id} onClick={() => setState({ module: id })}><Glyph name={id} size={16} />{m.name}{idle && <small>off</small>}</button>
        <div className="node-ports"><div>{m.inputs.map((p) => <Port key={p.id} p={p} dir="in" />)}</div><div>{m.outputs.map((p) => <Port key={p.id} p={p} dir="out" onDrag={drag} />)}</div></div>
      </div> })}</div>)}
    </div>
  </div>
}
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
  const pending = useStore((s) => s.pending), diagram = useUi((u) => u.diagram), narrow = useNarrow()
  // One row on a phone. What is in hand takes its place, and a chosen cable hangs below it, so the diagram never moves under a finger.
  return <div className="patch-head">
      {narrow && <PatchLine />}
      {!(narrow && pending) && <div className="bar"><h2>Cables</h2>{narrow && <p>Press an output, then an input.</p>}
        <div className="seg" role="group" aria-label="Show the patch as"><button type="button" aria-pressed={diagram} onClick={() => setUi({ diagram: true })}>Diagram</button><button type="button" aria-pressed={!diagram} onClick={() => setUi({ diagram: false })}>Panel</button></div>
        {narrow && <Pop label="How cables work" icon={<Question size={20} />}><p className="help">{HOW} Press a cable to change or remove it. Slide the diagram sideways to see the rest of it.</p></Pop>}</div>}
      {narrow ? null : pending ? <p className="help">{HOLDING(pending)} Press the output again, or Escape, to put it down.</p> : <p className="help">{HOW} The bin in the list takes it out.</p>}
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
      <div className="add">
        <Field label="From output">{(id) => (
          <select id={id} value={pending ?? ''} onChange={(e) => setState({ pending: e.target.value || null })}>
            <option value="">Choose an output</option>{OUTPUTS.map((o) => <option key={o.id} value={o.id}>{portName(o.name)}</option>)}
          </select>)}</Field>
        <Field label="To input">{(id) => (
          <select id={id} value={targets.some((t) => t.id === to) ? to : ''} disabled={!pending} onChange={(e) => setTo(e.target.value)}>
            <option value="">{pending ? 'Choose an input' : 'Choose an output first'}</option>{targets.map((o) => <option key={o.id} value={o.id}>{portName(o.name)}</option>)}
          </select>)}</Field>
        <button type="button" aria-disabled={!pending || !targets.some((t) => t.id === to)} onClick={() => { if (!pending || !targets.some((t) => t.id === to)) return say('Choose an output and an input first'); plug(pending, to); setTo('') }}>Connect</button>
      </div>
      <h3>{cables.length === 0 ? 'No cables' : `${cables.length} ${cables.length === 1 ? 'cable' : 'cables'}`}</h3>
      <ul className="cables" ref={list} tabIndex={-1} aria-label="Cables">{cables.map((c, i) => {
        const a = portName(outputById.get(c.from)!.name), b = portName(inputById.get(c.to)!.name)
        return <li key={c.id} className={chosen === c.id ? 'on' : ''} onPointerEnter={() => { if (state().cable !== c.id) setState({ cable: c.id }) }} onFocus={() => setState({ cable: c.id })}>
          <div className="cable-top"><i style={{ background: CABLE_COLORS[c.color % 6] }} /><span>{a}<br />to {b}</span>
            <button type="button" className="icon" aria-label={`Remove cable from ${a} to ${b}`} onClick={() => { unplug(c.id); refocus(list.current, '.cable-top button', i) }}><Trash size={18} /></button></div>
          <Slide label="Amount" value={c.amount} min={-1} max={1} step={0.01} text={`${Math.round(c.amount * 100)}%`} def={1} onChange={(amount) => setCable(c.id, { amount })} />
          <Field label="Colour">{(id) => <select id={id} value={c.color % 6} onChange={(e) => setCable(c.id, { color: Number(e.target.value) })}>{CABLE_NAMES.map((n, k) => <option key={n} value={k}>{n}</option>)}</select>}</Field>
        </li>
      })}</ul>
      {cables.length > 0 && <button type="button" onClick={() => { editPart('', (p) => ({ ...p, cables: [] })); setState({ cable: null, announce: aloud('All cables removed') }); refocus(list.current, '.cable-top button', 0) }}>Remove all cables</button>}
    </section>
  )
}
