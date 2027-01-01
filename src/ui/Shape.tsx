import type * as React from 'react'
import { useEffect, useId, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { host } from '../audio/host.ts'
import { INPUTS, MODULES, inputById, moduleById, mustParam, outputById } from '../spec/instrument.ts'
import type { ModuleDef, ParamDef } from '../spec/types.ts'
import { fromNorm, toNorm } from '../spec/values.ts'
import { edit, editPart, endGesture, say, setParam, setState, state, useStore } from '../state/store.ts'
import { Glyph, PICTURES, plain } from './Glyph.tsx'
import { ModulePorts } from './Patch.tsx'
import * as draw from './graphs.ts'
import { useSolid } from './gesture.ts'
import { ParamDial } from './Knob.tsx'
import { ZonePicture } from './editor/ZonePicture.tsx'
import { Vary } from './Live.tsx'
import { useParam } from './parts.tsx'
import { GROUPS, SHORT, useNarrow, usePhone } from './ui.ts'
import { ArrowCounterClockwise } from './signs.tsx'

/** The settings of one module. Turning a knob elsewhere leaves its picture alone. */
const useOwn = (m: ModuleDef) => useStore(useShallow((s) => { const v = s.project.parts[s.focus].params; return Object.fromEntries(m.params.map((p) => [p.id, v[p.id]])) }))

/** The filter's curve, which is also a pad: across for the cutoff, up for the resonance. The two dials do the same from the keyboard. */
function FilterPad() {
  const p = useOwn(moduleById.get('filter')!), box = useRef<HTMLDivElement>(null), down = useRef<{ id: number; x: number; y: number; cut: number; res: number; on: boolean } | null>(null), cut = mustParam('filter.cutoff'), res = mustParam('filter.res')
  useSolid(box)
  const put = (x: number, y: number) => { setParam(cut.id, fromNorm(cut, Math.max(0, Math.min(1, x)))); setParam(res.id, fromNorm(res, Math.max(0, Math.min(1, y)))) }
  const move = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); put((e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height) }
  const x = toNorm(cut, p['filter.cutoff']) * 100, y = 40 - p['filter.res'] * 40
  const off = (e: React.PointerEvent) => { if (down.current?.id === e.pointerId) { down.current = null; endGesture() } }
  return <div ref={box} className="graph pad" title="Drag across for the cutoff, up for the resonance" onPointerDown={(e) => {
    if (e.button || down.current) return
    e.currentTarget.setPointerCapture(e.pointerId)
    endGesture()
    // A mouse takes the point where it is. A finger moves it from where it stood, and sets it with a plain tap.
    down.current = { id: e.pointerId, x: e.clientX, y: e.clientY, cut: toNorm(cut, p['filter.cutoff']), res: p['filter.res'], on: e.pointerType !== 'touch' }
    if (down.current.on) move(e)
  }}
    onPointerMove={(e) => {
      const d = down.current
      if (!d || d.id !== e.pointerId) return
      if (e.pointerType !== 'touch') return move(e)
      const r = e.currentTarget.getBoundingClientRect(), dx = e.clientX - d.x, dy = d.y - e.clientY
      if (d.on || Math.hypot(dx, dy) > 7) { d.on = true; put(d.cut + dx / r.width, d.res + dy / (r.height * 1.6)) }
    }}
    onPointerUp={(e) => { const d = down.current; if (!d || d.id !== e.pointerId) return; if (!d.on) move(e); off(e) }} onPointerCancel={off} onLostPointerCapture={off}>
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path className="g-grid" d="M0 14H100M33 0V40M66.5 0V40" /><path className="g-line" d={draw.response(p)} /></svg>
    <i style={{ left: `clamp(9px, ${x}%, 100% - 9px)`, top: `clamp(9px, ${y * 2.5}%, 100% - 9px)` }} />
    <Flow m={moduleById.get('filter')!} />
  </div>
}
/** How much is coming out of a module at this moment, as the engine reports it. */
function Flow({ m }: { m: ModuleDef }) {
  const bar = useRef<HTMLElement>(null), out = m.outputs.find((o) => o.key === 'out')?.index
  useEffect(() => {
    if (out === undefined) return
    let shown = 0
    return host.onTele(() => {
      // Falls slowly, so that short peaks can be seen.
      const v = Math.max(Math.min(1, Math.abs(host.jack(out))), shown * 0.86)
      if (Math.abs(v - shown) < 0.004 && v > 0.004) return
      shown = v < 0.004 ? 0 : v
      bar.current?.style.setProperty('transform', `scaleY(${shown.toFixed(3)})`)
    })
  }, [out])
  return out === undefined ? null : <b className="flow" ref={bar} aria-hidden="true" />
}
function Graph({ m }: { m: ModuleDef }) {
  const p = useOwn(m), tempo = useStore((s) => s.project.tempo)
  if (m.id === 'filter') return <FilterPad />
  if (m.id === 'sampler' || m.id === 'grains') return <ZonePicture grains={m.id === 'grains'} />
  const d = m.id === 'oscA' ? draw.classic(p['oscA.wave'], p['oscA.width']) : m.id === 'oscB' ? draw.table(p['oscB.table'], p['oscB.position'])
    : m.id === 'env1' || m.id === 'env2' ? draw.envelope(p, m.id) : m.id === 'lfo1' || m.id === 'lfo2' ? draw.lfo(p, m.id) : m.id === 'drive' ? draw.transfer(p) : m.id === 'reverb' ? draw.tail(p) : ''
  if (!d && m.id !== 'delay') return null
  return <div className="graph"><svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
    {m.id === 'delay' ? <path className="g-line" d={draw.echoes(p, tempo).map((e) => `M${e.x.toFixed(1)} 38V${(38 - e.h).toFixed(1)}`).join('')} /> : <path className="g-line" d={d} />}
  </svg><Flow m={m} /></div>
}
/** Says what the control under the pointer, or the one with the focus, is for. It keeps its place at the foot, so nothing moves when it speaks. */
function Explain() {
  const p = useStore((s) => (s.hover?.kind === 'param' ? mustParam(s.hover.id) : null))
  return <p className={p ? 'explain on' : 'explain'} aria-hidden="true">{p && <><b>{p.name}</b> {p.help}</>}</p>
}
function Choice({ p }: { p: ParamDef }) {
  const v = useParam(p.id), id = useId(), pictures = PICTURES[p.id]
  if (pictures) return <fieldset className="pictures" data-param={p.id}><legend><span className="sr">{p.name}: </span>{p.options![v - p.min]}</legend>
    {p.options!.map((o, i) => <label key={o} title={o}><input type="radio" className="sr" name={id} checked={v === p.min + i} onChange={() => { endGesture(); setParam(p.id, p.min + i); endGesture() }} /><Glyph name={pictures[i]} size={22} /><span className="sr">{o}</span></label>)}</fieldset>
  return <div className="choice" data-param={p.id}><label htmlFor={id}>{p.name}</label>
    <select id={id} value={v} onChange={(e) => { endGesture(); setParam(p.id, Number(e.target.value)); endGesture() }}>{p.options!.map((o, i) => <option key={o} value={p.min + i}>{o}</option>)}</select></div>
}
function Toggle({ p, short }: { p: ParamDef; short?: boolean }) {
  const v = useParam(p.id), id = useId()
  return <div className="toggle" data-param={p.id}><label htmlFor={id} className={short ? 'sr' : ''}>{p.name}</label>
    <input id={id} type="checkbox" role="switch" checked={v > 0.5} onChange={(e) => { endGesture(); setParam(p.id, e.target.checked ? 1 : 0); endGesture() }} /></div>
}
/** One control in the form that suits it. */
export function Control({ p, size }: { p: ParamDef; size?: 'l' | 'm' | 's' }) {
  return p.options?.length === 2 ? <Toggle p={p} /> : p.options ? <Choice p={p} /> : <ParamDial p={p} size={size} />
}
/** On a phone one module fills the view, and these lead to the others of its section. A lamp shows which ones are switched on. */
function Chips({ of }: { of: readonly string[] }) {
  const module = useStore((s) => s.module), params = useStore((s) => s.project.parts[s.focus].params)
  return <nav className="chips" aria-label="Module">{of.map((id) => { const m = moduleById.get(id)!, on = params[`${id}.on`]; return <button key={id} type="button" aria-current={module === id ? 'true' : undefined} onClick={() => { setState({ module: id }); document.getElementById('main')?.scrollTo(0, 0) }}>
    <Glyph name={id} size={22} /><span>{SHORT[id] ?? m.name}{SHORT[id] && SHORT[id] !== m.name && <span className="sr">, {m.name}</span>}</span>{on !== undefined && <i className={on > 0.5 ? 'on' : ''}><span className="sr">{on > 0.5 ? ', on' : ', off'}</span></i>}</button> })}</nav>
}
/** Projects from before 2.4 keep the sound they had, until their player says otherwise. */
function OldDrive() {
  const old = useStore((s) => !s.project.fine)
  return old && <p className="help">This project keeps the DRIVE of earlier versions. The new one is cleaner on high notes and a little brighter.{' '}
    <button type="button" className="small" onClick={() => { edit('', (p) => ({ ...p, fine: true })); say('Every instrument of this project uses the new DRIVE. Undo brings the old one back.'); document.querySelector<HTMLElement>('.mod-drive [role=switch]')?.focus() }}>Use the new DRIVE</button></p>
}
const near = (ids: (string | undefined)[], own: string) => { const n = [...new Set(ids)].filter((x) => x && x !== own).map((x) => SHORT[x!] ?? moduleById.get(x!)!.name); return n.length > 2 || n.join().length > 13 ? `${n[0]} +${n.length - 1}` : n.join(', ') }
/** Where the sound or the voltage of a module comes from and where it goes, with the cables that are plugged in now and the wires built in where none is. */
function Route({ m, open, onOpen }: { m: ModuleDef; open: boolean; onOpen: () => void }) {
  const cables = useStore((s) => s.project.parts[s.focus].cables), plugged = new Set(cables.map((c) => c.to)), mine = (out?: string) => (out ? outputById.get(out)?.module : undefined)
  const from = near(m.inputs.flatMap((i) => (plugged.has(i.id) ? cables.filter((c) => c.to === i.id).map((c) => mine(c.from)) : [mine(i.normal)])), m.id)
  const to = near([...cables.filter((c) => mine(c.from) === m.id).map((c) => inputById.get(c.to)?.module), ...INPUTS.filter((i) => mine(i.normal) === m.id && !plugged.has(i.id)).map((i) => i.module)], m.id)
  return <button type="button" className="route" aria-expanded={open} title="Every socket of this module" onClick={onOpen}><span aria-hidden="true">{from && <>{from}<i /></>}<b>{SHORT[m.id] ?? m.name}</b>{to && <><i />{to}</>}</span><span className="word">Wiring</span><span className="sr"> of {m.name}</span></button>
}
function Module({ m }: { m: ModuleDef }) {
  const on = m.params.find((p) => p.id === `${m.id}.on`), live = useStore((s) => !on || s.project.parts[s.focus].params[on.id] > 0.5), chosen = useStore((s) => s.module === m.id)
  const [wires, setWires] = useState(false), narrow = useNarrow(), rest = m.params.filter((p) => p !== on), picks = rest.filter((p) => p.options), dials = rest.filter((p) => !p.options)
  return <section className={`mod mod-${m.id}${live ? '' : ' off'}${chosen ? ' chosen' : ''}`} style={{ '--n': dials.length + (m.id === 'filter' ? 2 : picks.length > 2 || (on && dials.length < 4) ? 1 : 0) } as React.CSSProperties} aria-label={m.name} onPointerDown={() => setState({ module: m.id })} onFocus={() => setState({ module: m.id })}>
    <header><Glyph name={m.id} /><h3>{plain(m.title)}</h3>{on && <Toggle p={on} short />}
      <button type="button" className="small reset" aria-label={`Reset ${m.name}`} title="Back to its defaults" onClick={() => { editPart('', (x) => ({ ...x, params: { ...x.params, ...Object.fromEntries(rest.map((p) => [p.id, p.def])) } })); say(`${m.name} back to its defaults`) }}><ArrowCounterClockwise size={16} /></button>
    </header>
    {on && <p className="about">{m.help}</p>}
    <Graph m={m} />
    {picks.length > 0 && <div className="picks">{picks.map((p) => <Control key={p.id} p={p} />)}</div>}
    <div className="dials">{dials.map((p) => <ParamDial key={p.id} p={p} label={m.id === 'mixer' ? p.name.replace(' level', '').replace('Oscillator', 'Osc') : undefined} short={m.id !== 'mixer' && p.name.length > 8 ? p.label : undefined} size={!narrow && (p.id === 'filter.cutoff' || p.id === 'master.volume') ? 'l' : 'm'} />)}</div>
    {m.inputs.length + m.outputs.length > 0 && <Route m={m} open={wires} onOpen={() => setWires(!wires)} />}
    {wires && <ModulePorts m={m} />}
    {m.id === 'drive' && live && <OldDrive />}
  </section>
}
export function Shape() {
  const narrow = useNarrow(), phone = usePhone(), last = useRef<Record<string, string>>({}), module = useStore((s) => s.module), here = GROUPS.find((g) => (g.of as readonly string[]).includes(module)) ?? GROUPS[0]
  const box = useRef<HTMLDivElement>(null), [top, setTop] = useState<string | null>(null), shown = narrow ? here.id : top ?? here.id, first = useRef(here.id)
  // Opens at the module chosen elsewhere, for instance on the 3D panel.
  useEffect(() => { if (!narrow && first.current !== GROUPS[0].id) document.getElementById(`g-${first.current}`)?.scrollIntoView({ block: 'start' }) }, [narrow])
  useEffect(() => {
    const el = box.current!, on = ['pointerover', 'pointerleave', 'pointerdown', 'focusin'], own = (x: Element | null) => x?.closest<HTMLElement>('[data-param]')?.dataset.param, point = (e: Event) => {
      // Away from every control, the one that is worked from the keyboard still counts.
      const id = own(e.target as Element) ?? own(el.querySelector(':focus-visible'))
      if (state().hover?.id !== id) setState({ hover: id ? { kind: 'param', id } : null })
    }
    for (const t of on) el.addEventListener(t, point)
    return () => { for (const t of on) el.removeEventListener(t, point); setState({ hover: null }) }
  }, [])
  // A panel that is opened, moved or made larger lays its plates out anew. What was at its top stays there.
  const at = useRef({ id: here.id as string, off: 0 })
  useEffect(() => {
    if (narrow) return
    const el = box.current!, size = new ResizeObserver(() => {
      const g = document.getElementById(`g-${at.current.id}`)
      if (g && el.clientHeight) el.scrollTop = g.offsetTop - Number.parseFloat(getComputedStyle(el).scrollPaddingTop) + Math.min(at.current.off, g.offsetHeight - 40)
    })
    size.observe(el)
    return () => size.disconnect()
  }, [narrow])
  const go = (g: (typeof GROUPS)[number]) => {
    // Each section opens again at the module that was used last.
    if (narrow) { setState({ module: phone ? last.current[g.id] ?? g.of[0] : g.of[0] }); return document.getElementById('main')?.scrollTo(0, 0) }
    document.getElementById(`g-${g.id}`)?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  const scrolled = () => {
    const el = box.current!, y = el.scrollTop + Number.parseFloat(getComputedStyle(el).scrollPaddingTop) + 28, end = el.scrollTop + el.clientHeight >= el.scrollHeight - 2
    const g = GROUPS.findLast((x) => (document.getElementById(`g-${x.id}`)?.offsetTop ?? 0) <= y) ?? GROUPS[0]
    at.current = { id: g.id, off: y - 28 - (document.getElementById(`g-${g.id}`)?.offsetTop ?? 0) }
    setTop(end ? GROUPS[GROUPS.length - 1].id : g.id)
  }
  const known = (here.of as readonly string[]).includes(module) ? module : here.of[0]
  last.current[here.id] = known
  return <div className={phone ? 'shape one' : 'shape'} data-at={here.id} ref={box} onScroll={narrow ? undefined : scrolled}>
    <div className="groups"><div className="seg" role="group" aria-label="Section">{GROUPS.map((g, i) => <button key={g.id} type="button" className={`to-${g.id}`} aria-pressed={g.id === shown} onClick={() => go(g)}><i aria-hidden="true">{i + 1}</i>{g.name}</button>)}</div><Vary /></div>
    {phone && <Chips of={here.of} />}
    {GROUPS.filter((g) => !narrow || g === here).map((g) => <section key={g.id} id={`g-${g.id}`} className={`group group-${g.id}`} aria-labelledby={`h-${g.id}`}>
      <h2 id={`h-${g.id}`}>{g.name}</h2>
      <div className="mods">{g.of.filter((id) => !phone || id === known).map((id) => <Module key={id} m={moduleById.get(id)!} />)}</div>
    </section>)}
    {!narrow && <Explain />}
  </div>
}
if (import.meta.env.DEV && GROUPS.reduce((n, g) => n + g.of.length, 0) !== MODULES.length) throw new Error('A module is missing from the Shape view.')
