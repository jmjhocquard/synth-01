import { CaretDown } from '@phosphor-icons/react/dist/csr/CaretDown'
import { CaretLeft } from '@phosphor-icons/react/dist/csr/CaretLeft'
import { CaretRight } from '@phosphor-icons/react/dist/csr/CaretRight'
import { Cube } from '@phosphor-icons/react/dist/csr/Cube'
import { FloppyDisk } from '@phosphor-icons/react/dist/csr/FloppyDisk'
import { Star } from '@phosphor-icons/react/dist/csr/Star'
import { Trash } from '@phosphor-icons/react/dist/csr/Trash'
import { useEffect, useMemo, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { shiftOctave } from '../input/keyboard.ts'
import { CHORDS, type ChordId, SCALES, noteName } from '../music/theory.ts'
import { quickFor } from '../project/schema.ts'
import { MODULES, moduleById, mustParam } from '../spec/instrument.ts'
import { formatValue } from '../spec/values.ts'
import { db } from '../state/db.ts'
import { bend, importSample, onWheels, openFile, setHold, wheel, wheels } from '../state/engine.ts'
import { edit, editPart, loadPatch, notify, part, say, setFocus, setState, state, useStore } from '../state/store.ts'
import { classic } from './graphs.ts'
import { Keys, Pads } from './Keys.tsx'
import { ParamDial } from './Knob.tsx'
import { type Entry, SHELVES, type Shelf, browse, choose, everything, favour, hush, refreshOwn, refuse, step, useOrigin, useOwn } from './library.ts'
import { Dialog, Field, Import, Slide } from './parts.tsx'
import { drawSpectrum, drawWave } from './scope.ts'
import { landOn, openDialog, refocus, setUi, useNarrow, useUi } from './ui.ts'

/** What is heard, as a wave and as a spectrum. While nothing sounds it shows the shape oscillator A is set to. */
function Scope() {
  const cv = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = cv.current!, g = c.getContext('2d')!
    let last = 0
    const draw = (now = performance.now()) => {
      if (now - last < 30) return
      last = now
      const css = getComputedStyle(c), trace = css.getPropertyValue('--trace').trim(), dim = css.getPropertyValue('--trace-2').trim(), w = c.width, h = c.height, r = Math.min(2, devicePixelRatio || 1)
      g.clearRect(0, 0, w, h)
      if (host.state === 'running' && host.peak() > 1e-4) {
        g.globalAlpha = 0.5
        drawSpectrum(g, 0, 0, w, h, host.scope, dim, 40)
        g.globalAlpha = 1
        drawWave(g, 0, 0, w, h, host.scope, trace, 2 * r)
      } else {
        const v = part().params
        const path = new Path2D(classic(v['oscA.wave'], v['oscA.width']))
        const m = new Path2D()
        m.addPath(path, new DOMMatrix([w / 100, 0, 0, h / 40, 0, 0]))
        g.lineWidth = 1.5 * r
        g.strokeStyle = dim
        g.stroke(m)
      }
    }
    const size = () => { const r = Math.min(2, devicePixelRatio || 1); c.width = Math.max(1, c.clientWidth * r); c.height = Math.max(1, c.clientHeight * r); last = 0; draw() }
    const w = new ResizeObserver(size)
    w.observe(c)
    const offs = [host.onTele(() => draw()), host.watch(() => { last = 0; draw() }), useStore.subscribe((s) => s.project.parts[s.focus].params, () => draw())]
    return () => { w.disconnect(); for (const f of offs) f() }
  }, [])
  // The canvas lies on top of a box of its own: its pixels must never decide how large the display is.
  return <div className="scope"><canvas ref={cv} role="img" aria-label="Waveform and spectrum of what is heard" /></div>
}
/** Name and value of the control that moved last, for a moment, wherever it was moved from. */
function useMoved() {
  const [id, setId] = useState<string | null>(null)
  useEffect(() => {
    let t = 0
    const off = useStore.subscribe((s) => [s.project.parts[s.focus].params, s.focus] as const, ([now, at], [was, before]) => {
      if (at !== before) return
      const ids = Object.keys(now).filter((k) => now[k] !== was[k])
      if (ids.length !== 1) return setId(null)
      setId(ids[0])
      clearTimeout(t)
      t = window.setTimeout(() => setId(null), 1600)
    }, { equalityFn: (a, b) => a[0] === b[0] && a[1] === b[1] })
    return () => { off(); clearTimeout(t) }
  }, [])
  return id
}
/** The black display: which sound, what is heard, and the control being moved. */
export function Screen() {
  const name = useStore((s) => s.project.parts[s.focus].name), focus = useStore((s) => s.focus), moved = useMoved(), narrow = useNarrow(), { entry, changed } = useOrigin()
  const value = useStore((s) => (moved ? s.project.parts[s.focus].params[moved] : 0)), rows = useOwn((s) => s.rows), fav = useUi((u) => !!entry && u.favourites.includes(entry.id))
  const list = useMemo(() => [...rows, ...everything().filter((e) => !e.own)], [rows]), p = moved ? mustParam(moved) : null
  return <section className="screen" aria-label={`Part ${'ABCD'[focus]}, sound`}>
    <div className="screen-top">
      <button type="button" className="icon" aria-label="Previous sound" onClick={() => step(-1, list)}><CaretLeft size={20} /></button>
      <button type="button" className="screen-name" onClick={() => (narrow ? openDialog('presets') : document.getElementById('find')?.focus())}><span className="sr">Choose a sound. Now: </span><b>{name}</b>{narrow && <CaretDown size={16} aria-hidden="true" />}<small>{changed ? 'Changed' : entry?.category ?? 'Your own'}</small></button>
      <button type="button" className="icon" aria-label="Next sound" onClick={() => step(1, list)}><CaretRight size={20} /></button>
    </div>
    <Scope />
    {narrow && <span className="mark" aria-hidden="true">SYNTH-01 MK II</span>}
    {p && <p className="screen-value" aria-hidden="true"><span>{moduleById.get(p.module)!.name}, {p.name}</span><b>{formatValue(p, value, /^(delay\.time|lfo[12]\.rate)$/.test(p.id) && state().project.parts[focus].params[`${p.module}.sync`] > 0.5)}</b></p>}
    <div className="screen-foot">
      {entry && <button type="button" aria-pressed={fav} aria-label={`${entry.name}, favourite`} onClick={() => favour(entry.id)}><Star size={18} weight={fav ? 'fill' : 'regular'} />{!narrow && ' Favourite'}</button>}
      {changed && entry && <button type="button" onClick={(e) => { loadPatch(entry); say(`${entry.name} as it was`); landOn(e, '.screen-name') }}>Undo changes</button>}
      <button type="button" onClick={() => openDialog('save')}><FloppyDisk size={18} /> {narrow ? 'Save' : 'Save sound'}</button>
      {narrow && <button type="button" onClick={() => setUi({ look: true })}><Cube size={18} /> 3D</button>}
      {narrow && <Swap />}
    </div>
  </section>
}
function Swap() {
  const on = useUi((u) => u.swapping)
  return <button type="button" className="quick-edit" aria-pressed={on} onClick={() => setUi({ swapping: !on })}>{on ? 'Done' : 'Swap knobs'}</button>
}
const OWNER: Record<string, string> = { env1: 'Filter', lfo1: 'LFO 1', lfo2: 'LFO 2', drive: 'Drive', phaser: 'Phaser', chorus: 'Chorus', delay: 'Delay', reverb: 'Reverb', arp: 'Arp', oscA: 'A', oscB: 'B', grains: 'Grain', sampler: 'Sample' }
/** "Reverb mix" rather than "Mix", because here the knob stands away from its module. */
const quickLabel = (id: string) => {
  const p = mustParam(id), who = OWNER[p.module], name = p.name.replace(/ amount$/, '')
  return !who || name.startsWith(who) ? name : `${who} ${/^[A-Z]{2}/.test(name) ? name : name.toLowerCase()}`
}
/** Four real controls of the current sound, large. Any of them can be swapped for another control. */
export function Quick() {
  const p = useStore((s) => s.project.parts[s.focus]), ids = useMemo(() => quickFor(p), [p]), editing = useUi((u) => u.swapping), narrow = useNarrow()
  const swap = (i: number, id: string) => editPart('', (x) => { const now = quickFor(x), next = now.map((v, k) => (k === i ? id : v === id ? now[i] : v)); return { ...x, quick: next } })
  // Where the page is taller than the window, a finger moving up or down on a knob scrolls instead of turning it.
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = box.current!, main = document.getElementById('main')!, look = () => { el.classList.toggle('scrolls', getComputedStyle(main).overflowY === 'auto' && main.scrollHeight > main.clientHeight + 2) }
    const w = new ResizeObserver(look)
    for (const x of [main, ...main.children]) w.observe(x)
    return () => w.disconnect()
  }, [])
  return <section ref={box} className="quick" aria-label="Quick controls">
    <div className="quick-dials">{ids.map((id, i) => { const d = mustParam(id); return <div key={i} className="quick-one">
      <ParamDial p={d} size="l" label={quickLabel(id)} />
      {editing && <select aria-label={`Quick control ${i + 1}`} value={id} onChange={(e) => swap(i, e.target.value)}>{MODULES.map((m) => <optgroup key={m.id} label={m.name}>{m.params.filter((x) => !x.options).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}</select>}
    </div> })}</div>
    {!narrow && <Swap />}
  </section>
}

/** Every sound, found by word or shelf. Pressing one loads it and plays it. */
export function Browser() {
  const [q, setQ] = useState(''), [shelf, setShelf] = useState<Shelf>('All'), rows = useOwn((s) => s.rows), favourites = useUi((u) => u.favourites), recent = useUi((u) => u.recent), hear = useUi((u) => u.audition)
  const current = useStore((s) => s.project.parts[s.focus].name), focus = useStore((s) => s.focus), list = useRef<HTMLUListElement>(null)
  useEffect(() => { void refreshOwn(); return hush }, [])
  const found = useMemo(() => browse([...rows, ...everything().filter((e) => !e.own)], shelf, q, favourites, recent), [rows, shelf, q, favourites, recent])
  const remove = async (m: Entry, i: number) => {
    if (!confirm(`Delete the sound "${m.name}" from this device? This cannot be undone.`)) return
    try { await db.patches.delete(m.own!.id) } catch { return refuse() }
    await refreshOwn()
    say(`${m.name} deleted`)
    refocus(list.current, '.sound', i)
  }
  const none: Partial<Record<Shelf, string>> = { Favourites: 'No favourites yet. Press the star beside a sound to keep it here.', Recent: 'Sounds you try appear here.', Yours: 'No saved sounds yet. Shape one, then press Save sound.' }
  return <div className="browser">
    <div className="browser-top">
      <h2>Sounds <span>for part {'ABCD'[focus]}</span></h2>
      <input id="find" type="search" aria-label="Search sounds" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="shelves" role="group" aria-label="Category">{SHELVES.map((c) => <button key={c} type="button" className="small" aria-pressed={c === shelf} onClick={() => setShelf(c)}>{c}</button>)}</div>
    </div>
    <p className="sr" role="status">{(q || shelf !== 'All') && `${found.length} found`}</p>
    <ul className="sounds" ref={list} tabIndex={-1} aria-label="Sounds">{found.map((e, i) => <li key={e.id} className={e.name === current ? 'on' : ''}>
      <button type="button" className="sound" aria-pressed={e.name === current} onClick={() => choose(e)}><b>{e.name}</b><small>{e.category}</small><span>{e.about}</span>{e.tags.length > 0 && <span className="tags">{e.tags.join(' · ')}</span>}</button>
      <button type="button" className="icon" aria-pressed={favourites.includes(e.id)} aria-label={`${e.name}, favourite`} onClick={() => favour(e.id)}><Star size={18} weight={favourites.includes(e.id) ? 'fill' : 'regular'} /></button>
      {e.own && <button type="button" className="icon" aria-label={`Delete ${e.name}`} onClick={() => void remove(e, i)}><Trash size={18} /></button>}
    </li>)}</ul>
    {!found.length && <p className="help">{q ? `No sounds match “${q.trim()}”. Try fewer letters, or choose All.` : none[shelf]}</p>}
    <div className="browser-foot">
      <div className="toggle"><label htmlFor="hear">Play a sound when I choose it</label><input id="hear" type="checkbox" role="switch" checked={hear} onChange={(e) => setUi({ audition: e.target.checked })} /></div>
      <div className="row"><Import label="Open a sound file" accept=".json,application/json" onFile={(f) => void openFile(f)} /><Import label="Load an audio file" accept="audio/*" onFile={(f) => void importSample(f)} /></div>
    </div>
  </div>
}
export const Presets = () => <Dialog title="Choose a sound" wide><Browser /></Dialog>
export function SaveSound() {
  const [name, setName] = useState(part().name)
  const save = async () => {
    const p = part(), title = (name.trim() || p.name).slice(0, 40)
    try {
      await db.patches.put({ id: crypto.randomUUID(), name: title, updated: Date.now(), data: { name: title, params: p.params, cables: p.cables, quick: quickFor(p) } })
      editPart('', (x) => ({ ...x, name: title }))
      await refreshOwn()
      openDialog(null)
      notify('info', `${title} saved on this device.`)
    } catch { refuse() }
  }
  return <Dialog title="Save this sound">
    <form onSubmit={(e) => { e.preventDefault(); void save() }}>
      <Field label="Name">{(id) => <input id={id} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />}</Field>
      <p className="help">It is kept in this browser, under Yours. To move it to another device, use Export, Sound file.</p>
      <button type="submit" className="primary">Save sound</button>
    </form>
  </Dialog>
}

/** The same two wheels as on the instrument, for keyboards, screen readers and the flat drawing. */
function Wheels() {
  const [w, set] = useState({ bend: 0, mod: 0 }), focus = useStore((s) => s.focus)
  useEffect(() => { const read = () => set({ bend: wheels.bend, mod: wheels.mod[focus] }); read(); return onWheels(read) }, [focus])
  const home = () => { if (wheels.bend) bend(0) }
  // biome-ignore lint/a11y/noStaticElementInteractions: only listens for the end of a drag on the sliders inside
  return <div className="wheels" onPointerUp={home} onPointerCancel={home} onKeyUp={home} onBlur={home}>
    <Slide label="Bend" value={w.bend} min={-1} max={1} step={0.05} text={w.bend ? `${w.bend > 0 ? '+' : '−'}${Math.round(Math.abs(w.bend) * 100)}%` : 'Centre'} onChange={bend} />
    <Slide label="Mod wheel" value={w.mod} min={0} max={1} step={0.01} text={`${Math.round(w.mod * 100)}%`} def={0} onChange={wheel} />
  </div>
}
export function KeyAndScale() {
  const key = useStore((s) => s.project.key), scale = useStore((s) => s.project.scale)
  return <>
    <Field label="Key">{(id) => <select id={id} value={key} onChange={(e) => edit('', (p) => ({ ...p, key: Number(e.target.value) }))}>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>{noteName(i + 60).replace(/\d/, '')}</option>)}</select>}</Field>
    <Field label="Scale">{(id) => <select id={id} value={scale} onChange={(e) => edit('', (p) => ({ ...p, scale: e.target.value }))}>{Object.entries(SCALES).map(([k, s]) => <option key={k} value={k}>{s.name}</option>)}</select>}</Field>
  </>
}
/** Everything the hands need: wheels, what a key plays, and the keys or pads themselves. */
export function Deck({ keys }: { keys: boolean }) {
  const octave = useStore((s) => s.octave), chord = useStore((s) => s.chord), lock = useStore((s) => s.lock), surface = useUi((u) => u.surface), hold = useStore((s) => s.hold), flat = useUi((u) => u.flat || u.stage === 'failed'), narrow = useNarrow(), [more, setMore] = useState(false)
  const from = 48 + octave * 12, help = <>
    <Field label="Chord">{(id) => <select id={id} value={chord} onChange={(e) => setState({ chord: e.target.value as ChordId })}>{Object.entries(CHORDS).map(([k, c]) => <option key={k} value={k}>{c.name}</option>)}</select>}</Field>
    <KeyAndScale />
    <button type="button" aria-pressed={lock} title="Moves every note to the nearest one in the key" onClick={() => setState({ lock: !lock })}>Stay in key</button>
  </>
  return <section className="deck" aria-label="Playing">
    <div className="deck-bar">
      <div className="oct" role="group" aria-label="Octave" title={keys || flat ? 'Moves the letter keys and the keys on the screen' : 'Moves the letter keys'}><button type="button" className="icon" aria-label="Octave down" disabled={octave <= -3} onClick={() => shiftOctave(-1)}>−</button><span>{!narrow && 'Octave '}{octave > 0 ? `+${octave}` : octave}</span><button type="button" className="icon" aria-label="Octave up" disabled={octave >= 3} onClick={() => shiftOctave(1)}>+</button></div>
      {narrow ? <button type="button" aria-expanded={more} aria-pressed={chord !== 'off' || lock} onClick={() => setMore(!more)}>More</button> : help}
      <button type="button" aria-pressed={hold} title="Notes stay down until the next press" onClick={() => setHold(!hold)}>Hold</button>
      {keys && narrow && <button type="button" aria-pressed={surface === 'pads'} onClick={() => setUi({ surface: surface === 'pads' ? 'keys' : 'pads' })}>Pads</button>}
      {keys && !narrow && <div className="seg" role="group" aria-label="Play with"><button type="button" aria-pressed={surface === 'keys'} onClick={() => setUi({ surface: 'keys' })}>Keys</button><button type="button" aria-pressed={surface === 'pads'} onClick={() => setUi({ surface: 'pads' })}>Pads</button></div>}
      {!narrow && <Wheels />}
    </div>
    {narrow && more && <div className="deck-help">{help}<Wheels /></div>}
    {keys && (surface === 'pads' ? <Pads from={from} /> : <Keys from={from} count={narrow ? 15 : 37} />)}
  </section>
}
/** Which of the four sounds is being played and edited, with a light for each one that sounds. */
export function Parts() {
  const parts = useStore((s) => s.project.parts), focus = useStore((s) => s.focus), box = useRef<HTMLDivElement>(null)
  useEffect(() => host.onTele(() => { box.current?.querySelectorAll<HTMLElement>('.part').forEach((b, i) => { b.style.setProperty('--v', String(Math.min(1, Math.sqrt(host.tele[TELE.parts + i]) * 1.4))) }) }), [])
  return <div className="parts" ref={box} role="group" aria-label="Part">{parts.map((p, i) => <button key={i} type="button" className={`part${p.mute ? ' muted' : ''}`} aria-pressed={i === focus} onClick={() => setFocus(i)}><b><span className="sr">Part </span>{'ABCD'[i]}<span className="sr">, </span></b><span className="part-name">{p.name}</span>{p.mute && <span className="sr">, muted</span>}<i /></button>)}</div>
}
