/** What never moves: the strip with the instruments at the top, and the front of the case with the places, the transport and what the hands play. */
import type * as React from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { LETTERS, slotOf } from '../dsp/score.ts'
import { OCTAVES, shiftOctave } from '../input/keyboard.ts'
import { DRUMS, isKit } from '../music/kit.ts'
import { CHORDS, type ChordId, VOICINGS, type VoicingId, noteName } from '../music/theory.ts'
import { record, rememberChord, setHold } from '../state/engine.ts'
import { cellOf } from '../music/phrase.ts'
import { called, editPart, endGesture, redo, setFocus, setState, state, toggleStepOf, undo, useStore } from '../state/store.ts'
import { Add, chooseSound, quietBy } from './Instruments.tsx'
import { Keys, Pads, useShown } from './Keys.tsx'
import { Knobs, Vary } from './Live.tsx'
import { Menu } from './Menu.tsx'
import { After, Arp, Before, Keep, KeyAndScale, Undoing, Wheels, useSound } from './Perform.tsx'
import { SoundTrouble, useAudio } from './Sound.tsx'
import { Beat, Go, Meter, Panic, Takes, Tempo, Volume } from './Transport.tsx'
import { StandingWheels } from './Wheels.tsx'
import { Panels } from './Workspace.tsx'
import { MidiLight } from './midi/Light.tsx'
import { playDemo, silence } from './notices.tsx'
import { Field, Pop, useFinger } from './parts.tsx'
import { View } from './StageView.tsx'
import { PLACES, type PlaceId, goPlace, isStage, usePlace } from './line.ts'
import { landOn, openDialog, setUi, useBars, useCoarse, useLow, useNarrow, usePhone, usePlate, useRoomy, useShort, useUi } from './ui.ts'
import { Check, ArrowClockwise, ArrowCounterClockwise, ArrowsOutSimple, DotsThreeVertical, Keyboard, Record, SquaresFour, Cube } from './signs.tsx'

/** A word that can be pressed: print on the plate with a stroke of colour under it, never a box. */
export const Word = ({ on, className = '', ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) => <button type="button" className={`word-key ${className}`} aria-pressed={on} {...p} />

/** The volume, the way back, MIDI and the key that silences everything: the right end of the strip. */
export function Tools() {
  const past = useStore((s) => s.past.length > 0), future = useStore((s) => s.future.length > 0), narrow = useNarrow()
  return <section className="tools" aria-label="Volume, undo and MIDI">
    <SoundTrouble />
    {!narrow && <Volume />}
    <button type="button" className="icon" aria-label="Undo" title="Undo (Ctrl Z)" disabled={!past} onClick={(e) => { undo(); if (!state().past.length) landOn(e, '[aria-label="Redo"]', '.proj') }}><ArrowCounterClockwise size={20} /></button>
    <button type="button" className="icon redo" aria-label="Redo" title="Redo (Ctrl Shift Z)" disabled={!future} onClick={(e) => { redo(); if (!state().future.length) landOn(e, '[aria-label="Undo"]') }}><ArrowClockwise size={20} /></button>
    {!narrow && <MidiLight />}
    <Panic />
  </section>
}

/* ---- the head: whose song this is, and what is needed now and then */
export function Head() {
  const name = useStore((s) => s.project.name), saved = useStore((s) => s.saved), stored = useStore((s) => !!s.projectId)
  const words = saved === 'failed' ? 'Not saved' : saved !== 'clean' ? 'Saving' : stored ? 'Saved' : ''
  return <header className="plate-head">
    <Menu /><h1>SYNTH-01</h1>
    <button type="button" className="proj word-key" onClick={() => openDialog('projects')}><span><span className="sr">Project: </span>{name.trim() || 'Untitled'}</span>{/* Saved is a sign beside the name, so the name keeps its line; that saving failed is said in words. */}{words && <small className={saved === 'failed' ? 'bad' : saved === 'clean' ? 'kept' : undefined}>{saved === 'failed' ? words : <><span className="sr">{words}</span>{saved === 'clean' ? <Check size={14} weight="bold" /> : <i aria-hidden="true" />}</>}</small>}</button>
  </header>
}

/* ---- the places: a row of keys at the front of the case, in the order of the work. Where the sound runs from one to the next, a yellow trace is printed between them. */
/** Arrow keys walk along the row. */
const walk = (e: React.KeyboardEvent<HTMLElement>) => {
  const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
  if (!by) return
  e.preventDefault()
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button')]
  all[Math.max(0, Math.min(all.length - 1, all.indexOf(e.target as HTMLElement) + by))].focus()
}
export function Places() {
  const at = usePlace(), narrow = useNarrow(), low = useLow(), go = (id: PlaceId) => () => goPlace(id)
  return <nav className="stations" aria-label="Places" data-at={at} onKeyDown={walk}>
    {PLACES.map((p, i) => <button key={p.id} type="button" className={`station at-${p.id}`} aria-current={p.id === at ? 'page' : undefined} title={narrow ? undefined : `${p.name} (Shift ${i + 1})`} onClick={go(p.id)}><i aria-hidden="true" /><span>{narrow && 'short' in p ? <><span aria-hidden="true">{p.short}</span><span className="sr">{p.name}</span></> : p.name}</span></button>)}
    {(!narrow || low || at === 'cables' || isStage(at)) && <button type="button" className="station at-cables" aria-current={at === 'cables' ? 'page' : undefined} title={narrow ? undefined : 'Cables (Shift 9)'} onClick={go('cables')}><i aria-hidden="true" /><span>Cables</span></button>}
    {!narrow && <button type="button" className="station at-studio" aria-current={at === 'studio' ? 'page' : undefined} title="Studio: panels where you want them (Shift 0)" onClick={go('studio')}><SquaresFour size={18} /><span>Studio</span></button>}
  </nav>
}

/* ---- the instruments, each the beginning of a line */
/** The notes of an instrument in time, small, with the place that plays. */
function Tape({ i }: { i: number }) {
  const p = useStore((s) => s.project.parts[i]), pat = p.patterns[p.active], n = pat.notes, lo = Math.min(...n.map((x) => x.pitch), 127), hi = Math.max(...n.map((x) => x.pitch), Math.min(127, lo + 5)), H = Math.max(1, hi - lo + 1), W = pat.length, ref = useRef<SVGLineElement>(null)
  useEffect(() => host.onTele(() => { const on = host.tele[TELE.playing] > 0; ref.current?.setAttribute('x1', String(on ? Math.max(0, host.tele[TELE.pos]) % W : -9)); ref.current?.setAttribute('x2', ref.current.getAttribute('x1')!) }), [W])
  return <svg className="line-notes" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">{n.map((x) => <rect key={x.id} x={x.start} y={hi - x.pitch + 0.1} width={Math.max(0.4, x.length - 0.12)} height={0.8} />)}<line ref={ref} x1={-9} x2={-9} y1={0} y2={H} /></svg>
}
function Level({ i }: { i: number }) {
  const v = useStore((s) => s.project.parts[i].level), finger = useFinger((n) => editPart('level', (x) => ({ ...x, level: n }), i))
  return <input className="line-level" type="range" min={0} max={1} step={0.01} value={v} aria-label={`Level of ${LETTERS[i]}`} aria-valuetext={`${Math.round(v * 100)}%`} tabIndex={-1} title={`Level, ${Math.round(v * 100)}%`} style={{ '--a': '0%', '--b': `${v * 100}%` } as React.CSSProperties} {...finger} />
}
/** An empty project has nothing to play, so before the first sound a song is offered where its instruments would stand. Only this key opens it. */
function Demo() {
  const empty = useStore((s) => s.loads > 0 && silence(s.project) === 'none'), playing = useStore((s) => s.playing), off = useAudio() === 'off', phone = usePhone(), low = useLow()
  return empty && (off || !playing) ? <button type="button" className="word-key demo-key" title="Opens as a project of its own. This one is saved first." onClick={(e) => { void playDemo(); landOn(e, '.go') }}><span>{low || phone ? <><span className="sr">Hear a </span>Demo<span className={low ? 'sr' : undefined}> song</span></> : 'Hear a demo song'}</span></button> : null
}
/** The strip is one stop for the keyboard per instrument; the arrow keys go on to its notes and its switches, and to the next one. Its level is in MIX. */
const along = (e: React.KeyboardEvent<HTMLElement>) => {
  const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
  if (!by || !(e.target as HTMLElement).closest('.line-row button')) return
  e.preventDefault()
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('.line-row button')].filter((x) => x.offsetParent)
  all[Math.max(0, Math.min(all.length - 1, all.indexOf(e.target as HTMLElement) + by))].focus()
}
/** The instruments side by side, each with its name, its notes, its level and its switches. One is under the hands. */
export function Lines() {
  const project = useStore((s) => s.project), { parts } = project, focus = useStore((s) => s.focus), box = useRef<HTMLDivElement>(null), narrow = useNarrow(), mix = usePlace() === 'mix'
  useEffect(() => host.onTele(() => { for (const [i, b] of [...box.current!.querySelectorAll<HTMLElement>('.line-row')].entries()) b.style.setProperty('--v', String(Math.min(1, Math.sqrt(host.tele[TELE.parts + i]) * 1.4))) }), [])
  useLayoutEffect(() => {
    // Also when the page gets narrower, or is turned: the chosen one stays in sight.
    const see = () => box.current?.querySelectorAll('.line-row')[focus]?.scrollIntoView({ block: 'nearest', inline: 'nearest' }), w = new ResizeObserver(see)
    see()
    w.observe(box.current!)
    return () => w.disconnect()
  }, [focus])
  return <section className="voices" aria-label="Instruments" ref={box} onKeyDown={along}>
    {parts.map((p, i) => { const quiet = quietBy(parts, i), on = i === focus; return <div key={slotOf(project, i)} className={`line-row${on ? ' on' : ''}${quiet ? ' quiet' : ''}`}>
      <button type="button" className="line-pick" aria-pressed={on} title={`${called(p)}${on ? '. Plays and records' : ''}${quiet ? `. ${quiet}` : ''} (${i + 1})`} onClick={() => setFocus(i)}><b><span className="sr">Instrument </span>{LETTERS[i]}<span className="sr">, </span></b><span className={narrow ? 'sr' : 'line-called'}>{called(p)}</span>{(on || quiet) && <span className="sr">{on ? ', plays and records' : ''}{quiet ? `, ${quiet.toLowerCase()}` : ''}</span>}<i aria-hidden="true" /></button>
      {!narrow && <><button type="button" className="line-tape" tabIndex={-1} aria-label={`Notes of ${LETTERS[i]}, ${called(p)}`} title="To its notes" onClick={() => { setFocus(i); goPlace('notes') }}><Tape i={i} /></button>
        {/* In MIX every instrument has its own strip with these three. */}{!mix && <><Level i={i} />
        <button type="button" className="line-mute" tabIndex={-1} aria-pressed={p.mute} aria-label={`Mute ${LETTERS[i]}`} title={quiet || 'Mute'} onClick={() => editPart('', (x) => ({ ...x, mute: !x.mute }), i)}>M</button>
        <button type="button" className="line-solo" tabIndex={-1} aria-pressed={p.solo} aria-label={`Solo ${LETTERS[i]}`} title="Solo" onClick={() => editPart('', (x) => ({ ...x, solo: !x.solo }), i)}>S</button></>}</>}
    </div> })}
    <Add />
    <Demo />
  </section>
}
/* ---- the sound of the chosen instrument, large, and what the hand turns first */
export function Who() {
  const s = useSound(), narrow = useNarrow(), low = useLow() && narrow, plate = usePlate(), at = usePlace(), shelf = useUi((u) => u.sounds || u.inside), roomy = useRoomy() && !shelf, undoing = (s.comparing || s.changed) && !narrow && s.entry && <Undoing {...s} />
  // What was changed has its own two keys; where the line is short they stand behind one.
  const more = <><Keep {...s} whole={low} />{undoing && (roomy ? undoing : <Pop label="Changed" text="Changed"><div className="about-keys">{undoing}</div></Pop>)}{(!narrow || low) && isStage(at) && <Vary />}{at === 'studio' && <Panels />}</>
  // The mix is about all of them: each has its name on its own strip there.
  if (at === 'mix' && !low) return null
  return <section className="who" aria-label={`Sound of instrument ${LETTERS[s.focus]}`}>
    <div className="who-name"><Before {...s} /><button type="button" className="sound-name" title="Choose a sound" onClick={() => { const list = document.getElementById('find'); if (state().mode === 'studio' && list) { list.focus(); return } chooseSound() }}><span className="sr">Choose a sound. Now: </span><b key={s.name}>{s.name}</b><small>{s.state}</small></button><After {...s} /></div>
    <div className="who-keep">{low ? <Pop label="More about the sound" head={s.name} wide icon={<DotsThreeVertical size={20} />}>{more}</Pop> : more}</div>
    {narrow && !low && (at === 'cables' || isStage(at)) && <button type="button" className="word-key to-cables" aria-current={at === 'cables' ? 'page' : undefined} onClick={() => goPlace('cables')}><i aria-hidden="true" />Cables</button>}
    {!plate && at === 'play' && <Word className="to-3d" onClick={() => setUi({ look: true })}><Cube size={18} />3D</Word>}
    {at !== 'play' && !narrow && <Knobs small at={at} />}{at === 'play' && plate && <View />}
  </section>
}

/* ---- the front edge: the machine, and the keys, pads or steps */
export function Machine() {
  const recording = useStore((s) => s.recording), narrow = useNarrow()
  return <section className="machine" aria-label="Transport" data-sound={useAudio()}>
    <div className="window glass"><Meter /><Tempo /></div><Beat />
    <div className="caps"><Go /><button type="button" className={recording ? 'rec on' : 'rec'} aria-pressed={recording} aria-label="Record notes" title={recording ? 'End the recording, the music goes on (Shift R)' : 'Record notes (Shift R)'} onClick={() => void record()}><Record size={20} weight="fill" /></button>{!narrow && <Pop label="Recording"><Takes /></Pop>}</div>
  </section>
}
/** One row of the open pattern under the fingers: a beat can be written while the filter is open. */
function Sixteen() {
  const part = useStore((s) => s.project.parts[s.focus]), pat = part.patterns[part.active], kit = isKit(part), box = useRef<HTMLDivElement>(null)
  const there = [...new Set(pat.notes.map((n) => n.pitch))].sort((a, b) => a - b), choice = kit ? Array.from({ length: 12 }, (_, i) => 60 + i) : there.length ? there : [60], [want, setWant] = useState(choice[0]), pitch = choice.includes(want) ? want : choice[0], [page, setPage] = useState(0), pages = Math.ceil(pat.length / 16), p = Math.min(page, pages - 1)
  const name = (n: number) => (kit ? DRUMS[n % 12] : noteName(n)), on = new Set(pat.notes.filter((n) => n.pitch === pitch).map((n) => cellOf(n.start, pat.length)))
  useEffect(() => host.onTele(() => { const at = host.tele[TELE.playing] > 0 ? Math.floor(Math.max(0, host.tele[TELE.pos]) % pat.length) - p * 16 : -1; for (const [i, b] of [...box.current!.children].entries()) b.toggleAttribute('data-now', i === at) }), [pat.length, p])
  return <div className="sixteen">
    <div className="six-of"><Field label="Row">{(id) => <select id={id} value={pitch} onChange={(e) => setWant(Number(e.target.value))}>{choice.map((n) => <option key={n} value={n}>{name(n)}</option>)}</select>}</Field>{pages > 1 && <Word aria-label={`Steps ${p * 16 + 1} to ${p * 16 + 16}. Press for the next`} onClick={() => setPage((p + 1) % pages)}>{p + 1} of {pages}</Word>}</div>
    <div className="six-keys" ref={box} role="group" aria-label={`Steps of ${name(pitch)}`}>{Array.from({ length: 16 }, (_, i) => p * 16 + i).map((k) => <button key={k} type="button" disabled={k >= pat.length} aria-pressed={on.has(k)} aria-label={`Step ${k + 1}`} onClick={() => { endGesture(); toggleStepOf(k, pitch); endGesture() }}><span>{(k % 16) + 1}</span></button>)}</div>
  </div>
}
export function Edge() {
  const surface = useUi((u) => u.surface), octave = useStore((s) => s.octave), hold = useStore((s) => s.hold), chord = useStore((s) => s.chord), voicing = useStore((s) => s.voicing), own = useStore((s) => s.own), lock = useStore((s) => s.lock), narrow = useNarrow(), coarse = useCoarse(), typing = useUi((u) => u.typing), shown = useShown(), from = Math.max(0, Math.min(108, 48 + octave * 12))
  const chords = <>
    <Field label="Chord">{(id) => <select id={id} value={chord} onChange={(e) => setState({ chord: e.target.value as ChordId })}>{Object.entries(CHORDS).map(([k, c]) => <option key={k} value={k}>{c.name}</option>)}{own && <option value="own">Remembered</option>}</select>}</Field>
    <Field label="Voicing">{(id) => <select id={id} disabled={chord === 'off'} value={voicing} onChange={(e) => setState({ voicing: e.target.value as VoicingId })}>{Object.entries(VOICINGS).map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select>}</Field>
    <button type="button" onClick={() => rememberChord()}>Remember the chord I hold</button>
    <p className="help">{chord === 'off' ? 'Choose a chord first to lay out its notes. ' : ''}To teach every key a chord of your own, press Hold, play it, and press Remember.</p>
    <KeyAndScale />
    <button type="button" aria-pressed={lock} title="Moves every note to the nearest one in the key" onClick={() => setState({ lock: !lock })}>Stay in key</button>
  </>
  const at = usePlace(), low = useLow(), short = useShort(), phone = usePhone(), tight = useBars(), kept = useUi((u) => u.shut[at]), shut = kept ?? (at !== 'play' && (low || short || (phone && (tight || /^(mix|song|notes)$/.test(at)))))
  return <section className={`edge as-${surface}${shut ? ' folded' : ''}`} aria-label="Playing">
    <div className="lip">
      <div className="lip-as seg" role="group" aria-label="Play with">{(['keys', 'pads', 'steps'] as const).map((k) => <button key={k} type="button" aria-pressed={surface === k && !shut} title={surface === k && !shut ? 'Press again to fold it away' : undefined} onClick={() => setUi({ surface: k, shut: { ...useUi.getState().shut, [at]: surface === k && !shut } })}>{k}</button>)}</div>
      <div className="octaves" role="group" aria-label="Octave"><button type="button" className="word-key" aria-label="Octave down" disabled={octave <= OCTAVES.min} onClick={() => shiftOctave(-1)}>−</button><button type="button" className="word-key range" title="All keys, on the whole screen" onClick={() => setUi({ allKeys: true })}><span className="sr">All keys. Now </span>{surface === 'pads' || narrow ? noteName(surface === 'pads' ? from : shown.from) : `${noteName(shown.from)}–${noteName(shown.from + shown.count - 1)}`}<ArrowsOutSimple size={14} /></button><button type="button" className="word-key" aria-label="Octave up" disabled={octave >= OCTAVES.max} onClick={() => shiftOctave(1)}>+</button></div>
      <Word on={hold} title="Notes stay down until the next press" onClick={() => setHold(!hold)}>Hold</Word>
      <Arp />
      <Pop label="Chord, key and scale" text={chord === 'off' ? 'Chord' : chord === 'own' ? 'Remembered' : CHORDS[chord].name}>{chords}{narrow && <Wheels />}</Pop>
      {!coarse && !narrow && <button type="button" className="word-key" aria-pressed={typing} aria-label="Play with the letter keys" title="Play with the letters of the computer keyboard" onClick={() => setUi({ typing: !typing })}><Keyboard size={18} /></button>}
    </div>
    {!shut && <div className="played">{!narrow && surface !== 'steps' && <StandingWheels />}{surface === 'pads' ? <Pads from={from} /> : surface === 'steps' ? <Sixteen /> : <Keys />}</div>}
  </section>
}
