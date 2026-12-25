import { ArrowsLeftRight } from '@phosphor-icons/react/dist/csr/ArrowsLeftRight'
import { PencilSimple } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { Trash } from '@phosphor-icons/react/dist/csr/Trash'
import { useEffect, useMemo, useRef, useState } from 'react'
import { type Macro, REACH, SNAPS, reached, variation } from '../music/live.ts'
import { MAX_PATTERNS, quickFor } from '../project/schema.ts'
import { MODULES, mustParam } from '../spec/instrument.ts'
import { formatValue, fromNorm } from '../spec/values.ts'
import { type Launch, keepSnap, launch, recall } from '../state/engine.ts'
import { edit, editMacro, editPart, endGesture, macroOf, part, partMacros, say, setMacro, setSpot, setState, spotName, spotOf, turn, useStore } from '../state/store.ts'
import { Dial, ParamDial } from './Knob.tsx'
import { Dialog, Field, Pop, Slide } from './parts.tsx'
import { GROUPS, landOn, openDialog, refocus, setUi, useNarrow, useUi } from './ui.ts'

/** What lies under the hands beside the display. */
const PAGES = { knobs: 'Knobs', macros: 'Macros', pad: 'Pad', snaps: 'Snapshots', patterns: 'Patterns' } as const
export type LivePage = keyof typeof PAGES
const OWNER: Record<string, string> = { env1: 'Filter', lfo1: 'LFO 1', lfo2: 'LFO 2', drive: 'Drive', phaser: 'Phaser', chorus: 'Chorus', delay: 'Delay', reverb: 'Reverb', arp: 'Arp', oscA: 'A', oscB: 'B', grains: 'Grain', sampler: 'Sample' }
/** "Reverb mix" rather than "Mix", because here the knob stands away from its module. */
const quickLabel = (id: string) => {
  const p = mustParam(id), who = OWNER[p.module], name = p.name.replace(/ amount$/, '')
  return !who || name.startsWith(who) ? name : `${who} ${/^[A-Z]{2}/.test(name) ? name : name.toLowerCase()}`
}
/** Four real controls of the current sound, large. Any of them can be swapped for another control. */
function Knobs() {
  const p = useStore((s) => s.project.parts[s.focus]), ids = useMemo(() => quickFor(p), [p]), editing = useUi((u) => u.swapping)
  const swap = (i: number, id: string) => editPart('', (x) => { const now = quickFor(x), next = now.map((v, k) => (k === i ? id : v === id ? now[i] : v)); return { ...x, quick: next } })
  return <div className="quick-dials">{ids.map((id, i) => { const d = mustParam(id); return <div key={i} className="quick-one">
      <ParamDial p={d} size="l" label={quickLabel(id)} />
      {editing && <select aria-label={`Quick control ${i + 1}`} value={id} onChange={(e) => swap(i, e.target.value)}>{MODULES.map((m) => <optgroup key={m.id} label={m.name}>{m.params.filter((x) => !x.options).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}</select>}
    </div> })}</div>
}

const Controls = ({ macros }: { macros?: Macro[] }) => <>{macros && <optgroup label="Macros">{macros.map((m, i) => <option key={i} value={`macro:${i}`}>{m.name}</option>)}</optgroup>}{MODULES.filter((m) => m.id !== 'master').map((m) => <optgroup key={m.id} label={m.name}>{m.params.filter((x) => !macros || !x.options).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}</>
const reach = (m: Macro) => m.to.map((d) => mustParam(d.param)).filter((p) => !p.id.endsWith('.on')).map((p) => p.name).join(', ')
function Learn({ id, name }: { id: string; name: string }) {
  const on = useStore((s) => s.learn === id), midi = useUi((u) => u.midi === 'on'), cc = useStore((s) => Object.keys(s.ccMap).find((k) => s.ccMap[Number(k)] === id)), shown = on ? 'Move it' : cc ? (cc === '128' ? 'Aftertouch' : `CC ${cc}`) : 'Assign'
  return midi && <button type="button" className="learn" aria-pressed={on} aria-label={`${shown === 'Assign' ? '' : `${shown}. `}Assign a MIDI controller to ${name}`} onClick={() => setState({ learn: on ? null : id })}>{shown}</button>
}
function Macros() {
  const p = useStore((s) => s.project.parts[s.focus]), all = partMacros(p)
  return <div className="quick-dials">{all.map((m, i) => <div key={i} className="quick-one">
    <Dial name={m.name} label={m.name} norm={m.value} text={`${Math.round(m.value * 100)}%`} size="l" help={m.to.length ? `Moves ${reach(m)}` : 'Moves nothing yet'} onNorm={(v) => setMacro(i, v)}
      onReset={() => { endGesture(); setMacro(i, 0); endGesture(); say(`${m.name} back to 0%`) }} onType={(t) => { const v = Number.parseFloat(t.replace(',', '.')); if (!Number.isFinite(v)) return false; endGesture(); setMacro(i, v / 100); endGesture(); return true }}><Learn id={`macro:${i}`} name={m.name} /></Dial>
    <small className="reach" aria-hidden="true" title={reach(m)}>{reach(m) || 'Nothing yet'}</small></div>)}</div>
}
/** One finger for two controls. Each direction is any control or macro. The two sliders do the same from the keyboard. */
function Pad() {
  const p = useStore((s) => s.project.parts[s.focus]), all = partMacros(p), xy = p.xy ?? ['filter.cutoff', 'filter.res'], down = useRef(-1), [x, y] = xy.map((id) => spotOf(p, id))
  const move = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect(), n = (v: number) => Math.max(0, Math.min(1, v))
    setSpot([[xy[0], n((e.clientX - r.left) / r.width)], [xy[1], n(1 - (e.clientY - r.top) / r.height)]], 'pad')
  }
  const off = () => { down.current = -1; endGesture() }
  const text = (k: number) => { const id = xy[k]; return macroOf(id) >= 0 ? `${Math.round(spotOf(p, id) * 100)}%` : formatValue(mustParam(id), p.params[id]) }
  return <div className="xy">
    <div className="xy-pad" onPointerDown={(e) => { if (e.button || down.current >= 0) return; e.currentTarget.setPointerCapture(e.pointerId); endGesture(); down.current = e.pointerId; move(e) }}
      onPointerMove={(e) => { if (down.current === e.pointerId) move(e) }} onPointerUp={(e) => { if (down.current === e.pointerId) off() }} onPointerCancel={off}>
      <i style={{ left: `clamp(11px, ${x * 100}%, 100% - 11px)`, top: `clamp(11px, ${(1 - y) * 100}%, 100% - 11px)` }} aria-hidden="true" />
      {[x, y].map((v, k) => <input key={k} type="range" className="sr" min={0} max={1} step={0.01} value={v} aria-label={`Pad, ${k ? 'up' : 'across'}: ${spotName(p, xy[k])}`} aria-valuetext={text(k)} onChange={(e) => setSpot([[xy[k], Number(e.target.value)]], `pad${k}`)} onBlur={endGesture} />)}
    </div>
    <div className="xy-of">{(['Across', 'Up'] as const).map((n, k) => <Field key={n} label={n}>{(id) => <><select id={id} value={xy[k]} onChange={(e) => editPart('', (q) => ({ ...q, xy: k ? [xy[0], e.target.value] : [e.target.value, xy[1]] }))}><Controls macros={all} /></select><b>{text(k)}</b></>}</Field>)}</div>
  </div>
}
const TIMES = [[0, 'at once'], [1, 'over a beat'], [4, 'over 4 beats'], [16, 'over 16 beats'], [32, 'over 32 beats']] as const
/** States of the sound to jump or glide to while playing. */
function Snaps() {
  const p = useStore((s) => s.project.parts[s.focus]), over = useUi((u) => u.glideTo), snaps = p.snaps ?? []
  return <div className="snaps">
    <div className="snap-row">{snaps.map((s, i) => <button key={i} type="button" aria-pressed={s.params === p.params || (Object.keys(s.params).every((k) => s.params[k] === p.params[k]) && s.cables.length === p.cables.length)} title={`${s.name}, from ${s.sound}`} onClick={() => recall(i, over)}>{s.name}</button>)}
      {snaps.length < SNAPS && <button type="button" onClick={() => keepSnap()}>Keep this sound as it is now</button>}</div>
    {snaps.length > 0 ? <Field label="Arrive">{(id) => <select id={id} value={over} onChange={(e) => setUi({ glideTo: Number(e.target.value) })}>{TIMES.map(([n, t]) => <option key={n} value={n}>{t}</option>)}</select>}</Field>
      : <p className="help">Keep a few states of a sound, then move between them while you play, at once or over some beats.</p>}
  </div>
}
const WHEN: [Launch, string][] = [['bar', 'With the next bar'], ['top', 'From its first step'], ['now', 'At once']]
/** Other patterns while the song plays, without leaving the instrument. */
function Patterns() {
  const p = useStore((s) => s.project.parts[s.focus]), wait = useStore((s) => s.cue[s.focus]?.pattern ?? -1), song = useStore((s) => s.project.mode === 'song'), when = useUi((u) => u.launch), all = useUi((u) => u.launchAll)
  if (song) return <div className="snaps"><p className="help">The song chooses the patterns, scene by scene.</p>
    <div className="snap-row"><button type="button" onClick={(e) => { edit('', (x) => ({ ...x, mode: 'pattern' })); refocus(e.currentTarget.closest('.quick'), '.launch button', 0) }}>Choose them by hand</button></div></div>
  return <div className="snaps">
    <div className="launch" role="group" aria-label="Patterns">{Array.from({ length: MAX_PATTERNS }, (_, i) => <button key={i} type="button" aria-pressed={i === p.active} className={`${p.patterns[i]?.notes.length ? 'has' : ''}${i === wait ? ' waits' : ''}`}
      aria-label={`Pattern ${i + 1}${p.patterns[i]?.notes.length ? '' : ', empty'}${i === wait ? ', waiting' : ''}`} onClick={() => launch(i, when, all ? [0, 1, 2, 3] : undefined)}>{i + 1}</button>)}</div>
    <div className="launch-how"><Field label="Change">{(id) => <select id={id} value={when} onChange={(e) => setUi({ launch: e.target.value as Launch })}>{WHEN.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>}</Field>
      <div className="toggle"><label htmlFor="launch-all">All parts</label><input id="launch-all" type="checkbox" role="switch" checked={all} onChange={(e) => setUi({ launchAll: e.target.checked })} /></div></div>
  </div>
}
export function Quick() {
  const page = useUi((u) => u.live), narrow = useNarrow()
  // Where the page is taller than the window, a finger moving up or down on a knob scrolls instead of turning it.
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = box.current!, main = document.getElementById('main')!, look = () => { el.classList.toggle('scrolls', getComputedStyle(main).overflowY === 'auto' && main.scrollHeight > main.clientHeight + 2) }
    const w = new ResizeObserver(look)
    for (const x of [main, ...main.children]) w.observe(x)
    return () => w.disconnect()
  }, [])
  return <section ref={box} className={`quick quick-${page}`} aria-label="Quick controls">
    {page === 'knobs' ? <Knobs /> : page === 'macros' ? <Macros /> : page === 'pad' ? <Pad /> : page === 'snaps' ? <Snaps /> : <Patterns />}
    {!narrow && <div className="quick-bar"><div className="seg" role="group" aria-label="Under your hands">{Object.entries(PAGES).map(([k, n]) => <button key={k} type="button" aria-pressed={k === page} onClick={() => setUi({ live: k as LivePage, swapping: false })}>{n}</button>)}</div><Change /></div>}
  </section>
}
/** Opens what the page is made of: other knobs, what a macro reaches, the names of snapshots. */
function Change() {
  const page = useUi((u) => u.live), on = useUi((u) => u.swapping), some = useStore((s) => !!s.project.parts[s.focus].snaps?.length), narrow = useNarrow()
  const text = page === 'knobs' ? (on ? 'Done' : 'Swap knobs') : page === 'macros' ? 'Edit macros' : 'Edit snapshots'
  if (page === 'pad' || page === 'patterns' || (page === 'snaps' && !some)) return null
  return <button type="button" className={narrow ? 'icon' : 'quick-edit'} aria-label={text} aria-pressed={page === 'knobs' ? on : undefined} onClick={() => (page === 'knobs' ? setUi({ swapping: !on }) : openDialog(page === 'macros' ? 'macros' : 'snaps'))}>{narrow ? <PencilSimple size={18} /> : text}</button>
}
/** The same choice where there is no room for a row of buttons. */
export function LiveChoice() {
  const page = useUi((u) => u.live)
  return <><select aria-label="Under your hands" value={page} onChange={(e) => setUi({ live: e.target.value as LivePage, swapping: false })}>{Object.entries(PAGES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select><Change /></>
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
  return <Dialog title="Macros">
    <p className="help">A macro is one knob for several controls. They belong to the sound in part {'ABCD'[useStore.getState().focus]} and are saved with it.</p>
    <div className="seg wrap" role="group" aria-label="Macro">{all.map((x, i) => <button key={i} type="button" aria-pressed={i === n} onClick={() => setN(i)}>{x.name || `Macro ${i + 1}`}</button>)}</div>
    <div className="grid2"><Field label="Name">{(id) => <input id={id} value={m.name} maxLength={24} onChange={(e) => editMacro(n, { name: e.target.value }, `macro-name${n}`)} onBlur={() => { if (!m.name.trim()) editMacro(n, { name: `Macro ${n + 1}` }); endGesture() }} />}</Field>
      <Slide label="Where it stands" value={m.value} min={0} max={1} step={0.01} text={`${Math.round(m.value * 100)}%`} def={0} onChange={(v) => setMacro(n, v)} /></div>
    <ul className="reaches" ref={list} tabIndex={-1} aria-label={`What ${m.name} moves`}>{m.to.map((d, i) => { const name = spotName(p, d.param); return <li key={d.param}>
      <b>{name}</b>
      <Slide label="At 0%" value={d.from} min={0} max={1} step={0.01} text={place(d.param, d.from)} onChange={(from) => change(i, { from }, `macro-from${i}`)} />
      <Slide label="At 100%" value={d.to} min={0} max={1} step={0.01} text={place(d.param, d.to)} onChange={(to) => change(i, { to }, `macro-to${i}`)} />
      <span className="row"><button type="button" className="icon" aria-label={`Turn ${name} the other way`} title="The other way round" onClick={() => change(i, { from: d.to, to: d.from })}><ArrowsLeftRight size={18} /></button>
        <button type="button" className="icon" aria-label={`Take ${name} out of ${m.name}`} title="Take it out" onClick={() => { editMacro(n, { to: m.to.filter((_, k) => k !== i) }); refocus(list.current, 'button', i * 2) }}><Trash size={18} /></button></span>
    </li> })}</ul>
    {m.to.length === 0 && <p>It moves nothing yet. Choose a control below.</p>}
    <div className="row"><Field label="Add a control">{(id) => <select id={id} value="" disabled={m.to.length >= REACH} onChange={(e) => e.target.value && (m.to.some((d) => d.param === e.target.value) ? say('It moves that already') : add(e.target.value))}><option value="">{m.to.length >= REACH ? `${REACH} is the most` : 'Choose'}</option><Controls /></select>}</Field>
      <button type="button" disabled={!p.macros} onClick={() => { editPart('', ({ macros: _, ...x }) => x); say('The suggested macros are back') }}>Back to the suggested four</button></div>
  </Dialog>
}
export function SnapDialog() {
  const p = useStore((s) => s.project.parts[s.focus]), snaps = p.snaps ?? [], list = useRef<HTMLUListElement>(null)
  return <Dialog title="Snapshots">
    <p className="help">Each one holds every knob and cable of the sound in part {'ABCD'[useStore.getState().focus]}. They are saved with the project.</p>
    <ul className="list" ref={list} tabIndex={-1} aria-label="Snapshots">{snaps.map((s, i) => <li key={i}>
      <input aria-label={`Name of snapshot ${i + 1}`} value={s.name} maxLength={40} onChange={(e) => editPart(`snap${i}`, (x) => ({ ...x, snaps: x.snaps!.map((o, k) => (k === i ? { ...o, name: e.target.value } : o)) }))} onBlur={() => { if (!s.name.trim()) editPart('', (x) => ({ ...x, snaps: x.snaps!.map((o, k) => (k === i ? { ...o, name: `Snapshot ${i + 1}` } : o)) })); endGesture() }} />
      <button type="button" aria-label={`Replace ${s.name} with the sound as it is now`} onClick={() => keepSnap(i)}>Replace</button>
      <button type="button" className="icon" aria-label={`Delete ${s.name}`} onClick={(e) => { endGesture(); editPart('', (x) => ({ ...x, snaps: x.snaps!.filter((_, k) => k !== i) })); say(`${s.name} deleted. Undo brings it back`); if (snaps.length > 1) refocus(list.current, 'button.icon', i); else landOn(e, 'dialog[open] header button') }}><Trash size={18} /></button>
    </li>)}</ul>
    {!snaps.length && <p>There are none in this part.</p>}
    <button type="button" disabled={snaps.length >= SNAPS} onClick={() => keepSnap()}>Keep this sound as it is now</button>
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
  return <Pop label="Make a variation of this sound" text="Vary">
    <Field label="What may change">{(id) => <select id={id} value={scope} onChange={(e) => { setScope(e.target.value); if (live) make(seed, much, e.target.value, 'vary') }}><option value="">Everything</option>{GROUPS.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>}</Field>
    <Slide label="How far" value={much} min={0.05} max={1} step={0.05} text={`${Math.round(much * 100)}%`} def={0.3} onChange={(v) => { setMuch(v); if (live) make(seed, v, scope, 'vary') }} />
    <p className="help">Loudness and tuning stay as they are.{live ? ` This is number ${seed}.` : ''}</p>
    <div className="row"><button type="button" onClick={() => go(live ? seed + 1 : 1)}>{live ? 'Another' : 'Vary the sound'}</button>
      <button type="button" disabled={!live || seed < 2} onClick={() => go(seed - 1)}>The one before</button>
      <button type="button" disabled={!live} onClick={() => { endGesture(); turn('', base.current.from); say('The sound as it was') }}>As it was</button></div>
  </Pop>
}
