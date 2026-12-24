import { CaretLeft } from '@phosphor-icons/react/dist/csr/CaretLeft'
import { CaretRight } from '@phosphor-icons/react/dist/csr/CaretRight'
import { Trash } from '@phosphor-icons/react/dist/csr/Trash'
import { useMemo, useRef, useState } from 'react'
import { checkConnection } from '../patch/rules.ts'
import { MODULES, OUTPUTS, inputById, moduleById, outputById } from '../spec/instrument.ts'
import type { ModuleDef, PortDef } from '../spec/types.ts'
import { aloud, editPart, plug, say, setCable, setState, unplug, useStore } from '../state/store.ts'
import { CABLE_COLORS, CABLE_NAMES } from '../patch/colors.ts'
import { Field, ParamControl, Slide, portName } from './parts.tsx'
import { refocus, setUi, useUi } from './ui.ts'

const useCables = () => useStore((s) => s.project.parts[s.focus].cables)

/** Chooses what feeds an input. Same action as plugging a cable into the panel. */
function Source({ port }: { port: PortDef }) {
  const cables = useCables(), cable = cables.find((c) => c.to === port.id)
  const options = useMemo(() => OUTPUTS.filter((o) => checkConnection(o.id, port.id, cables).ok), [cables, port.id])
  const own = port.normal ? `${portName(outputById.get(port.normal)!.name)} (built in)` : 'Nothing'
  return (
    <Field label={portName(port.name).split(', ')[1]}>{(id) => (
      <select id={id} value={cable?.from ?? ''} onChange={(e) => { if (e.target.value) plug(e.target.value, port.id); else if (cable) unplug(cable.id) }}>
        <option value="">{own}</option>
        {options.map((o) => <option key={o.id} value={o.id}>{portName(o.name)}</option>)}
      </select>
    )}</Field>
  )
}
function Outputs({ m }: { m: ModuleDef }) {
  const cables = useCables(), probe = useStore((s) => s.probe)
  return <ul className="outs">{m.outputs.map((o) => {
    const to = cables.filter((c) => c.from === o.id).map((c) => portName(inputById.get(c.to)!.name))
    return <li key={o.id}>
      <span><b>{portName(o.name).split(', ')[1]}</b> {to.length ? `goes to ${to.join(' and ')}` : 'has no cable'}</span>
      <button type="button" aria-pressed={probe === o.id} onClick={() => setState({ probe: probe === o.id ? null : o.id })}>Show on display<span className="sr">: {portName(o.name)}</span></button>
    </li>
  })}</ul>
}
export function ModulePicker() {
  const id = useStore((s) => s.module), i = MODULES.findIndex((m) => m.id === id)
  const go = (d: number) => setState({ module: MODULES[(i + d + MODULES.length) % MODULES.length].id })
  return (
    <div className="picker">
      <button type="button" className="icon" aria-label="Previous module" onClick={() => go(-1)}><CaretLeft size={18} /></button>
      <select aria-label="Module" value={id} onChange={(e) => setState({ module: e.target.value })}>{MODULES.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
      <button type="button" className="icon" aria-label="Next module" onClick={() => go(1)}><CaretRight size={18} /></button>
    </div>
  )
}
export function Inspector() {
  const m = moduleById.get(useStore((s) => s.module))!, explain = useUi((u) => u.explain)
  return (
    <section className={explain ? 'side explain' : 'side'} aria-label="Module controls">
      <h2 className="sr">{m.name}</h2>
      <ModulePicker />
      <p className="help">{m.help}</p>
      {m.params.some((p) => p.help) && <button type="button" className="small" aria-pressed={explain} onClick={() => setUi({ explain: !explain })}>Explain each control</button>}
      <div className="ctls">{m.params.map((p) => <ParamControl key={p.id} p={p} />)}</div>
      {m.inputs.length > 0 && <><h3>Inputs</h3><div className="ctls">{m.inputs.map((p) => <Source key={p.id} port={p} />)}</div></>}
      {m.outputs.length > 0 && <><h3>Outputs</h3><Outputs m={m} /></>}
    </section>
  )
}
export function PatchLab() {
  const cables = useCables(), pending = useStore((s) => s.pending), chosen = useStore((s) => s.cable)
  const [to, setTo] = useState(''), list = useRef<HTMLUListElement>(null)
  const targets = useMemo(() => (pending ? MODULES.flatMap((m) => m.inputs).filter((i) => checkConnection(pending, i.id, cables).ok) : []), [pending, cables])
  return (
    <section className="side" aria-label="Patch cables">
      <h2>Patch</h2>
      <p className="help">Pull a cable from an output to an input on the panel, or choose both ends here. Modules are already wired inside; a cable replaces that wiring.</p>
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
        return <li key={c.id} className={chosen === c.id ? 'on' : ''} onPointerEnter={() => setState({ cable: c.id })} onFocus={() => setState({ cable: c.id })}>
          <div className="cable-top"><i style={{ background: CABLE_COLORS[c.color % 6] }} /><span>{a}<br />to {b}</span>
            <button type="button" className="icon" aria-label={`Remove cable from ${a} to ${b}`} onClick={() => { unplug(c.id); refocus(list.current, '.cable-top button', i) }}><Trash size={18} /></button></div>
          <Slide label="Amount" value={c.amount} min={-1} max={1} step={0.01} text={`${Math.round(c.amount * 100)}%`} onChange={(amount) => setCable(c.id, { amount })} />
          <Field label="Colour">{(id) => <select id={id} value={c.color % 6} onChange={(e) => setCable(c.id, { color: Number(e.target.value) })}>{CABLE_NAMES.map((n, i) => <option key={n} value={i}>{n}</option>)}</select>}</Field>
        </li>
      })}</ul>
      {cables.length > 0 && <button type="button" onClick={() => { editPart('', (p) => ({ ...p, cables: [] })); setState({ cable: null, announce: aloud('All cables removed') }); refocus(list.current, '.cable-top button', 0) }}>Remove all cables</button>}
      <details><summary>Controls of the chosen module</summary><Inspector /></details>
    </section>
  )
}
