/** The Mixer: one strip for each instrument, as on a desk, and the whole mix at the end. It is also the list with everything that can be done to them. */
import type * as React from 'react'
import { type RefObject, useEffect, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { LETTERS, MAX_PARTS, slotOf } from '../dsp/score.ts'
import { FADER_TOP, MASTER_TOP, decibels } from '../spec/values.ts'
import { called, deleteInstrument, duplicateInstrument, edit, editPart, endGesture, moveInstrument, renameInstrument, say, seat, setFocus, useStore } from '../state/store.ts'
import { Fader } from './Fader.tsx'
import { Add, chooseSound, land, quietBy, shut, strip } from './Instruments.tsx'
import { Dial } from './Knob.tsx'
import { Field, Pop } from './parts.tsx'
import { drawSpectrum } from './scope.ts'
import { useSlim } from './ui.ts'
import { DotsThreeVertical } from './signs.tsx'

/** Below this nothing is said of a level. */
const FLOOR = 54
/** The lamps stand on the scale of the fader beside them: where 0 is, in parts of its way, and so much of the ladder is lit at 0. What is above is one lamp, the red one. */
const zero = (top: number) => ({ '--zero': Math.sqrt(1 / top) }) as React.CSSProperties, FULL = 0.95
/** The peak that leaves an instrument, or both sides of the whole mix, on ladders of lamps. They fall slowly; the number is the highest of the last two seconds. */
function Level({ at: places, name }: { /** The places in the report of the audio thread. */ at: readonly number[]; name: string }) {
  const bars = useRef<HTMLSpanElement>(null), text = useRef<HTMLElement>(null), key = places.join()
  useEffect(() => {
    const own = key.split(',').map(Number), shown = own.map(() => 0)
    let top = 0, since = 0
    return host.onTele(() => {
      const t = host.tele, now = performance.now(), v = Math.max(...own.map((k) => t[k]))
      for (const [i, k] of own.entries()) {
        shown[i] = Math.max(t[k], shown[i] * 0.9)
        // What lies over the lamps goes up and lets them be seen.
        ;(bars.current?.children[i]?.firstElementChild as HTMLElement | null)?.style.setProperty('--dark', (1 - Math.min(1, Math.sqrt(shown[i]) * FULL)).toFixed(3))
      }
      if (v >= top || now - since > 2000) { top = v; since = now }
      const db = 20 * Math.log10(top + 1e-9), say = db < -FLOOR ? 'silent' : `${db.toFixed(0)} dB`
      if (text.current && text.current.textContent !== say) text.current.textContent = say
    })
  }, [key])
  return <p className="level"><span className="sr">{name}: </span><span className="level-bars" ref={bars}>{places.map((k) => <span key={k} className="level-bar"><i /></span>)}</span><b ref={text}>silent</b></p>
}
/** Says in words how hard the limiter works. */
function useLimiter(hold: RefObject<HTMLParagraphElement | null>) {
  useEffect(() => {
    let low = 1
    return host.onTele(() => {
      low = Math.min(host.tele[TELE.reduction] || 1, low + (1 - low) * 0.04)
      const db = -20 * Math.log10(low), t = db > 0.4 ? `The limiter takes off ${db.toFixed(0) === '0' ? 'less than 1' : db.toFixed(0)} dB` : 'The limiter is at rest'
      if (hold.current && hold.current.textContent !== t) hold.current.textContent = t
    })
  }, [hold])
}
/** What leaves SYNTH-01: the largest fader of the desk, with the yellow cap. On an upright phone it lies under the strips, so that it is in sight beside any number of them. */
function Output() {
  const volume = useStore((s) => s.project.volume), hold = useRef<HTMLParagraphElement>(null), text = decibels(volume, MASTER_TOP), across = useSlim()
  useLimiter(hold)
  return <div role="group" aria-label="Whole mix" className={across ? 'output across' : 'output'} style={zero(MASTER_TOP)}>
    <b className="output-name" aria-hidden="true">Output</b>
    <Fader master top={MASTER_TOP} across={across} name="Output volume" value={volume} text={text} def={0.8} onChange={(v) => edit('volume', (p) => ({ ...p, volume: v }))} />
    <output>{text}</output>
    <Level at={[TELE.peakL, TELE.peakR]} name="Level of the output" />
    <p className="limiter" ref={hold}>The limiter is at rest</p>
  </div>
}
/** So many seconds of the output stand on the glass, in so many columns, and these are its lines, in decibels below full scale. */
const SPANS = 20, COLUMNS = 200, LINES = [0, 6, 12, 18, 24, 36]
/** Where the pitches stand on the spectrum, 30 Hz to 18 kHz. */
const PITCHES = ([[100, '100'], [1000, '1 kHz'], [10000, '10 kHz']] as const).map(([hz, t]) => [Math.log(hz / 30) / Math.log(600), t] as const)
/**
 * How loud the whole was in the last seconds, on the scale of the faders, what the limiter took off it, and what pitches sound now. It stands where the
 * strips leave room. In silence it stands still, so that the last passage can be read.
 */
function Passage() {
  const cv = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = cv.current!, g = c.getContext('2d')!, loud = new Float32Array(COLUMNS), held = new Float32Array(COLUMNS).fill(1)
    let n = 0, from = 0, last = 0, r = 1, ink = '', dim = '', lit = '', red = ''
    const draw = () => {
      const w = c.width, h = c.height, pad = 12 * r, head = 30 * r, foot = 24 * r, right = 34 * r, wide = w - pad - right, low = Math.round((h - head) * 0.3), high = h - head - low - foot, ground = head + high, way = (v: number) => ground - Math.min(1, Math.sqrt(v) * FULL) * high
      const box = (x: number, y: number, ww: number, hh: number, fill: string) => { g.fillStyle = fill; g.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(ww)), Math.max(1, Math.round(hh))) }
      const words = (t: string, x: number, y: number, fill: string, side: CanvasTextAlign = 'left') => { g.fillStyle = fill; g.textAlign = side; g.fillText(t, x, y) }
      g.clearRect(0, 0, w, h); g.textBaseline = 'middle'
      const print = `${13 * r}px Engraved, sans-serif`, figures = `480 ${12.5 * r}px 'Synth01 Text', sans-serif`, step = wide / COLUMNS, thin = step < 4 * r ? 0 : r, least = held.reduce((a, b) => Math.min(a, b), 1), off = -20 * Math.log10(least)
      box(pad, head, wide, high, '#15181a')
      for (const d of LINES) box(pad, way(10 ** (-d / 20)), wide, r, d ? '#33383a' : '#6a7173')
      for (let i = 0; i < COLUMNS; i++) { const k = (n + i) % COLUMNS, x = Math.round(pad + i * step), own = Math.round(pad + (i + 1) * step) - x - thin, v = loud[k]; if (v > 1e-3) box(x, way(v), own, ground - way(v), v > 1 ? red : lit); if (held[k] < 0.96) box(x, way(1), own, way(held[k]) - way(1), ink) }
      box(pad, ground - r, wide, r, '#6a7173')
      g.font = figures
      for (const d of LINES) words(String(d), w - right + 8 * r, way(10 ** (-d / 20)), dim)
      words(off > 0.4 ? `Limiter: up to ${Math.max(1, Math.round(off))} dB` : `${SPANS} s`, w - pad, head / 2, off > 0.4 ? ink : dim, 'right')
      g.font = print; words('LEVEL', pad, head / 2, ink)
      // Under it what sounds now, in the same lamps.
      const top = ground + 16 * r, tall = low - 16 * r, bars = Math.max(24, Math.min(72, Math.round(wide / (9 * r))))
      for (let i = 0; i < bars; i++) box(pad + (i * wide) / bars, top, wide / bars - Math.max(1, wide / bars / 4), tall, '#1a1d1e')
      drawSpectrum(g, pad, top, wide, tall, host.scope, lit, bars)
      for (let y = top + tall - 4 * r; y > top; y -= 4 * r) box(pad, y, wide, r, '#0b0c0d')
      g.font = figures
      for (const [k, t] of PITCHES) { box(pad + k * wide, top + tall, r, 4 * r, dim); words(t, pad + k * wide, h - foot / 2 + 2 * r, dim, 'center') }
    }
    const offs = [host.onTele(() => {
      const t = host.tele, now = performance.now(), v = Math.max(t[TELE.peakL], t[TELE.peakR])
      if (host.state !== 'running' || (v < 1e-4 && !t[TELE.playing])) { if (last) { last = 0; draw() } return }
      // A pause takes no room on the glass.
      if (!last) { last = now; from = now }
      loud[(n + COLUMNS - 1) % COLUMNS] = Math.max(loud[(n + COLUMNS - 1) % COLUMNS], v)
      held[(n + COLUMNS - 1) % COLUMNS] = Math.min(held[(n + COLUMNS - 1) % COLUMNS], t[TELE.reduction] || 1)
      while (now - from > (SPANS * 1000) / COLUMNS) { from += (SPANS * 1000) / COLUMNS; loud[n] = 0; held[n] = 1; n = (n + 1) % COLUMNS }
      if (now - last < 40) return
      last = now; draw()
    })]
    const size = new ResizeObserver(() => { const css = getComputedStyle(c), of = (k: string) => css.getPropertyValue(k).trim(); ink = of('--ink'); dim = of('--ink-2'); lit = of('--yellow-0'); red = of('--red-0'); const k = Math.min(2, devicePixelRatio || 1); c.width = Math.max(1, c.clientWidth * k); c.height = Math.max(1, c.clientHeight * k); r = k * (c.clientHeight > 700 ? 1.4 : 1); draw() })
    size.observe(c)
    void document.fonts.load('12px Engraved').then(() => draw(), () => {})
    return () => { size.disconnect(); for (const f of offs) f() }
  }, [])
  return <div className="passage glass"><canvas ref={cv} role="img" aria-label={`Level of the output in the last ${SPANS} seconds, and its spectrum`} /></div>
}
/** Whether the strips, at a distance a hand can reach across, leave room for the large glass. */
function useRoom(desk: RefObject<HTMLDivElement | null>, strips: number) {
  const [room, set] = useState(false)
  useEffect(() => {
    const w = new ResizeObserver(([e]) => { const { width, height } = e.contentRect, large = matchMedia('(min-width: 1920px) and (min-height: 900px)').matches && !!e.target.closest('.filled'); set(width > 1130 && height >= 300 && width - strips * (large ? 240 : 200) - (large ? 300 : 248) >= (large ? 220 : 280)) })
    w.observe(desk.current!)
    return () => w.disconnect()
  }, [desk, strips])
  return room
}
/** Everything that can be done to one instrument, without dragging. */
function Actions({ i }: { i: number }) {
  const p = useStore((s) => s.project.parts[i]), n = useStore((s) => s.project.parts.length), slot = seat(i)
  const act = (e: React.MouseEvent<HTMLElement>, f: () => unknown, to: () => Element | null | undefined = () => strip(slot)) => { shut(e); f(); land(to) }
  return <Pop label={`Instrument ${LETTERS[i]}, actions`} icon={<DotsThreeVertical size={20} weight="bold" />}>
    <Field label="Name">{(id) => <input id={id} key={p.label ?? ''} defaultValue={p.label ?? ''} placeholder={p.name} maxLength={40} autoComplete="off" onBlur={(e) => renameInstrument(i, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { /* Or the button that gets the focus back would be pressed by the same key. */ e.preventDefault(); renameInstrument(i, e.currentTarget.value); shut(e) } }} />}</Field>
    <p className="help">{p.label ? `Its sound is ${p.name}.` : 'Without a name of your own it is called after its sound.'}</p>
    <div className="panel-menu">
      <button type="button" onClick={(e) => { shut(e); setFocus(i); chooseSound() }}>Choose another sound</button>
      <button type="button" disabled={n >= MAX_PARTS} onClick={(e) => act(e, () => duplicateInstrument(i), () => strip(seat()))}>Duplicate with its patterns</button>
      <button type="button" disabled={i === 0} onClick={(e) => act(e, () => moveInstrument(i, -1))}>Move earlier</button>
      <button type="button" disabled={i === n - 1} onClick={(e) => act(e, () => moveInstrument(i, 1))}>Move later</button>
      <button type="button" disabled={n === 1} onClick={(e) => act(e, () => deleteInstrument(i), () => strip(seat(Math.min(i, n - 2))))}>Delete instrument</button>
    </div>
    {n === 1 && <p className="help">A project keeps at least one instrument.</p>}
    {n >= MAX_PARTS && <p className="help">All {MAX_PARTS} instruments are in use.</p>}
  </Pop>
}
const panText = (pan: number) => (Math.abs(pan) < 0.01 ? 'Centre' : `${Math.round(Math.abs(pan) * 100)}% ${pan < 0 ? 'left' : 'right'}`)
/** "20 left", "30% right", "-20" or "centre" as they are typed. */
const readPan = (t: string) => { const n = Number.parseFloat(t.replace(',', '.').replace('\u2212', '-')); return /^\s*c/i.test(t) ? 0 : Number.isFinite(n) ? Math.max(-1, Math.min(1, (/l/i.test(t) ? -Math.abs(n) : n) / 100)) : null }
function Strip({ i }: { i: number }) {
  const parts = useStore((s) => s.project.parts), on = useStore((s) => s.focus === i), p = parts[i], quiet = quietBy(parts, i), level = decibels(p.level, FADER_TOP)
  const pan = (v: number) => editPart('pan', (x) => ({ ...x, pan: Math.round(v * 1000) / 1000 }), i)
  return <div role="group" aria-label={`Instrument ${LETTERS[i]}`} className={`inst${on ? ' on' : ''}${quiet ? ' quiet' : ''}`} data-slot={seat(i)} style={zero(FADER_TOP)}>
    <div className="inst-top">
      <button type="button" className="part-pick" aria-pressed={on} title={on ? called(p) : `${called(p)}. Play and record this one`} onClick={() => setFocus(i)}><b>{LETTERS[i]}</b><span>{called(p)}</span></button>
      <Actions i={i} />
    </div>
    <p className="inst-state sr">{[on && 'Plays and records', quiet].filter(Boolean).join('. ')}</p>
    <Dial name="Pan" norm={(p.pan + 1) / 2} zero={0.5} home={0.5} size="s" text={panText(p.pan)} brief={Math.abs(p.pan) < 0.01 ? undefined : `${Math.round(Math.abs(p.pan) * 100)} ${p.pan < 0 ? 'L' : 'R'}`} range="from 100% left to 100% right" onNorm={(n) => pan(n * 2 - 1)}
      onReset={() => { endGesture(); pan(0); endGesture(); say('Pan back to the centre') }} onType={(t) => { const v = readPan(t); if (v === null) return false; endGesture(); pan(v); endGesture(); return true }} />
    <Fader top={FADER_TOP} name="Level" value={p.level} text={level} def={0.8} onChange={(v) => editPart('level', (x) => ({ ...x, level: v }), i)} /><output>{level}</output>
    <Level at={[TELE.parts + i]} name={`Level of instrument ${LETTERS[i]}`} />
    <div className="inst-keys">
      <button type="button" className="ms" aria-label="Mute" title="Mute" aria-pressed={p.mute} onClick={() => editPart('', (x) => ({ ...x, mute: !x.mute }), i)}>M</button>
      <button type="button" className="ms" aria-label="Solo" title={p.solo ? 'Solo' : quiet || 'Solo'} aria-pressed={p.solo} onClick={() => editPart('', (x) => ({ ...x, solo: !x.solo }), i)}>S</button>
    </div>
  </div>
}
export function Mixer() {
  const project = useStore((s) => s.project), n = project.parts.length, focus = useStore((s) => s.focus), box = useRef<HTMLDivElement>(null), desk = useRef<HTMLDivElement>(null), room = useRoom(desk, n)
  // Another instrument chosen elsewhere is brought into sight, and stays there when the desk gets narrower.
  useEffect(() => {
    const see = () => box.current?.children[focus]?.scrollIntoView({ block: 'nearest', inline: 'nearest' }), w = new ResizeObserver(see)
    if (box.current) w.observe(box.current)
    return () => w.disconnect()
  }, [focus])
  return <div className={room ? 'mixer roomy' : 'mixer'} role="group" aria-label="Mixer" ref={desk}>
    <div className="strips" ref={box}>{project.parts.map((_, i) => <Strip key={slotOf(project, i)} i={i} />)}{n < MAX_PARTS && <div className="strip-free"><Add text="Add instrument" /></div>}</div>
    <Output />
    {room && <Passage />}
  </div>
}
