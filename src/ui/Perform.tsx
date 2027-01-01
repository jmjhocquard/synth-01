import { useEffect, useMemo, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { SCALES, noteName } from '../music/theory.ts'
import { moduleById, mustParam } from '../spec/instrument.ts'
import { formatValue } from '../spec/values.ts'
import { bend, wheel } from '../state/engine.ts'
import { edit, endGesture, loadPatch, part, say, setParam, useStore } from '../state/store.ts'
import { classic } from './graphs.ts'
import { compare, everything, favour, step, useOrigin, useOwn } from './library.ts'
import { Field, Pop, Slide } from './parts.tsx'
import { SPAN, drawSpectrum, drawWave } from './scope.ts'
import { SoundInfo } from './SoundInfo.tsx'
import { bendText, home, useWheels } from './Wheels.tsx'
import { landOn, openDialog, useNarrow, useUi } from './ui.ts'
import { CaretLeft, CaretRight, FloppyDisk, Info, Star } from './signs.tsx'

/** Where the pitches stand on the spectrum, 30 Hz to 18 kHz. */
const PITCH = ([[100, '100'], [1000, '1 kHz'], [10000, '10 kHz']] as const).map(([hz, t]) => [Math.log(hz / 30) / Math.log(600), t] as const)
/**
 * What is heard, as a wave and as a spectrum, each on its own part of the glass so that both stay clear. While nothing sounds it shows the shape
 * oscillator A is set to, and says so. What does not move (print, lines, lamps that are dark) is drawn once and laid under.
 */
export function Scope() {
  const cv = useRef<HTMLCanvasElement>(null), hint = 'Waveform and spectrum of what is heard'
  useEffect(() => {
    const c = cv.current!, g = c.getContext('2d')!, under = document.createElement('canvas'), u = under.getContext('2d')!
    let last = 0, was: string | null = null, trace = '', quiet = '', r = 1, wave = { x: 0, y: 0, w: 0, h: 0 }, bars = { x: 0, y: 0, w: 0, h: 0 }, pitch = 1e5
    const BARS = 40
    /** The ground for one state of the display. */
    const ground = (name: string, range: string) => {
      const w = c.width, h = c.height, pad = 8 * r, line = (x: number, y: number, ww: number, hh: number, c: string) => { u.fillStyle = c; u.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(ww)), Math.max(1, Math.round(hh))) }
      under.width = w; under.height = h
      // A small glass carries the picture alone: words and figures would stand on each other.
      const words = w >= 230 * r, head = words && h >= 90 * r ? 20 * r : 0, foot = words && h >= 64 * r ? 15 * r : 0, high = h - head - foot, tall = high > 84 * r && w < high * 4.5
      wave = tall ? { x: 0, y: head, w, h: high * 0.62 } : { x: 0, y: head, w: w * 0.6, h: high }
      bars = tall ? { x: pad, y: head + high * 0.68, w: w - 2 * pad, h: high * 0.32 } : { x: w * 0.6 + pad, y: head + 3 * r, w: w * 0.4 - 2 * pad, h: high - 3 * r }
      // Lines of the wave: its middle, and quarters of the time.
      for (let i = 1; i < 4; i++) line((wave.w * i) / 4, wave.y, r, wave.h, '#1f2324')
      line(0, wave.y + wave.h / 2, wave.w, r, '#474c4e')
      if (!tall) line(wave.w, head, r, high, '#2a2e2f')
      for (let i = 0; i < BARS; i++) line(bars.x + (i * bars.w) / BARS, bars.y, bars.w / BARS - Math.max(1, bars.w / BARS / 4), bars.h, '#1d2021')
      const print = `${11.5 * r}px Engraved, sans-serif`, figures = `480 ${11.5 * r}px 'Synth01 Text', sans-serif`
      // The dark gaps that part a bar into lamps.
      pitch = Math.max(3, Math.round(4 * r))
      for (let y = bars.y + bars.h - pitch; y > bars.y; y -= pitch) line(bars.x, y, bars.w, r, '#0b0c0d')
      u.textBaseline = 'middle'
      if (head || foot) { u.font = print; u.fillStyle = '#eceeea'; u.fillText(name.toUpperCase(), pad, head ? head / 2 + r : h - foot / 2 - r) }
      u.font = figures
      if (head) { u.fillStyle = quiet; u.textAlign = 'right'; u.fillText(range, w - pad, head / 2 + r) }
      if (foot) { u.fillStyle = quiet; u.textAlign = 'center'; if (bars.w > 130 * r) for (const [k, t] of PITCH) { const x = bars.x + k * bars.w; line(x, bars.y + bars.h, r, 3 * r, quiet); u.fillText(t, x, h - foot / 2 + 2 * r) } }
      if (foot && !head) { u.fillStyle = quiet; u.textAlign = 'right'; u.fillText(range, wave.w - pad, h - foot / 2 - r) }
      u.textAlign = 'left'
    }
    const draw = (now = performance.now()) => {
      if (now - last < 30) return
      last = now
      const live = host.state === 'running' && host.peak() > 1e-4, v = part().params, shape = !live && v['mixer.a'] > 0, state = live ? 'Heard' : shape ? 'Oscillator A' : 'Silent'
      if (state !== was) { was = state; ground(state, live ? `${Math.round((SPAN / host.rate) * 1000)} ms` : shape ? '2 turns' : '') }
      // The ground replaces the picture before it: no clearing, and nothing to blend.
      g.globalCompositeOperation = 'copy'; g.drawImage(under, 0, 0); g.globalCompositeOperation = 'source-over'
      if (live) { drawSpectrum(g, bars.x, bars.y, bars.w, bars.h, host.scope, quiet, BARS) }
      // The lines go over the bars, so that they stand as rows of lamps.
      if (live) { g.fillStyle = '#0b0c0d'; for (let y = bars.y + bars.h - pitch; y > bars.y; y -= pitch) g.fillRect(bars.x, y, bars.w, r) }
      if (live) drawWave(g, wave.x, wave.y + r, wave.w, wave.h - 2 * r, host.scope, trace, 2 * r)
      // Without oscillator A in the mix its shape would say nothing about the sound.
      else if (shape) {
        const m = new Path2D()
        m.addPath(new Path2D(classic(v['oscA.wave'], v['oscA.width'])), new DOMMatrix([wave.w / 100, 0, 0, wave.h / 40, wave.x, wave.y]))
        g.lineWidth = 2 * r; g.lineJoin = 'round'; g.strokeStyle = trace; g.stroke(m)
      }
    }
    const again = () => { last = 0; was = null; draw() }
    const size = () => { const css = getComputedStyle(c); trace = css.getPropertyValue('--yellow-0').trim(); quiet = css.getPropertyValue('--ink-2').trim(); r = Math.min(2, devicePixelRatio || 1); c.width = Math.max(1, c.clientWidth * r); c.height = Math.max(1, c.clientHeight * r); again() }
    const w = new ResizeObserver(size)
    w.observe(c)
    let here = true
    void Promise.all([document.fonts.load('12px Engraved'), document.fonts.load("480 12px 'Synth01 Text'")]).then(() => { if (here) again() }, () => {})
    const offs = [host.onTele(() => draw()), host.watch(() => { last = 0; draw() }), useStore.subscribe((s) => s.project.parts[s.focus].params, () => draw())]
    return () => { here = false; w.disconnect(); for (const f of offs) f() }
  }, [])
  // The canvas lies on top of a box of its own: its pixels must never decide how large the display is.
  return <div className="scope"><canvas ref={cv} role="img" aria-label={hint} title="What is heard. In silence, the shape of oscillator A" /></div>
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
/** The sound of the chosen instrument: where it comes from, and the ways to the one before and after it. */
export function useSound() {
  const name = useStore((s) => s.project.parts[s.focus].name), focus = useStore((s) => s.focus), { entry, changed } = useOrigin(), comparing = useStore((s) => s.compare?.part === focus), rows = useOwn((s) => s.rows)
  const list = useMemo(() => [...rows, ...everything().filter((e) => !e.own)], [rows])
  return { name, focus, entry, changed, comparing, list, state: comparing ? 'As it was' : changed ? 'Changed' : !entry || entry.category === 'Yours' ? 'Your own' : entry.card?.kind ? entry.card.kind[0].toUpperCase() + entry.card.kind.slice(1) : entry.category }
}
type Sound = ReturnType<typeof useSound>
export const Before = ({ list }: Sound) => <button type="button" className="icon" aria-label="Previous sound" title="Previous sound" onClick={() => step(-1, list)}><CaretLeft size={20} /></button>
export const After = ({ list }: Sound) => <button type="button" className="icon" aria-label="Next sound" title="Next sound" onClick={() => step(1, list)}><CaretRight size={20} /></button>
/** Favourite, about it, save it. On a narrow screen what is needed now and then stands on top of what is known about the sound. */
export function Keep({ whole, ...s }: Sound & { /** In a window of its own, where there is no room for signs in the head: everything at once, with words. */ whole?: boolean }) {
  const { entry, changed, comparing } = s, fav = useUi((u) => !!entry && u.favourites.includes(entry.id)), narrow = useNarrow()
  const star = entry && <button type="button" className={narrow ? 'star' : 'icon star'} aria-pressed={fav} aria-label={`${entry.name}, favourite`} title={fav ? 'A favourite' : 'Make it a favourite'} onClick={() => favour(entry.id)}><Star size={20} weight={fav ? 'fill' : 'regular'} />{narrow && 'Favourite'}</button>
  const save = (words?: string) => <button type="button" className={`${words ? '' : 'icon'}${changed ? ' unsaved' : ''}`} aria-label="Save sound" title={changed ? 'Save your changes as a sound' : 'Save sound'} onClick={() => openDialog('save')}><FloppyDisk size={20} />{words}</button>
  if (whole) return <><div className="about-keys">{star}{save('Save sound')}{(comparing || changed) && <Undoing {...s} />}</div>{entry && <SoundInfo e={entry} />}</>
  return <>
    {!narrow && star}
    {entry && <Pop label={`About ${entry.name}`} icon={<Info size={20} />} wide>{narrow && <div className="about-keys">{star}{(comparing || changed) && <Undoing {...s} />}</div>}<SoundInfo e={entry} /></Pop>}
    {save()}
  </>
}
/** What was changed, against what it was. */
export function Undoing({ entry, comparing }: Sound) {
  return entry && <>
    <button type="button" className="word-key" aria-pressed={comparing} title="Plays the sound as it was. The controls keep your changes; press again to hear them." onClick={compare}>{comparing ? 'Back to mine' : 'Compare'}</button>
    <button type="button" className="word-key" onClick={(e) => { loadPatch(entry); say(`${entry.name} as it was`); landOn(e, '.sound-name') }}>Undo changes</button>
  </>
}
/** Name and value of the control being moved, large on the glass: by a hand, by MIDI or on the instrument in 3D. */
export function Moved() {
  const moved = useMoved(), p = moved ? mustParam(moved) : null, value = useStore((x) => (moved ? x.project.parts[x.focus].params[moved] : 0)), sync = useStore((x) => !!p && x.project.parts[x.focus].params[`${p.module}.sync`] > 0.5)
  return p && <p className="screen-value" aria-hidden="true"><span>{moduleById.get(p.module)!.name}, {p.name}</span><b>{formatValue(p, value, /^(delay\.time|lfo[12]\.rate)$/.test(p.id) && sync)}</b></p>
}
/** The glass alone, where the name of the sound stands beside it. */
export const Glass = () => <div className="heard glass"><Scope /><Moved /></div>
/** The same two wheels lying down, where there is no room beside the keys. */
export function Wheels() {
  const w = useWheels()
  // biome-ignore lint/a11y/noStaticElementInteractions: only listens for the end of a drag on the sliders inside
  return <div className="wheels" onPointerUp={home} onPointerCancel={home} onKeyUp={home} onBlur={home}>
    <Slide label="Bend" value={w.bend} min={-1} max={1} step={0.05} text={bendText(w.bend)} onChange={bend} />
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
/** The arpeggiator of this part. It is lit whenever held notes will be taken apart, wherever it was turned on. */
export function Arp() {
  const p = useStore((s) => s.project.parts[s.focus].params), on = p['arp.on'] > 0.5, order = mustParam('arp.mode').options![p['arp.mode']]
  return <button type="button" aria-pressed={on} title={on ? `Arpeggiator: ${order}, ${formatValue(mustParam('arp.rate'), p['arp.rate'])}. Its settings are in MOTION` : 'Arpeggiator: plays held notes one after another, in time'} onClick={() => { endGesture(); setParam('arp.on', on ? 0 : 1); endGesture() }}>Arp</button>
}
