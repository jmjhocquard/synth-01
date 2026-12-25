import { CaretDown } from '@phosphor-icons/react/dist/csr/CaretDown'
import { CaretLeft } from '@phosphor-icons/react/dist/csr/CaretLeft'
import { CaretRight } from '@phosphor-icons/react/dist/csr/CaretRight'
import { Cube } from '@phosphor-icons/react/dist/csr/Cube'
import { FloppyDisk } from '@phosphor-icons/react/dist/csr/FloppyDisk'
import { Info } from '@phosphor-icons/react/dist/csr/Info'
import { Star } from '@phosphor-icons/react/dist/csr/Star'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { shiftOctave } from '../input/keyboard.ts'
import { CHORDS, type ChordId, SCALES, VOICINGS, type VoicingId, noteName } from '../music/theory.ts'
import { moduleById, mustParam } from '../spec/instrument.ts'
import { formatValue } from '../spec/values.ts'
import { bend, onWheels, rememberChord, setHold, wheel, wheels } from '../state/engine.ts'
import { edit, endGesture, loadPatch, part, say, setFocus, setParam, setState, state, useStore } from '../state/store.ts'
import { Glyph } from './Glyph.tsx'
import { classic } from './graphs.ts'
import { Keys, Pads, useShown } from './Keys.tsx'
import { LiveChoice } from './Live.tsx'
import { compare, everything, favour, step, useOrigin, useOwn } from './library.ts'
import { Field, Pop, Slide } from './parts.tsx'
import { drawSpectrum, drawWave } from './scope.ts'
import { SoundInfo } from './SoundInfo.tsx'
import { Slot, Transport } from './Transport.tsx'
import { landOn, openDialog, setUi, useCoarse, useLow, useNarrow, useShort, useTight, useUi } from './ui.ts'

/** What is heard, as a wave and as a spectrum. While nothing sounds it shows the shape oscillator A is set to. */
function Scope() {
  const cv = useRef<HTMLCanvasElement>(null), hint = 'Waveform and spectrum of what is heard'
  useEffect(() => {
    const c = cv.current!, g = c.getContext('2d')!
    let last = 0
    const draw = (now = performance.now()) => {
      if (now - last < 30) return
      last = now
      const css = getComputedStyle(c), trace = css.getPropertyValue('--trace').trim(), dim = css.getPropertyValue('--trace-2').trim(), w = c.width, h = c.height, r = Math.min(2, devicePixelRatio || 1)
      g.clearRect(0, 0, w, h)
      const live = host.state === 'running' && host.peak() > 1e-4
      if (live) {
        g.globalAlpha = 0.5
        drawSpectrum(g, 0, 0, w, h, host.scope, dim, 40)
        g.globalAlpha = 1
        drawWave(g, 0, 0, w, h, host.scope, trace, 2 * r)
      } else {
        const v = part().params
        // Without oscillator A in the mix its shape would say nothing about the sound.
        if (!(v['mixer.a'] > 0)) return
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
/** The black display: which sound, what is heard, and the control being moved. */
export function Screen() {
  const name = useStore((s) => s.project.parts[s.focus].name), focus = useStore((s) => s.focus), moved = useMoved(), narrow = useNarrow(), { entry, changed } = useOrigin(), comparing = useStore((s) => s.compare?.part === focus)
  const value = useStore((s) => (moved ? s.project.parts[s.focus].params[moved] : 0)), rows = useOwn((s) => s.rows), fav = useUi((u) => !!entry && u.favourites.includes(entry.id))
  const list = useMemo(() => [...rows, ...everything().filter((e) => !e.own)], [rows]), p = moved ? mustParam(moved) : null
  const keep = <>
    {entry && <button type="button" className="icon star" aria-pressed={fav} aria-label={`${entry.name}, favourite`} title={fav ? 'A favourite' : 'Make it a favourite'} onClick={() => favour(entry.id)}><Star size={20} weight={fav ? 'fill' : 'regular'} /></button>}
    {entry && <Pop label={`About ${entry.name}`} icon={<Info size={20} />} wide><SoundInfo e={entry} /></Pop>}
    <button type="button" className={changed ? 'icon unsaved' : 'icon'} aria-label="Save sound" title={changed ? 'Save your changes as a sound' : 'Save sound'} onClick={() => openDialog('save')}><FloppyDisk size={20} /></button>
  </>
  return <section className="screen" aria-label={`Part ${'ABCD'[focus]}, sound`}>
    <div className="screen-top">
      <button type="button" className="icon" aria-label="Previous sound" title="Previous sound" onClick={() => step(-1, list)}><CaretLeft size={20} /></button>
      <button type="button" className="screen-name" title="Choose a sound" onClick={() => (narrow ? openDialog('presets') : document.getElementById('find')?.focus())}><Glyph name={entry?.category ?? 'sampler'} size={24} /><span><span className="sr">Choose a sound. Now: </span><b key={name}>{name}</b><small>{comparing ? 'As it was' : changed ? 'Changed' : !entry || entry.category === 'Yours' ? 'Your own' : entry.category}</small></span>{narrow && <CaretDown size={16} aria-hidden="true" />}</button>
      <button type="button" className="icon" aria-label="Next sound" title="Next sound" onClick={() => step(1, list)}><CaretRight size={20} /></button>
      {!narrow && keep}
    </div>
    <Scope />
    {p && <p className="screen-value" aria-hidden="true"><span>{moduleById.get(p.module)!.name}, {p.name}</span><b>{formatValue(p, value, /^(delay\.time|lfo[12]\.rate)$/.test(p.id) && state().project.parts[focus].params[`${p.module}.sync`] > 0.5)}</b></p>}
    {/* Lies over the wave: it comes and goes while a knob is turned, and nothing may move under the hand. */}
    {entry && (comparing || changed) && <div className="screen-undo">
      <button type="button" aria-pressed={comparing} title="Plays the sound as it was. The controls keep your changes; press again to hear them." onClick={compare}>{comparing ? 'Back to mine' : 'Compare'}</button>
      <button type="button" onClick={(e) => { loadPatch(entry); say(`${entry.name} as it was`); landOn(e, '.screen-name') }}>Undo changes</button>
    </div>}
    {narrow && <div className="screen-foot">{keep}
      <button type="button" onClick={() => setUi({ look: true })}><Cube size={20} /> <span className="word">3D</span></button>
      <LiveChoice /></div>}
  </section>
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
/** The arpeggiator of this part. It is lit whenever held notes will be taken apart, wherever it was turned on. */
function Arp() {
  const p = useStore((s) => s.project.parts[s.focus].params), on = p['arp.on'] > 0.5, order = mustParam('arp.mode').options![p['arp.mode']]
  return <button type="button" aria-pressed={on} title={on ? `Arpeggiator: ${order}, ${formatValue(mustParam('arp.rate'), p['arp.rate'])}. Its settings are in Shape, under Motion` : 'Arpeggiator: plays held notes one after another, in time'} onClick={() => { endGesture(); setParam('arp.on', on ? 0 : 1); endGesture() }}>Arp</button>
}
/** Everything the hands need: wheels, what a key plays, and the keys or pads themselves. */
export function Deck({ keys }: { keys: boolean }) {
  const octave = useStore((s) => s.octave), chord = useStore((s) => s.chord), voicing = useStore((s) => s.voicing), own = useStore((s) => s.own), lock = useStore((s) => s.lock), surface = useUi((u) => u.surface), hold = useStore((s) => s.hold), flat = useUi((u) => u.flat || u.stage === 'failed'), arp = useStore((s) => s.project.parts[s.focus].params['arp.on'] > 0.5), phoneLike = useNarrow(), tight = useTight(), coarse = useCoarse(), narrow = phoneLike || (tight && coarse), low = useLow(), perform = useStore((s) => s.mode === 'perform'), shown = useShown(), [more, setMore] = useState(false)
  // A tablet on its side has the bar of a phone, so that keys as wide as a finger fit below the instrument.
  const from = 48 + octave * 12, short = useShort(), aside = useRef<HTMLDivElement>(null)
  // What More shows opens upwards over the display, and goes no higher than the view does.
  useLayoutEffect(() => {
    const el = aside.current
    if (!el) return
    const cap = () => { el.style.maxHeight = `${Math.max(96, el.parentElement!.getBoundingClientRect().top - Math.max(0, document.getElementById('main')!.getBoundingClientRect().top))}px` }
    cap()
    addEventListener('resize', cap)
    return () => removeEventListener('resize', cap)
  })
  const surfaces = surface === 'pads' ? <Pads from={from} /> : <Keys />, shift = (by: number) => <button type="button" aria-label={by < 0 ? 'Octave down' : 'Octave up'} title={by < 0 ? 'Octave down' : 'Octave up'} disabled={by < 0 ? octave <= -3 : octave >= 3} onClick={() => shiftOctave(by)}>{by < 0 ? '−' : '+'}</button>
  // Beside the controls of Shape and Patch a phone has room for the keys and their octave alone. The rest is chosen in Perform.
  if (phoneLike && !perform) return <section className="deck" aria-label="Playing">{keys && <div className="ends">{shift(-1)}{surfaces}{shift(1)}</div>}</section>
  const help = <>
    <Field label="Chord">{(id) => <select id={id} value={chord} onChange={(e) => setState({ chord: e.target.value as ChordId })}>{Object.entries(CHORDS).map(([k, c]) => <option key={k} value={k}>{c.name}</option>)}{own && <option value="own">Remembered</option>}</select>}</Field>
    <Pop label="More about the chord">
      <Field label="Voicing">{(id) => <select id={id} disabled={chord === 'off'} value={voicing} onChange={(e) => setState({ voicing: e.target.value as VoicingId })}>{Object.entries(VOICINGS).map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select>}</Field>
      <button type="button" onClick={() => rememberChord()}>Remember the chord I hold</button>
      <p className="help">{chord === 'off' ? 'Choose a chord first to lay out its notes. ' : ''}To teach every key a chord of your own, press Hold, play it, and press Remember.</p>
    </Pop>
    <KeyAndScale />
    <button type="button" aria-pressed={lock} title="Moves every note to the nearest one in the key" onClick={() => setState({ lock: !lock })}>Stay in key</button>
    {narrow && <Arp />}
  </>
  return <section className={narrow && !phoneLike ? 'deck compact' : 'deck'} aria-label="Playing">
    <div className="deck-bar">
      <div className="oct" role="group" aria-label="Octave" title={keys || flat ? 'Moves the letter keys and the keys on the screen' : 'Moves the letter keys'}><button type="button" className="icon" aria-label="Octave down" disabled={octave <= -3} onClick={() => shiftOctave(-1)}>−</button>{narrow ? <span><span className="sr">Keys from </span>{surface === 'pads' ? noteName(from) : `${noteName(shown.from)}–${noteName(shown.from + shown.count - 1)}`}</span> : <span>Octave {octave > 0 ? `+${octave}` : octave}</span>}<button type="button" className="icon" aria-label="Octave up" disabled={octave >= 3} onClick={() => shiftOctave(1)}>+</button></div>
      {narrow ? <button type="button" aria-expanded={more} aria-pressed={chord !== 'off' || lock || arp} onClick={() => setMore(!more)}>{more ? 'Less' : 'More'}</button> : help}
      {!narrow && <Arp />}
      <button type="button" aria-pressed={hold} title="Notes stay down until the next press" onClick={() => setHold(!hold)}>Hold</button>
      {keys && narrow && <button type="button" aria-pressed={surface === 'pads'} onClick={() => setUi({ surface: surface === 'pads' ? 'keys' : 'pads' })}>Pads</button>}
      {keys && !narrow && <div className="seg" role="group" aria-label="Play with"><button type="button" aria-pressed={surface === 'keys'} onClick={() => setUi({ surface: 'keys' })}>Keys</button><button type="button" aria-pressed={surface === 'pads'} onClick={() => setUi({ surface: 'pads' })}>Pads</button></div>}
      {!narrow && <Wheels />}
      {low && perform && <Slot />}
    </div>
    {narrow && more && <div className="deck-help" ref={aside}>{short && <Transport />}{help}<Wheels /></div>}
    {keys && surfaces}
  </section>
}
/** Which of the four sounds is being played and edited, with a light for each one that sounds. */
export function Parts() {
  const parts = useStore((s) => s.project.parts), focus = useStore((s) => s.focus), box = useRef<HTMLDivElement>(null)
  useEffect(() => host.onTele(() => { box.current?.querySelectorAll<HTMLElement>('.part').forEach((b, i) => { b.style.setProperty('--v', String(Math.min(1, Math.sqrt(host.tele[TELE.parts + i]) * 1.4))) }) }), [])
  return <div className="parts" ref={box} role="group" aria-label="Part">{parts.map((p, i) => <button key={i} type="button" className={`part${p.mute ? ' muted' : ''}`} aria-pressed={i === focus} title={`Part ${'ABCD'[i]}, one of the four sounds that play together. The keys play the part chosen here`} onClick={() => setFocus(i)}><b><span className="sr">Part </span>{'ABCD'[i]}<span className="sr">, </span></b><span className="part-name">{p.name}</span>{p.mute && <span className="sr">, muted</span>}<i /></button>)}</div>
}
