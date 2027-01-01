import { useEffect, useRef } from 'react'
import { noteName, noteSpoken } from '../../music/theory.ts'
import { forceOf, strikes } from '../../sampling/force.ts'
import { MAX_GAIN, type Sampling, type Zone } from '../../sampling/zone.ts'
import { useStore } from '../../state/store.ts'
import { Dial } from '../Knob.tsx'
import { Field } from '../parts.tsx'
import { hear, put, slide, withZone } from './act.ts'
import type { Loaded } from './sound.ts'
import { Play, Stop } from '../signs.tsx'

/** What every group of controls works on. */
export interface At {
  slot: number
  s: Sampling
  z: Zone
  /** The sound of the chosen zone. Undefined while it loads, null when it is not on this device. */
  x: Loaded | null | undefined
  choose(id: number): void
  sel: readonly [number, number] | null
  setSel(s: [number, number] | null): void
  cursor: number
}
const NOTES = Array.from({ length: 128 }, (_, i) => i)
export function KeyPick({ label, more, value, onChange }: { label: string; /** Said with the name, where there is no room to print it. */ more?: string; value: number; onChange: (n: number) => void }) {
  return <Field label={label}>{(id) => <select id={id} aria-label={more ? `${label}, ${more}` : undefined} title={more && `The ${more.replace(/^the /, '')}`} value={value} onChange={(e) => onChange(Number(e.target.value))}>{NOTES.map((n) => <option key={n} value={n}>{noteName(n)}</option>)}</select>}</Field>
}
/** Buttons of which one is pressed. */
export function Choose<T extends string>({ label, value, of, onChange }: { label: string; value: T; of: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return <div className="ed-choose"><span aria-hidden="true">{label}</span><div className="seg" role="group" aria-label={label}>{of.map(([v, name]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => { if (v !== value) onChange(v) }}>{name}</button>)}</div></div>
}
const dB = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`, seconds = (v: number) => (v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(2)} s`)
interface KnobProps { /** Spoken, and the word under it unless `print` is shorter. */ label: string; print?: string; value: number; min: number; max: number; step: number; def: number; text: string; onChange(v: number): void; /** What one of a typed number is worth, for a value shown in per cent. */ unit?: number; size?: 'm' | 'l' }
/** A knob for a value of a recording: it turns, scrolls and takes typed numbers like every other one. */
export function Turned({ label, print, value, min, max, step, def, text, onChange, unit = 1, size = 'm' }: KnobProps) {
  const of = (v: number) => (v - min) / (max - min || 1), snap = (v: number) => { const x = Math.round(Math.max(min, Math.min(max, v)) / step) * step; return Number(x.toFixed(6)) }, give = (v: number) => { const x = snap(v); if (x !== value) onChange(x) }
  const n = Math.round((max - min) / step) + 1
  return <Dial name={label} label={print ?? label} norm={Math.max(0, Math.min(1, of(value)))} text={text} size={size} steps={n <= 24 ? n : 0} zero={min < 0 ? of(0) : 0} home={of(def)} range={`from ${Number((min / unit).toFixed(2))} to ${Number((max / unit).toFixed(2))}`}
    onNorm={(k) => give(min + k * (max - min))} onReset={() => give(def)} onType={(s) => { const x = Number.parseFloat(s.replace(',', '.')) * unit; if (!Number.isFinite(x) || x < min - 1e-9 || x > max + 1e-9) return false; give(x); return true }} />
}
/** Knobs for times: fine at the short end, where a few milliseconds count. Typed as 20 ms or 1.5 s. */
export function Time({ label, value, most, onChange }: { label: string; value: number; most: number; onChange: (v: number) => void }) {
  const give = (v: number) => onChange(Math.round(Math.max(0, Math.min(most, v)) * 10000) / 10000)
  return <Dial name={label} label={label} norm={Math.min(1, Math.cbrt(value / most))} text={seconds(value)} home={0} range={`from 0 ms to ${seconds(most)}`} onNorm={(k) => give(k ** 3 * most)} onReset={() => give(0)}
    onType={(s) => { const n = Number.parseFloat(s.replace(',', '.')), x = /\d\s*s/i.test(s) || (!/ms/i.test(s) && n < 1) ? n : n / 1000; if (!Number.isFinite(x) || x < 0 || x > most + 1e-6) return false; give(x); return true }} />
}

/** How the chosen zone sounds: knobs for what is turned, words for what is one thing or another. */
export function SoundPanel({ slot, s, z, x }: At) {
  const set = (what: string, change: Partial<Zone>) => slide(slot, withZone(s, z.id, change), `${z.id}:${what}`), once = (change: Partial<Zone>) => put(slot, withZone(s, z.id, change))
  const most = x ? Math.min(10, (z.to - z.from) / x.rate) : 10, [soft, hard] = strikes(z.force ?? [0, 1])
  return <div className="ed-cols">
    <div className="ed-knobs">
      <Turned label="Gain" value={z.gain} min={-MAX_GAIN} max={MAX_GAIN} step={0.5} def={0} text={dB(z.gain)} onChange={(gain) => set('gain', { gain })} />
      <Turned label="Fine tune" value={z.tune} min={-100} max={100} step={1} def={0} text={`${z.tune > 0 ? '+' : ''}${z.tune} cents`} onChange={(tune) => set('tune', { tune })} />
      <Time label="Fade in" value={z.fadeIn} most={most} onChange={(fadeIn) => set('in', { fadeIn })} />
      <Time label="Fade out" value={z.fadeOut} most={most} onChange={(fadeOut) => set('out', { fadeOut })} />
      <Turned label="Left and right" print="Pan" value={z.pan} min={-1} max={1} step={0.05} def={0} unit={0.01} text={Math.abs(z.pan) < 0.01 ? 'Middle' : `${Math.round(Math.abs(z.pan) * 100)}% ${z.pan < 0 ? 'left' : 'right'}`} onChange={(pan) => set('pan', { pan })} />
      <Turned label="Softest touch that plays it" print="Softest" value={soft} min={1} max={127} step={1} def={1} text={`${soft}`} onChange={(v) => set('force', { force: forceOf(Math.min(v, hard), hard) })} />
      <Turned label="Hardest touch that plays it" print="Hardest" value={hard} min={1} max={127} step={1} def={127} text={`${hard}`} onChange={(v) => set('force', { force: forceOf(soft, Math.max(v, soft)) })} />
    </div>
    <div className="ed-words">
      <Choose label="When the key goes up" value={z.whole ? 'end' : 'key'} of={[['key', 'It stops'], ['end', 'It plays on']]} onChange={(v) => once(v === 'end' ? { whole: true, loop: undefined } : { whole: false })} />
      <Choose label="Direction" value={z.reverse ? 'back' : 'on'} of={[['on', 'Forward'], ['back', 'Backward']]} onChange={(v) => once({ reverse: v === 'back' })} />
      <KeyPick label="Root note" more="the key on which it sounds as recorded" value={z.root} onChange={(root) => once({ root })} />
    </div>
  </div>
}
/** What goes round while a key is held. */
export function LoopPanel({ slot, s, z, x, sel, setSel }: At) {
  const { loop } = z, n = z.to - z.from, put1 = (l: Zone['loop']) => put(slot, withZone(s, z.id, { loop: l, ...(l ? { whole: false } : {}) }))
  const from = sel && sel[1] > z.from && sel[0] < z.to ? { from: Math.max(z.from, sel[0]), to: Math.min(z.to, sel[1]) } : null
  const most = x && loop ? Math.max(0.001, Math.min(1, (loop.to - loop.from) / x.rate / 2)) : 1
  return <div className="ed-cols">
    {loop && <div className="ed-knobs"><Time label="Crossfade" value={loop.fade} most={most} onChange={(fade) => slide(slot, withZone(s, z.id, { loop: { ...loop, fade } }), `${z.id}:cross`)} /></div>}
    <div className="ed-words">
      <Choose label="While a key is held" value={loop?.way ?? 'off'} of={[['off', 'No loop'], ['round', 'Round'], ['back and forth', 'Back and forth']]} onChange={(way) => put1(way === 'off' ? undefined : { ...(loop ?? { ...(from ?? { from: Math.round(z.from + n * 0.4), to: Math.round(z.from + n * 0.9) }), fade: 0.02 }), way })} />
      <p className="help">{loop ? 'Move the two Loop handles in the picture. A crossfade hides the place where the end meets the beginning.' : 'Choose Round, or select a stretch in the picture first and loop that.'}</p>
    </div>
    {from && <div className="ed-act"><button type="button" className="primary" onClick={() => { put1({ fade: 0.02, way: 'round', ...loop, ...from }); setSel(null) }}>Loop the selection</button></div>}
  </div>
}

/** All 128 keys in small, with what plays on them. A press chooses the zone on that key or the nearest one, and makes no sound. */
export function KeyMap({ s, z, choose }: Pick<At, 's' | 'z' | 'choose'>) {
  const box = useRef<HTMLDivElement>(null), near = (n: number) => [...s.zones].sort((a, b) => Math.max(a.lo - n, n - a.hi, 0) - Math.max(b.lo - n, n - b.hi, 0))[0]
  const go = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(), to = near(Math.floor(((e.clientX - r.left) / r.width) * 128)); if (to.id !== z.id) choose(to.id) }
  const order = [...s.zones].sort((a, b) => a.lo - b.lo || a.from - b.from), i = order.findIndex((q) => q.id === z.id)
  return <div className="ed-keymap" ref={box} role="slider" tabIndex={0} aria-label="Zones on the keys" aria-valuemin={1} aria-valuemax={order.length} aria-valuenow={i + 1} aria-valuetext={`${z.name}, ${range(z, noteSpoken)}`}
    onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); go(e) }} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) go(e) }}
    onKeyDown={(e) => {
      const to = { ArrowLeft: i - 1, ArrowDown: i - 1, ArrowRight: i + 1, ArrowUp: i + 1, Home: 0, End: order.length - 1 }[e.key]
      if (to === undefined) return
      e.preventDefault()
      if (order[to]) choose(order[to].id)
    }}>
    <div aria-hidden="true">{NOTES.map((n) => <i key={n} className={[1, 3, 6, 8, 10].includes(n % 12) ? 'b' : ''} />)}</div>
    {s.zones.filter((q) => q.id !== z.id).map((q) => <span key={q.id} style={{ left: `${(q.lo / 128) * 100}%`, width: `${((q.hi - q.lo + 1) / 128) * 100}%` }} />)}
    <span className="on" style={{ left: `${(z.lo / 128) * 100}%`, width: `${((z.hi - z.lo + 1) / 128) * 100}%` }} />
  </div>
}
export const range = (z: Zone, name = noteName) => (z.lo === 0 && z.hi === 127 ? 'all keys' : z.lo === z.hi ? name(z.lo) : `${name(z.lo)} to ${name(z.hi)}`)
/** Every zone in a line of its own, to choose and to hear. */
export function ZoneList({ slot, s, z, x, choose, onAdd }: At & { onAdd(): void }) {
  const list = useRef<HTMLUListElement>(null), playing = useStore((q) => q.previewing), i = s.zones.findIndex((q) => q.id === z.id)
  // The chosen one comes into view in its list, without moving the page.
  useEffect(() => { const ul = list.current, li = ul?.children[i] as HTMLElement | undefined; if (!ul || !li) return; const y = li.offsetTop - ul.offsetTop; if (y < ul.scrollTop) ul.scrollTop = y; else if (y + li.offsetHeight > ul.scrollTop + ul.clientHeight) ul.scrollTop = y + li.offsetHeight - ul.clientHeight }, [i])
  const once = (change: Partial<Zone>) => put(slot, withZone(s, z.id, change)), rename = (to: string) => { const name = to.trim(); if (name && name !== z.name) once({ name }) }, shared = s.zones.some((a, k) => s.zones.some((b, m) => m > k && a.lo <= b.hi && b.lo <= a.hi))
  return <div className="ed-cols">
    <ul className="lines ed-list" ref={list} aria-label="Zones">{s.zones.map((q) => <li key={q.id} className={q.id === z.id ? 'on' : undefined}>
      {x && q.key === x.key && <button type="button" className={playing === `edit:zone:${q.id}` ? 'icon hear on' : 'icon hear'} aria-label={`${playing === `edit:zone:${q.id}` ? 'Stop' : 'Hear'} ${q.name}`} title="Hear it as recorded" onClick={() => { choose(q.id); void hear(`edit:zone:${q.id}`, x, q.from, q.to, false) }}>{playing === `edit:zone:${q.id}` ? <Stop size={16} weight="fill" /> : <Play size={16} weight="fill" />}</button>}
      <button type="button" className="line ed-zone" aria-pressed={q.id === z.id} onClick={() => choose(q.id)}><b>{q.name}</b><small>{range(q)}</small></button>
    </li>)}</ul>
    <div className="ed-words">
      <Field label="Name">{(id) => <input id={id} key={`${z.id}:${z.name}`} defaultValue={z.name} maxLength={80} onBlur={(e) => rename(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') rename(e.currentTarget.value) }} />}</Field>
      <div className="ed-pair"><KeyPick label="Lowest key" value={z.lo} onChange={(lo) => once({ lo, hi: Math.max(lo, z.hi) })} /><KeyPick label="Highest key" value={z.hi} onChange={(hi) => once({ hi, lo: Math.min(hi, z.lo) })} /></div>
      {shared && <Choose label="Several on one key" value={s.pick} of={[['turn', 'In turn'], ['chance', 'By chance']]} onChange={(pick) => put(slot, { ...s, pick })} />}
    </div>
    <div className="ed-act">{s.zones.length > 1 && <button type="button" className="word-key" aria-label={`Remove ${z.name}`} title={`Takes ${z.name} out of the instrument`} onClick={() => { const left = s.zones.filter((q) => q.id !== z.id); put(slot, { ...s, zones: left }); choose(left[Math.min(i, left.length - 1)].id) }}>Remove it</button>}<button type="button" className="primary" onClick={onAdd}>Add a recording</button></div>
  </div>
}
