import { useMemo, useRef, useState } from 'react'
import { type Macro, REACH, SNAPS, reached, variation } from '../music/live.ts'
import { quickFor } from '../project/schema.ts'
import { MODULES, mustParam } from '../spec/instrument.ts'
import { formatValue, fromNorm } from '../spec/values.ts'
import { keepSnap, recall } from '../state/engine.ts'
import { editMacro, editPart, endGesture, gone, letterOf, macroOf, part, partMacros, say, setMacro, setSpot, spotName, spotOf, turn, useStore } from '../state/store.ts'
import { useSolid } from './gesture.ts'
import { Dial, ParamDial } from './Knob.tsx'
import { Launcher } from './Patterns.tsx'
import { Act, Dialog, Field, Opt, Pop, Slide } from './parts.tsx'
import { GROUPS, landOn, openDialog, refocus, setUi, usePhone, useUi } from './ui.ts'

/** What lies under the hands beside the display. */
import { Learn } from './midi/Learn.tsx'
import { ArrowCounterClockwise, ArrowsClockwise, ArrowsLeftRight, PencilSimple, Trash } from './signs.tsx'
const PAGES = { knobs: 'Knobs', macros: 'Macros', pad: 'Pad', snaps: 'Snapshots', patterns: 'Patterns' } as const
export type LivePage = keyof typeof PAGES
const OWNER: Record<string, string> = { env1: 'Filter', lfo1: 'LFO 1', lfo2: 'LFO 2', drive: 'Drive', phaser: 'Phaser', chorus: 'Chorus', delay: 'Delay', reverb: 'Reverb', arp: 'Arp', oscA: 'A', oscB: 'B', grains: 'Grain', sampler: 'Sample' }
/** "Reverb mix" rather than "Mix", because here the knob stands away from its module. */
const quickLabel = (id: string) => {
  const p = mustParam(id), who = OWNER[p.module], name = p.name.replace(/ amount$/, '')
  return !who || name.startsWith(who) ? name : `${who} ${/^[A-Z]{2}/.test(name) ? name : name.toLowerCase()}`
}
/** Four real controls of the current sound, large. Any of them can be swapped for another control. `small`: in the line of the sound, at any other place. What is on the surface of that place already is not there twice, and its seat stays free, so that the others keep theirs. */
export function Knobs({ small, at }: { small?: boolean; at?: string }) {
  const here = GROUPS.find((g) => g.id === at)?.of as readonly string[] | undefined
  const p = useStore((s) => s.project.parts[s.focus]), ids = useMemo(() => quickFor(p), [p]), editing = useUi((u) => u.swapping)
  const swap = (i: number, id: string) => editPart('', (x) => { const now = quickFor(x), next = now.map((v, k) => (k === i ? id : v === id ? now[i] : v)); return { ...x, quick: next } })
  return <div className={small ? 'line-dials' : 'quick-dials'}>{ids.map((id, i) => { const d = mustParam(id); return here?.includes(d.module) ? <div key={i} className="quick-one" /> : <div key={i} className="quick-one">
      <ParamDial p={d} size={small ? 's' : 'l'} label={quickLabel(id)} short={small && quickLabel(id).length > 8 ? OWNER[d.module] ?? d.label : undefined} turn={small} />
      {editing && !small && <select aria-label={`Quick control ${i + 1}`} value={id} onChange={(e) => swap(i, e.target.value)}>{MODULES.map((m) => <optgroup key={m.id} label={m.name}>{m.params.filter((x) => !x.options).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}</select>}
    </div> })}</div>
}

const Controls = ({ macros }: { macros?: Macro[] }) => <>{macros && <optgroup label="Macros">{macros.map((m, i) => <option key={i} value={`macro:${i}`}>{m.name}</option>)}</optgroup>}{MODULES.filter((m) => m.id !== 'master').map((m) => <optgroup key={m.id} label={m.name}>{m.params.filter((x) => !macros || !x.options).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}</>
const reach = (m: Macro) => m.to.map((d) => mustParam(d.param)).filter((p) => !p.id.endsWith('.on')).map((p) => p.name).join(', ')
function Macros() {
  const p = useStore((s) => s.project.parts[s.focus]), all = partMacros(p)
  return <div className="quick-dials">{all.map((m, i) => <div key={i} className="quick-one">
    <Dial id={`macro:${i}`} name={m.name} label={m.name} norm={m.value} text={`${Math.round(m.value * 100)}%`} size="l" help={m.to.length ? `Moves ${reach(m)}` : 'Moves nothing yet'} onNorm={(v) => setMacro(i, v)}
      onReset={() => { endGesture(); setMacro(i, 0); endGesture(); say(`${m.name} back to 0%`) }} onType={(t) => { const v = Number.parseFloat(t.replace(',', '.')); if (!Number.isFinite(v)) return false; endGesture(); setMacro(i, v / 100); endGesture(); return true }}><Learn id={`macro:${i}`} name={m.name} /></Dial>
    <small className="reach" aria-hidden="true" title={reach(m)}>{reach(m) || 'Nothing yet'}</small></div>)}</div>
}
/** One finger for two controls. Each direction is any control or macro. The two sliders do the same from the keyboard. */
function Pad() {
  const p = useStore((s) => s.project.parts[s.focus]), all = partMacros(p), xy = p.xy ?? ['filter.cutoff', 'filter.res'], down = useRef(-1), box = useRef<HTMLDivElement>(null), [x, y] = xy.map((id) => spotOf(p, id))
  const move = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect(), n = (v: number) => Math.max(0, Math.min(1, v))
    setSpot([[xy[0], n((e.clientX - r.left) / r.width)], [xy[1], n(1 - (e.clientY - r.top) / r.height)]], 'pad')
  }
  const off = (e: React.PointerEvent) => { if (down.current === e.pointerId) { down.current = -1; endGesture() } }
  useSolid(box)
  const text = (k: number) => { const id = xy[k]; return macroOf(id) >= 0 ? `${Math.round(spotOf(p, id) * 100)}%` : formatValue(mustParam(id), p.params[id]) }
  return <div className="xy">
    <div ref={box} className="xy-pad" onPointerDown={(e) => { if (e.button || down.current >= 0) return; e.currentTarget.setPointerCapture(e.pointerId); endGesture(); down.current = e.pointerId; move(e) }}
      onPointerMove={(e) => { if (down.current === e.pointerId) move(e) }} onPointerUp={off} onPointerCancel={off} onLostPointerCapture={off}>
      <i style={{ left: `clamp(11px, ${x * 100}%, 100% - 11px)`, top: `clamp(11px, ${(1 - y) * 100}%, 100% - 11px)` }} aria-hidden="true" />
      {[x, y].map((v, k) => <input key={k} type="range" className="sr" min={0} max={1} step={0.01} value={v} aria-label={`Pad, ${k ? 'up' : 'across'}: ${spotName(p, xy[k])}`} aria-valuetext={text(k)} onChange={(e) => setSpot([[xy[k], Number(e.target.value)]], `pad${k}`)} onBlur={endGesture} />)}
    </div>
    <div className="xy-of">{(['Across', 'Up'] as const).map((n, k) => <Field key={n} label={n}>{(id) => <><select id={id} value={xy[k]} onChange={(e) => editPart('', (q) => ({ ...q, xy: k ? [xy[0], e.target.value] : [e.target.value, xy[1]] }))}><Controls macros={all} /></select><b>{text(k)}</b></>}</Field>)}</div>
  </div>
}
const TIMES = [[0, 'at once'], [1, 'over a beat'], [4, 'over 4 beats'], [16, 'over 16 beats'], [32, 'over 32 beats']] as const
/** States of the sound to jump or glide to while playing. */
function Snaps() {
  const p = useStore((s) => s.project.parts[s.focus]), over = useUi((u) => u.glideTo), snaps = p.snaps ?? [], [picked, pick] = useState(-1)
  // Several may be the same sound: then only the one that was chosen, or kept last, is lit.
  const same = snaps.flatMap((s, i) => (s.params === p.params || (Object.keys(s.params).every((k) => s.params[k] === p.params[k]) && s.cables.length === p.cables.length) ? [i] : [])), lit = same.includes(picked) ? picked : same.at(-1)
  return <div className="snaps">
    <div className="snap-row">{snaps.map((s, i) => <button key={i} type="button" aria-pressed={i === lit} title={`${s.name}, from ${s.sound}`} onClick={() => { pick(i); recall(i, over) }}><span>{/^Snapshot \d+$/.test(s.name) ? <><span className="as-it-is">Snapshot </span>{s.name.slice(9)}</> : s.name}</span></button>)}
      {snaps.length < SNAPS && <button type="button" onClick={() => { pick(-1); keepSnap() }}><span>Keep<span className="as-it-is"> this sound as it is now</span></span></button>}</div>
    {snaps.length > 0 ? <Field label="Arrive">{(id) => <select id={id} value={over} onChange={(e) => setUi({ glideTo: Number(e.target.value) })}>{TIMES.map(([n, t]) => <option key={n} value={n}>{t}</option>)}</select>}</Field>
      : <p className="help">Keep a few states of a sound, then move between them while you play, at once or over some beats.</p>}
  </div>
}
/** Where there is room the four knobs are always there, and one of the other four things lies below them. On a small screen each has the place in turn. */
export function Quick() {
  const live = useUi((u) => u.live), both = !usePhone(), page: LivePage = both && live === 'knobs' ? 'macros' : live
  return <section className={`quick quick-${page}${both ? ' quick-both' : ''}`} aria-label="Quick controls">
    {both && <div className="quick-first"><Knobs /><Change page="knobs" /></div>}
    <div className="quick-page">{page === 'knobs' ? <Knobs /> : page === 'macros' ? <Macros /> : page === 'pad' ? <Pad /> : page === 'snaps' ? <Snaps /> : <Launcher />}</div>
    <div className="quick-bar"><div className="seg" role="group" aria-label="Under your hands">{Object.entries(PAGES).filter(([k]) => !both || k !== 'knobs').map(([k, n]) => <button key={k} type="button" aria-pressed={k === page} onClick={() => setUi({ live: k as LivePage, swapping: false })} aria-label={n}>{k === 'snaps' ? <span>Snap<span className="rest">shot</span>s</span> : n}</button>)}</div><Change page={page} /></div>
  </section>
}
/** Opens what the page is made of: other knobs, what a macro reaches, the names of snapshots. */
function Change({ page }: { page: LivePage }) {
  const on = useUi((u) => u.swapping), some = useStore((s) => !!s.project.parts[s.focus].snaps?.length)
  const text = page === 'knobs' ? (on ? 'Done' : 'Swap knobs') : page === 'macros' ? 'Edit macros' : 'Edit snapshots'
  if (page === 'pad' || page === 'patterns' || (page === 'snaps' && !some)) return null
  return <button type="button" className="icon" aria-label={text} title={text} aria-pressed={page === 'knobs' ? on : undefined} onClick={() => (page === 'knobs' ? setUi({ swapping: !on }) : openDialog(page === 'macros' ? 'macros' : 'snaps'))}><PencilSimple size={18} /></button>
}

export function MacroDialog() {
  const p = useStore((s) => s.project.parts[s.focus]), all = partMacros(p), [n, setN] = useState(0), m = all[n], list = useRef<HTMLUListElement>(null)
  const place = (id: string, v: number) => { const d = mustParam(id); return formatValue(d, fromNorm(d, v)) }
  // What is changed here is heard at once: the controls go to where the macro now puts them.
  const shape = (to: Macro['to'], key: string) => turn(key, reached({ to }, m.value), { macros: all.map((x, k) => (k === n ? { ...x, to } : x)) })
  const change = (i: number, d: Partial<Macro['to'][number]>, key = '') => shape(m.to.map((x, k) => (k === i ? { ...x, ...d } : x)), key)
  const add = (id: string) => {
    const now = spotOf(p, id), d = mustParam(id)
    // Waits for the next turn, so that adding a control never makes the sound jump.
    editMacro(n, { to: [...m.to, { param: id, from: now, to: d.options?.length === 2 ? 1 - now : now > 0.7 ? now - 0.3 : now + 0.3 }] })
    say(`${m.name} now moves ${d.name} too`)
  }
  return <Dialog title="Macros" kind="macros" lead={<>
    <div className="macro-names seg" role="group" aria-label="Macro">{all.map((x, i) => <button key={i} type="button" aria-pressed={i === n} onClick={() => setN(i)}>{x.name || `Macro ${i + 1}`}</button>)}</div>
    <Dial id={`macro:${n}`} name={m.name} label="Where it stands" norm={m.value} text={`${Math.round(m.value * 100)}%`} size="l" help={m.to.length ? `Moves ${reach(m)}` : 'Moves nothing yet'} onNorm={(v) => setMacro(n, v)}
      onReset={() => { endGesture(); setMacro(n, 0); endGesture(); say(`${m.name} back to 0%`) }} onType={(t) => { const v = Number.parseFloat(t.replace(',', '.')); if (!Number.isFinite(v)) return false; endGesture(); setMacro(n, v / 100); endGesture(); return true }} />
    <Field label="Name">{(id) => <input id={id} value={m.name} maxLength={24} onChange={(e) => editMacro(n, { name: e.target.value }, `macro-name${n}`)} onBlur={() => { if (!m.name.trim()) editMacro(n, { name: `Macro ${n + 1}` }); endGesture() }} />}</Field>
  </>}>
    <div className="macro-moves">
      <ul className="moves" ref={list} tabIndex={-1} aria-label={`What ${m.name} moves`}>{m.to.map((d, i) => { const name = spotName(p, d.param); return <li key={d.param}>
        <b>{name}</b>
        <span><button type="button" className="icon" aria-label={`Turn ${name} the other way`} title="The other way round" onClick={() => change(i, { from: d.to, to: d.from })}><ArrowsLeftRight size={20} /></button>
          <button type="button" className="icon" aria-label={`Take ${name} out of ${m.name}`} title="Take it out" onClick={() => { editMacro(n, { to: m.to.filter((_, k) => k !== i) }); refocus(list.current, 'button', i * 2) }}><Trash size={20} /></button></span>
        <Slide label="At 0%" value={d.from} min={0} max={1} step={0.01} text={place(d.param, d.from)} onChange={(from) => change(i, { from }, `macro-from${i}`)} />
        <Slide label="At 100%" value={d.to} min={0} max={1} step={0.01} text={place(d.param, d.to)} onChange={(to) => change(i, { to }, `macro-to${i}`)} />
      </li> })}</ul>
      {m.to.length === 0 && <p className="help">It moves nothing yet. Choose a control below.</p>}
      <Opt label="Add a control">{(id) => <select id={id} value="" disabled={m.to.length >= REACH} onChange={(e) => e.target.value && (m.to.some((d) => d.param === e.target.value) ? say('It moves that already') : add(e.target.value))}><option value="">{m.to.length >= REACH ? `${REACH} is the most` : 'Choose'}</option><Controls /></select>}</Opt>
      <div className="acts"><Act icon={<ArrowCounterClockwise size={20} />} disabled={!p.macros} onClick={() => { editPart('', ({ macros: _, ...x }) => x); say('The suggested macros are back') }}>Back to the suggested four</Act></div>
      <p className="help">A macro is one knob for several controls. They belong to the sound of instrument {letterOf()} and are saved with it.</p>
    </div>
  </Dialog>
}
export function SnapDialog() {
  const p = useStore((s) => s.project.parts[s.focus]), snaps = p.snaps ?? [], list = useRef<HTMLUListElement>(null)
  return <Dialog title="Snapshots" foot={<button type="button" className="primary" disabled={snaps.length >= SNAPS} onClick={() => keepSnap()}>Keep this sound as it is now</button>}>
    {snaps.length > 0 && <ul className="kept-snaps glass" ref={list} tabIndex={-1} aria-label="Snapshots">{snaps.map((s, i) => <li key={i}>
      <b aria-hidden="true">{i + 1}</b>
      <span><input aria-label={`Name of snapshot ${i + 1}`} value={s.name} maxLength={40} onChange={(e) => editPart(`snap${i}`, (x) => ({ ...x, snaps: x.snaps!.map((o, k) => (k === i ? { ...o, name: e.target.value } : o)) }))} onBlur={() => { if (!s.name.trim()) editPart('', (x) => ({ ...x, snaps: x.snaps!.map((o, k) => (k === i ? { ...o, name: `Snapshot ${i + 1}` } : o)) })); endGesture() }} />{s.sound !== s.name && <small>from {s.sound}</small>}</span>
      <button type="button" className="icon" aria-label={`Replace ${s.name} with the sound as it is now`} title="Replace it with the sound as it is now" onClick={() => keepSnap(i)}><ArrowsClockwise size={20} /></button>
      <button type="button" className="icon" aria-label={`Delete ${s.name}`} title="Delete" onClick={(e) => { endGesture(); editPart('', (x) => ({ ...x, snaps: x.snaps!.filter((_, k) => k !== i) })); gone(`${s.name} deleted.`); if (snaps.length > 1) refocus(list.current, 'button.icon', i * 2); else landOn(e, 'dialog[open] .dialog-foot button') }}><Trash size={20} /></button>
    </li>)}</ul>}
    {!snaps.length && <p className="none-yet">None yet. Turn the sound into something you want to come back to, and keep it here.</p>}
    <p className="help">Each one holds every knob and cable of the sound of instrument {letterOf()}. They are saved with the project.</p>
  </Dialog>
}

/** New sounds near this one. Each has a number, so one can be gone back to, and all come from the sound as it was at first. */
export function Vary() {
  const p = useStore((s) => s.project.parts[s.focus]), [scope, setScope] = useState(''), [much, setMuch] = useState(0.3), [seed, setSeed] = useState(0), base = useRef<{ from: Record<string, number>; to: unknown }>({ from: {}, to: null }), live = base.current.to === p.params
  const make = (next: number, amount: number, where: string, key: string) => {
    const from = live ? base.current.from : p.params, of = GROUPS.find((g) => g.id === where)?.of ?? MODULES.map((m) => m.id)
    turn(key, { ...from, ...variation(from, amount, next, of) })
    base.current = { from, to: part().params }
    setSeed(next)
  }
  const go = (next: number) => { endGesture(); make(next, much, scope, 'vary'); endGesture(); say(`Variation ${next}`) }
  return <Pop label="Make a variation of this sound" head="Vary this sound" text="Vary">
    <Field label="What may change">{(id) => <select id={id} value={scope} onChange={(e) => { setScope(e.target.value); if (live) make(seed, much, e.target.value, 'vary') }}><option value="">Everything</option>{GROUPS.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>}</Field>
    <Slide label="How far" value={much} min={0.05} max={1} step={0.05} text={`${Math.round(much * 100)}%`} def={0.3} onChange={(v) => { setMuch(v); if (live) make(seed, v, scope, 'vary') }} />
    <p className="help">Loudness and tuning stay as they are.{live ? ` This is number ${seed}.` : ''}</p>
    <div className="row"><button type="button" onClick={() => go(live ? seed + 1 : 1)}>{live ? 'Another' : 'Vary the sound'}</button>
      <button type="button" disabled={!live || seed < 2} onClick={() => go(seed - 1)}>The one before</button>
      <button type="button" disabled={!live} onClick={() => { endGesture(); turn('', base.current.from); say('The sound as it was') }}>As it was</button></div>
  </Pop>
}
