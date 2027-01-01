/** One stage of the signal: a module leads with a large glass and large controls, the others stand beside it with their own glass and the controls that are turned most. */
import type * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import { moduleById, mustParam } from '../spec/instrument.ts'
import type { ModuleDef } from '../spec/types.ts'
import { editPart, say, setState, state, useStore } from '../state/store.ts'
import { Glyph } from './Glyph.tsx'
import { ParamDial } from './Knob.tsx'
import { Vary } from './Live.tsx'
import { ModulePorts } from './Patch.tsx'
import { Control, Graph, OldDrive, Route, Toggle } from './Shape.tsx'
import { GROUPS, SHORT, landOn, useLow, useNarrow, usePhone, useTight } from './ui.ts'
import { ArrowCounterClockwise } from './signs.tsx'

const parted = (m: ModuleDef) => { const on = m.params.find((p) => p.id === `${m.id}.on`), rest = m.params.filter((p) => p !== on); return { on, rest, picks: rest.filter((p) => p.options), dials: rest.filter((p) => !p.options) } }
/** As a panel of Studio it has the four stages as words above it, because the line stands for Studio there. */
export function StagePanel() {
  const module = useStore((s) => s.module), here = GROUPS.find((g) => (g.of as readonly string[]).includes(module)) ?? GROUPS[0], last = useRef<Record<string, string>>({})
  last.current[here.id] = module
  return <div className="stage-panel"><div className="seg" role="group" aria-label="Section">{GROUPS.map((g) => <button key={g.id} type="button" aria-pressed={g === here} onClick={() => setState({ module: last.current[g.id] ?? g.of[0] })}>{g.name}</button>)}</div><Stage panel /></div>
}
const useLive = (m: ModuleDef) => { const on = `${m.id}.on`; return useStore((s) => (s.project.parts[s.focus].params[on] ?? 1) > 0.5) }
function Lead({ m, panel }: { m: ModuleDef; panel: boolean }) {
  const { on, rest, picks, dials } = parted(m), live = useLive(m), [wires, setWires] = useState(false), narrow = useNarrow(), tight = useTight(), phone = usePhone()
  return <section className={`lead lead-${m.id}${live ? '' : ' off'}`} aria-label={m.name}>
    <header><h2>{narrow ? m.name : <><span aria-hidden="true">{SHORT[m.id] ?? m.name}</span><span className="sr">{m.name}</span></>}</h2>{on && <Toggle p={on} short />}{m.inputs.length + m.outputs.length > 0 && <Route m={m} open={wires} onOpen={() => setWires(!wires)} />}
      <button type="button" className="icon reset" aria-label={`Reset ${m.name}`} title="Back to its defaults" onClick={() => { editPart('', (x) => ({ ...x, params: { ...x.params, ...Object.fromEntries(rest.map((p) => [p.id, p.def])) } })); say(`${m.name} back to its defaults`) }}><ArrowCounterClockwise size={18} /></button></header>
    {picks.length > 0 && <div className="picks">{picks.map((p) => <Control key={p.id} p={p} />)}</div>}
    <Graph m={m} />
    <div className="lead-dials" data-n={dials.length}>{dials.map((p, i) => <ParamDial key={p.id} p={p} label={m.id === 'mixer' ? p.name.replace(' level', '').replace('Oscillator', 'Osc') : undefined} size={i === 0 || p.id === 'master.volume' ? 'l' : 'm'} short={p.name.length > (panel || tight || narrow || phone ? 7 : 9) ? p.label : undefined} />)}</div>
    {!narrow && <About m={m} />}
    {wires && <ModulePorts m={m} />}{m.id === 'drive' && live && <OldDrive />}
  </section>
}
/** On a small screen the modules of a stage stand in one row of words, with a lamp where one can be switched on. */
function Mods({ of, at }: { of: readonly string[]; at: string }) {
  const params = useStore((s) => s.project.parts[s.focus].params)
  return <nav className="of-stage seg" aria-label="Module">{of.map((id) => { const m = moduleById.get(id)!, on = params[`${id}.on`]; return <button key={id} type="button" aria-current={id === at ? 'true' : undefined} onClick={() => { setState({ module: id }); document.getElementById('main')?.scrollTo(0, 0) }}>{SHORT[id] ?? m.name}{SHORT[id] && SHORT[id] !== m.name && <span className="sr">, {m.name}</span>}{on !== undefined && <i className={on > 0.5 ? 'on' : ''}><span className="sr">{on > 0.5 ? ', on' : ', off'}</span></i>}</button> })}</nav>
}
function Aside({ m }: { m: ModuleDef }) {
  const { on, dials } = parted(m), live = useLive(m)
  return <section className={`sub sub-${m.id}${live ? '' : ' off'}`} aria-label={m.name}>
    <header><button type="button" className="sub-name" title={`All of ${m.name}`} onClick={(e) => { setState({ module: m.id }); landOn(e, `.lead-${m.id} .reset`) }}><Glyph name={m.id} size={18} />{SHORT[m.id] ?? m.name}{SHORT[m.id] && SHORT[m.id] !== m.name && <span className="sr">, {m.name}</span>}</button>{on && <Toggle p={on} short />}</header>
    <Graph m={m} />
    <div className="sub-dials" data-n={dials.length}>{dials.map((p) => <ParamDial key={p.id} p={p} size="s" turn short={p.name.length > 7 ? p.label : undefined} />)}</div>
  </section>
}
/** What the module does, or what the control under the pointer does. */
function About({ m }: { m: ModuleDef }) {
  const p = useStore((s) => (s.hover?.kind === 'param' ? mustParam(s.hover.id) : null))
  return <p className={p ? 'about on' : 'about'}>{p ? <><b>{p.name}</b> {p.help}</> : m.help}</p>
}
export function Stage({ panel = false }: { panel?: boolean }) {
  const module = useStore((s) => s.module), here = GROUPS.find((g) => (g.of as readonly string[]).includes(module)) ?? GROUPS[0], lead = (here.of as readonly string[]).includes(module) ? module : here.of[0], box = useRef<HTMLDivElement>(null)
  // What lies under the pointer is shown on the instrument and explained in words.
  useEffect(() => {
    const el = box.current!, on = ['pointerover', 'pointerleave', 'pointerdown', 'focusin'], own = (x: Element | null) => x?.closest<HTMLElement>('[data-param]')?.dataset.param, point = (e: Event) => { const id = own(e.target as Element) ?? own(el.querySelector(':focus-visible')); if (state().hover?.id !== id) setState({ hover: id ? { kind: 'param', id } : null }) }
    for (const t of on) el.addEventListener(t, point)
    return () => { for (const t of on) el.removeEventListener(t, point); setState({ hover: null }) }
  }, [])
  const narrow = useNarrow(), phone = usePhone(), low = useLow()
  // On a wide screen the modules stand side by side in the order of the signal, and the chosen one is open at its own place.
  const rows = Math.max(...here.of.filter((x) => x !== lead).map((x) => Math.ceil(parted(moduleById.get(x)!).dials.length / 2)))
  if (!narrow) return <div className={`stage-work rack rows-${rows} stage-${here.id}`} ref={box} role="group" aria-label={`Modules of ${here.name}`} style={{ '--n': here.of.length - 1, '--rows': rows } as React.CSSProperties}>{here.of.map((x) => (x === lead ? <Lead key={`open ${x}`} panel={panel} m={moduleById.get(x)!} /> : <Aside key={x} m={moduleById.get(x)!} />))}</div>
  return <div className={`stage-work stage-${here.id}`} ref={box}>
    <Mods of={here.of} at={lead} />
    <Lead key={lead} panel={panel} m={moduleById.get(lead)!} />
    {!phone && <div className="beside-lead" role="group" aria-label={`The rest of ${here.name}`}>{here.of.filter((x) => x !== lead).map((x) => <Aside key={x} m={moduleById.get(x)!} />)}</div>}
    {!low && <div className="stage-foot"><Vary /></div>}
  </div>
}
