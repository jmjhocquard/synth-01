import type * as React from 'react'
import { useEffect, useId, useRef, } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { INPUTS, MODULES, inputById, moduleById, mustParam, outputById } from '../spec/instrument.ts'
import type { ModuleDef, ParamDef } from '../spec/types.ts'
import { fromNorm, toNorm } from '../spec/values.ts'
import { edit, endGesture, say, setParam, useStore } from '../state/store.ts'
import { Glyph, PICTURES, } from './Glyph.tsx'
import * as draw from './graphs.ts'
import { useSolid } from './gesture.ts'
import { ParamDial } from './Knob.tsx'
import { ZonePicture } from './editor/ZonePicture.tsx'
import { useParam } from './parts.tsx'
import { type Mark, Ruled } from './Ruled.tsx'
import { GROUPS, SHORT, } from './ui.ts'

/** The settings of one module. Turning a knob elsewhere leaves its picture alone. */
const useOwn = (m: ModuleDef) => useStore(useShallow((s) => { const v = s.project.parts[s.focus].params; return Object.fromEntries(m.params.map((p) => [p.id, v[p.id]])) }))

/** The pitches of the filter's picture, 20 Hz to 18 kHz. */
const HERTZ = ([[50], [100, '100'], [200], [500], [1000, '1 kHz'], [2000], [5000], [10000, '10 kHz']] as [number, string?][]).map(([hz, t]): Mark => [(Math.log(hz / 20) / Math.log(900)) * 100, t])

/** The filter's curve, which is also a pad: across for the cutoff, up for the resonance. The two dials do the same from the keyboard. */
function FilterPad() {
  const p = useOwn(moduleById.get('filter')!), box = useRef<HTMLDivElement>(null), down = useRef<{ id: number; x: number; y: number; cut: number; res: number; on: boolean } | null>(null), cut = mustParam('filter.cutoff'), res = mustParam('filter.res')
  useSolid(box)
  const put = (x: number, y: number) => { setParam(cut.id, fromNorm(cut, Math.max(0, Math.min(1, x)))); setParam(res.id, fromNorm(res, Math.max(0, Math.min(1, y)))) }
  /** The drawing itself, without its print: there the point lies under the hand. */
  const field = (e: React.PointerEvent) => e.currentTarget.querySelector('.plot')!.getBoundingClientRect()
  const move = (e: React.PointerEvent) => { const r = field(e); put((e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height) }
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
      const r = field(e), dx = e.clientX - d.x, dy = d.y - e.clientY
      if (d.on || Math.hypot(dx, dy) > 7) { d.on = true; put(d.cut + dx / r.width, d.res + dy / (r.height * 1.6)) }
    }}
    onPointerUp={(e) => { const d = down.current; if (!d || d.id !== e.pointerId) return; if (!d.on) move(e); off(e) }} onPointerCancel={off} onLostPointerCapture={off}>
    <Ruled name="Response" range="20 Hz – 18 kHz" x={HERTZ} y={[[7.5, '+12'], [14, '0 dB'], [27, '−24'], [40 - 0.5]]} zero={14} flow={<Flow m={moduleById.get('filter')!} />}
      point={<i style={{ left: `clamp(9px, ${x}%, 100% - 9px)`, top: `clamp(9px, ${y * 2.5}%, 100% - 9px)` }} />}><path className="g-line" d={draw.response(p)} /></Ruled>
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
  return out === undefined ? null : <span className="flow-of" aria-hidden="true"><b className="flow" ref={bar} /></span>
}
export function Graph({ m }: { m: ModuleDef }) {
  const p = useOwn(m), tempo = useStore((s) => s.project.tempo)
  if (m.id === 'filter') return <FilterPad />
  if (m.id === 'sampler' || m.id === 'grains') return <ZonePicture grains={m.id === 'grains'} />
  const flow = <Flow m={m} />, turns: Mark[] = [[25], [50, '1'], [75], [100, '2 turns']], path = (d: string) => <path className="g-line" d={d} />
  const show = (ruled: React.ReactNode, of?: string) => <div className={of ? `graph ${of}` : 'graph'}>{ruled}</div>
  if (m.id === 'oscA' || m.id === 'oscB') { const a = m.id === 'oscA', top = a ? 5 : 4; return show(<Ruled name="Wave" range={a ? m.params.find((q) => q.id === 'oscA.wave')!.options![p['oscA.wave']] : `Place ${Math.round(p['oscB.position'] * 100)} %`} x={turns} y={[[top, '+1'], [20, '0'], [40 - top, '−1']]} zero={20} flow={flow}>{path(a ? draw.classic(p['oscA.wave'], p['oscA.width']) : draw.table(p['oscB.table'], p['oscB.position']))}</Ruled>) }
  // Each stage stands over its letter. How wide it is grows with the third root of its time, so there is no ruler of seconds.
  if (m.id === 'env1' || m.id === 'env2') { const e = draw.stages(p, m.id); return show(<Ruled name="Envelope" range="Short times enlarged" x={e.map((v, i) => [v, 'ADSR'[i], (v + (i ? e[i - 1] : 2)) / 2])} y={[[4, '100 %'], [20.5, '50'], [37, '0']]} zero={37} flow={flow}>{path(draw.envelope(p, m.id))}</Ruled>) }
  if (m.id === 'lfo1' || m.id === 'lfo2') return show(<Ruled name="Movement" range={`Depth ${Math.round(p[`${m.id}.depth`] * 100)} %`} x={turns} y={[[5, '+100'], [20, '0'], [35, '−100']]} zero={20} flow={flow}>{path(draw.lfo(p, m.id))}</Ruled>)
  if (m.id === 'drive') return show(<Ruled name="Transfer" range="Out for in" x={[[0, '−1'], [25], [50, '0'], [75], [100, '+1 in']]} y={[[4, '+1'], [20, '0'], [36, '−1']]} zero={20} flow={flow}>{path(draw.transfer(p))}</Ruled>)
  if (m.id === 'delay') return show(<Ruled name="Echoes" range="3 s" x={[[0, '0'], [100 / 6], [100 / 3, '1 s'], [50], [200 / 3, '2 s'], [250 / 3], [100, '3 s']]} y={[[4, '100 %'], [21, '50'], [38, '0']]} zero={38} flow={flow}>{path(draw.echoes(p, tempo).map((e) => `M${e.x.toFixed(1)} 38V${(38 - e.h).toFixed(1)}`).join(''))}</Ruled>)
  if (m.id === 'reverb') return show(<Ruled name="Tail" range={`Size ${Math.round(p['reverb.size'] * 100)} %`} zero={38} flow={flow}>{path(draw.tail(p))}</Ruled>)
  if (m.id === 'noise') return show(<Ruled name="Spectrum" range={m.params[0].options![p['noise.color']]} x={[[23.7, '100'], [57.5, '1 kHz'], [91.4, '10']]} y={[[6.8, '+20'], [20, '0'], [33.2, '−20']]} zero={20} flow={flow}>{path(draw.noise(p['noise.color']))}</Ruled>)
  if (m.id === 'mixer') return show(<Ruled name="Blend" range="Level of each" x={['A', 'B', 'SUB', 'NS', 'SMP', 'GR'].map((t, i): Mark => [8.5 + i * 16.6, t])} y={[[4, '100 %'], [20.5, '50'], [37, '0']]} zero={37} flow={flow}><path className="g-line bars" d={draw.blend(p)} /></Ruled>, 'bars-of')
  if (m.id === 'vca') return show(<Ruled name="Loudness" range="Soft to hard" x={[[0, 'Soft'], [50], [100, 'Hard']]} y={[[4, 'Full'], [20.5, '½'], [37, '0']]} zero={37} flow={flow}>{path(draw.touch(p))}</Ruled>)
  if (m.id === 'util') return show(<Ruled name="Out for in" range="A yellow, B blue" x={[[0, '−1'], [50, '0'], [100, '+1 in']]} y={[[4, '+1'], [20, '0'], [36, '−1']]} zero={20}>{p['util.offset'] !== 0 && <path className="g-rest" d={draw.rest(p)} />}<path className="g-line g-two" d={draw.scaled(p['util.b'])} />{path(draw.scaled(p['util.a']))}</Ruled>)
  if (m.id === 'control') return show(<Ruled name="Two notes" range={m.params[0].options![p['control.mode']]} x={[[34, 'Second key'], [66], [98]]} y={[[12, 'G'], [31, 'C']]}>{path(draw.voices(p))}</Ruled>)
  if (m.id === 'arp') return show(<Ruled name="C E G held" range="One bar" x={[[0, '1'], [25, '2'], [50, '3'], [75, '4']]}><path className="g-line steps" d={draw.arpeggio(p)} /></Ruled>)
  if (m.id === 'phaser') return show(<Ruled name="Notches" range="In the sweep" x={[[23.7, '100'], [57.5, '1 kHz'], [91.4, '10']]} y={[[12, '0'], [30, '−20']]} zero={12} flow={flow}><path className="g-line dim" d={draw.notches(p, -1)} />{path(draw.notches(p, 0))}</Ruled>)
  if (m.id === 'chorus') return show(<Ruled name="Four copies" range="ms late" x={[[0, '0'], [50, '1 s'], [100, '2 s']]} y={[[5, '30'], [20, '20'], [35, '10']]} flow={flow}>{path(draw.copies(p))}</Ruled>)
  if (m.id === 'master') return <OutLevel volume={p['master.volume']} />
  return null
}
/** The level of this instrument over the last three seconds, and the line its volume allows. */
function OutLevel({ volume }: { volume: number }) {
  const line = useRef<SVGPathElement>(null), part = useStore((s) => s.focus)
  useEffect(() => {
    const seen = new Array<number>(90).fill(0)
    let still = true
    return host.onTele(() => {
      const v = host.tele[TELE.parts + part]
      if (v < 1e-4 && still) return
      seen.push(v); seen.shift(); still = seen.every((x) => x < 1e-4)
      line.current?.setAttribute('d', `M0 40${seen.map((x, i) => `L${((i / 89) * 100).toFixed(1)} ${draw.levelAt(x).toFixed(1)}`).join('')}V40`)
    })
  }, [part])
  return <div className="graph"><Ruled name="Level" range="Just now" y={([0, -12, -24, -36] as const).map((d): Mark => [draw.levelAt(10 ** (d / 20)), `${d}`.replace('-', '−')])} zero={draw.levelAt(1)}><path className="g-fill" ref={line} /><path className="g-line" d={`M0 ${draw.levelAt(volume ** 2 * 1.4).toFixed(1)}H100`} /></Ruled></div>
}
export function Choice({ p }: { p: ParamDef }) {
  const v = useParam(p.id), id = useId(), pictures = PICTURES[p.id]
  if (pictures) return <fieldset className="pictures" data-param={p.id}><legend><span className="sr">{p.name}: </span>{p.options![v - p.min]}</legend>
    {p.options!.map((o, i) => <label key={o} title={o}><input type="radio" className="sr" name={id} checked={v === p.min + i} onChange={() => { endGesture(); setParam(p.id, p.min + i); endGesture() }} /><Glyph name={pictures[i]} size={22} /><span className="sr">{o}</span></label>)}</fieldset>
  return <div className="choice" data-param={p.id}><label htmlFor={id}>{p.name}</label>
    <select id={id} value={v} onChange={(e) => { endGesture(); setParam(p.id, Number(e.target.value)); endGesture() }}>{p.options!.map((o, i) => <option key={o} value={p.min + i}>{o}</option>)}</select></div>
}
export function Toggle({ p, short }: { p: ParamDef; short?: boolean }) {
  const v = useParam(p.id), id = useId()
  return <div className="toggle" data-param={p.id}><label htmlFor={id}>{short ? <span className="sr">{p.name}</span> : p.name}</label>
    <input id={id} type="checkbox" role="switch" checked={v > 0.5} onChange={(e) => { endGesture(); setParam(p.id, e.target.checked ? 1 : 0); endGesture() }} /></div>
}
/** One control in the form that suits it. */
export function Control({ p, size }: { p: ParamDef; size?: 'l' | 'm' | 's' }) {
  return p.options?.length === 2 ? <Toggle p={p} /> : p.options ? <Choice p={p} /> : <ParamDial p={p} size={size} />
}
/** Projects from before 2.4 keep the sound they had, until their player says otherwise. */
export function OldDrive() {
  const old = useStore((s) => !s.project.fine)
  return old && <p className="help">This project keeps the DRIVE of earlier versions. The new one is cleaner on high notes and a little brighter.{' '}
    <button type="button" className="small" onClick={() => { edit('', (p) => ({ ...p, fine: true })); say('Every instrument of this project uses the new DRIVE. Undo brings the old one back.'); document.querySelector<HTMLElement>('.lead-drive [role=switch]')?.focus() }}>Use the new DRIVE</button></p>
}
const near = (ids: (string | undefined)[], own: string) => { const n = [...new Set(ids)].filter((x) => x && x !== own).map((x) => SHORT[x!] ?? moduleById.get(x!)!.name); return n.length > 2 || n.join().length > 13 ? `${n[0]} +${n.length - 1}` : n.join(', ') }
/** Where the sound or the voltage of a module comes from and where it goes, with the cables that are plugged in now and the wires built in where none is. */
export function Route({ m, open, onOpen }: { m: ModuleDef; open: boolean; onOpen: () => void }) {
  const cables = useStore((s) => s.project.parts[s.focus].cables), plugged = new Set(cables.map((c) => c.to)), mine = (out?: string) => (out ? outputById.get(out)?.module : undefined)
  const from = near(m.inputs.flatMap((i) => (plugged.has(i.id) ? cables.filter((c) => c.to === i.id).map((c) => mine(c.from)) : [mine(i.normal)])), m.id)
  const to = near([...cables.filter((c) => mine(c.from) === m.id).map((c) => inputById.get(c.to)?.module), ...INPUTS.filter((i) => mine(i.normal) === m.id && !plugged.has(i.id)).map((i) => i.module)], m.id)
  return <button type="button" className="route" aria-expanded={open} title="Every socket of this module" onClick={onOpen}><span aria-hidden="true">{from && <>{from}<i /></>}<b>{SHORT[m.id] ?? m.name}</b>{to && <><i />{to}</>}</span><span className="word">Wiring</span><span className="sr"> of {m.name}</span></button>
}
if (import.meta.env.DEV && GROUPS.reduce((n, g) => n + g.of.length, 0) !== MODULES.length) throw new Error('A module is missing from the Shape view.')
