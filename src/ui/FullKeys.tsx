/** The keyboard with the screen to itself: every note within reach, keys as wide as one likes, and the letters that play them. */
import { useEffect, useRef } from 'react'
import { OCTAVES, setOctave, shiftOctave, typedBase } from '../input/keyboard.ts'
import { LAYOUTS, type LayoutId, legends, useLearned } from '../input/layout.ts'
import { noteName, noteSpoken } from '../music/theory.ts'
import { setHold } from '../state/engine.ts'
import { setState, useStore } from '../state/store.ts'
import { type KeySize, Keys, useRange } from './Keys.tsx'
import { Field, Slide } from './parts.tsx'
import { Wheels } from './Perform.tsx'
import { setUi, useCoarse, useUi } from './ui.ts'
import { Minus, Plus, X } from './signs.tsx'

const BLACK = new Set([1, 3, 6, 8, 10])
/** All 128 notes in small, with the part that is on the screen. It moves the keys and never plays them. */
function Map128() {
  const octave = useStore((s) => s.octave), { from, count } = useRange((r) => r), box = useRef<HTMLDivElement>(null)
  const go = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect(), note = ((e.clientX - r.left) / r.width) * 128 - count / 2
    setOctave(octave + Math.round((Math.max(0, Math.min(120, note)) - from) / 12))
  }
  return <div className="map128" ref={box} role="slider" tabIndex={0} aria-label="Keys on the screen" aria-valuemin={OCTAVES.min} aria-valuemax={OCTAVES.max} aria-valuenow={octave} aria-valuetext={`${noteSpoken(from)} to ${noteSpoken(Math.min(127, from + count - 1))}`}
    onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); go(e) }} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) go(e) }}
    onKeyDown={(e) => {
      const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key], to = by ? octave + by : e.key === 'Home' ? OCTAVES.min : e.key === 'End' ? OCTAVES.max : null
      if (to === null) return
      e.preventDefault()
      setOctave(to)
    }}>
    {Array.from({ length: 128 }, (_, n) => <i key={n} className={BLACK.has(n % 12) ? 'b' : ''} />)}
    <span style={{ left: `${(from / 128) * 100}%`, width: `${(Math.min(count, 128 - from) / 128) * 100}%` }} />
  </div>
}
export function FullKeys() {
  const box = useRef<HTMLDialogElement>(null), octave = useStore((s) => s.octave), hold = useStore((s) => s.hold), vel = useStore((s) => s.touchVelocity), { keySize, typing, layout } = useUi(), learned = useLearned((s) => s.names), touch = useCoarse(), { from, count } = useRange((r) => r)
  const name = legends(layout, learned, navigator.language), base = typedBase(octave)
  useEffect(() => { const el = box.current!; el.showModal(); return () => el.close() }, [])
  return <dialog ref={box} className="over all-keys" aria-label="All keys" onClose={() => setUi({ allKeys: false })}>
    <header><h2>Keyboard</h2>
      <div className="seg" role="group" aria-label="Size of the keys">{(['large', 'normal', 'small'] as KeySize[]).map((k) => <button key={k} type="button" aria-pressed={keySize === k} onClick={() => setUi({ keySize: k })}>{{ large: 'Wide', normal: 'Normal', small: 'More keys' }[k]}</button>)}</div>
      <button type="button" className="icon" aria-label="Back to the instrument" title="Back to the instrument (Esc)" onClick={() => box.current!.close()}><X size={24} /></button></header>
    <div className="all-set">
      <button type="button" aria-pressed={hold} onClick={() => setHold(!hold)}>Hold</button>
      <Slide label="Velocity" value={vel} min={0.1} max={1} step={0.05} text={`${Math.round(vel * 127)}`} onChange={(touchVelocity) => setState({ touchVelocity })} />
      <Wheels />
    </div>
    <div className="map-bed glass">
      <div className="oct" role="group" aria-label="Octave"><button type="button" className="icon" aria-label="Octave down" disabled={octave <= OCTAVES.min} onClick={() => shiftOctave(-1)}><Minus size={20} /></button><span className="all-range" role="status">{noteName(from)}–{noteName(Math.min(127, from + count - 1))}</span><button type="button" className="icon" aria-label="Octave up" disabled={octave >= OCTAVES.max} onClick={() => shiftOctave(1)}><Plus size={20} /></button></div>
      <Map128 />
      <button type="button" className="word-key" disabled={!octave} onClick={() => setOctave(0)}>Middle</button></div>
    <div className="rows"><Keys full row={1} /><Keys full /></div>
    <div className="letters"><label className="letters-on"><input type="checkbox" role="switch" checked={typing} onChange={(e) => setUi({ typing: e.target.checked })} />Play with the computer keyboard</label>
      {typing && <Field label="Letters">{(id) => <select id={id} value={layout} onChange={(e) => setUi({ layout: e.target.value as LayoutId })}>{Object.entries(LAYOUTS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>}</Field>}
      {typing && !touch && <p className="help"><kbd>{name.KeyA}</kbd> to <kbd>{name.Semicolon}</kbd> play {noteName(base)} to {noteName(Math.min(127, base + 16))}. <kbd>{name.KeyZ}</kbd> and <kbd>{name.KeyX}</kbd> change the octave, <kbd>{name.KeyC}</kbd> and <kbd>{name.KeyV}</kbd> the velocity.</p>}</div>
  </dialog>
}
