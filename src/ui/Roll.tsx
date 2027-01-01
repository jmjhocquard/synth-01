import type * as React from 'react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { METERS, type Note, REPEATS, strikeGap } from '../dsp/score.ts'
import { DRUMS, isKit } from '../music/kit.ts'
import { type Clip, type Interval, LONGEST, clip, doubled, euclid, inverted, lastPlace, loosened, onGrid, pitchRoom, placed, reversed, rhythm, shiftRoom, shifted, tied, transposed, varied } from '../music/phrase.ts'
import { SCALES, inScale, isScale, noteName, noteSpoken } from '../music/theory.ts'
import { MAX_NOTES } from '../project/schema.ts'
import { clamp } from '../spec/values.ts'
import { noteOff, noteOn, onKeys, playedHere, struck } from '../state/engine.ts'
import { addNote, addNotes, changeNotes, editPattern, endGesture, notify, openPlace, pattern, removeNotes, say, setState, state, useStore } from '../state/store.ts'
import { KeyAndScale } from './Perform.tsx'
import { Field, Pop, Slide } from './parts.tsx'
import { landOn, setUi, useCoarse, useNarrow, usePhone, useUi } from './ui.ts'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CaretDown, MagnifyingGlassMinus, MagnifyingGlassPlus, SelectionPlus, Trash, X } from './signs.tsx'

export const usePart = () => useStore((s) => s.project.parts[s.focus])
/** The notes being edited, shared by the step grid, the piano roll and the tools between them. */
export const useSel = create<{ ids: ReadonlySet<number>; copy: Clip | null; at: number }>()(() => ({ ids: new Set(), copy: null, at: 0 }))
export const select = (ids: Iterable<number>) => useSel.setState({ ids: new Set(ids) })
/** What the foot under the notes changes. */
type Foot = 'note' | 'phrase' | 'rhythm' | 'vary' | 'feel'
/** How one works in the editors just now. `several`: each press adds a note to the selection or takes it out. `half`: the second eight of a page of steps, where only eight fit. */
export const useBench = create<{ several: boolean; foot: Foot; open: boolean; half: number }>()(() => ({ several: false, foot: 'note', open: false, half: 0 }))
let previewed = 0
export function hear(pitch: number, velocity = 0.7) {
  if (state().playing || host.state !== 'running') return
  const id = `edit:${++previewed}`
  noteOn(id, pitch, velocity)
  setTimeout(() => noteOff(id), 180)
}
/** The pattern the chosen part is playing and the place in it. Mirrors the kernel, including song mode, where a part can rest. */
export function nowPlaying(): { pattern: number; at: number } | null {
  const f = host.tele, s = state(), p = s.project.parts[s.focus]
  if (!s.playing || f[TELE.countIn] > 0) return null
  const pos = host.position(s.project.tempo)
  if (s.project.mode === 'pattern') return { pattern: p.active, at: pos % p.patterns[p.active].length }
  let at = 0
  for (const sc of s.project.scenes) {
    if (pos < at + sc.steps) {
      const pattern = sc.patterns[s.focus], len = p.patterns[pattern]?.length
      return len ? { pattern, at: (pos - at) % len } : null
    }
    at += sc.steps
  }
  return null
}
/** Place in the pattern on the screen, or -1 while another one plays. */
export function patternHead(): number {
  const now = nowPlaying(), s = state()
  return now?.pattern === s.project.parts[s.focus].active ? now.at : -1
}
/** Moves a line across an editor without re-rendering it. */
export function useHead(ref: React.RefObject<HTMLElement | null>, len: number) {
  useEffect(() => host.onTele(() => {
    const el = ref.current
    if (!el) return
    const p = patternHead()
    el.style.opacity = p < 0 ? '0' : '1'
    el.style.left = `${(p / len) * 100}%`
  }), [ref, len])
}

/**
 * Whether an editor may move by itself now: while music plays, and not under a hand. A mouse over it, a finger or a key keeps it still for as long as
 * it is there and four seconds more.
 */
export function useFollow(ref: React.RefObject<HTMLElement | null>, go: (at: number) => void) {
  const on = useUi((u) => u.follow), then = useRef(go)
  then.current = go
  useEffect(() => {
    const el = ref.current
    if (!on || !el) return
    let until = 0, down = false
    const rest = () => { until = performance.now() + 4000 }, press = () => { down = true; rest() }, lift = () => { if (down) { down = false; rest() } }
    for (const t of ['wheel', 'keydown', 'pointermove', 'touchmove']) el.addEventListener(t, rest, { passive: true })
    el.addEventListener('pointerdown', press)
    for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, lift)
    const off = host.onTele(() => {
      if (down || performance.now() < until || !state().playing) return
      const at = patternHead()
      if (at >= 0) then.current(at)
    })
    return () => {
      off()
      for (const t of ['wheel', 'keydown', 'pointermove', 'touchmove']) el.removeEventListener(t, rest)
      el.removeEventListener('pointerdown', press)
      for (const t of ['pointerup', 'pointercancel']) window.removeEventListener(t, lift)
    }
  }, [on, ref])
}
export function FollowButton() {
  const on = useUi((u) => u.follow)
  return <button type="button" className="word-key" aria-pressed={on} title="Shows the part of the pattern that plays. It waits while you work in it" onClick={() => setUi({ follow: !on })}>Follow</button>
}

/** Rows kept on screen for each pattern, so writing or clearing a step never takes a row away. */
const kept = new Map<string, Set<number>>()
/** The first rows of an empty pattern: first, third and fifth of the key of the project, near the middle of the keyboard. */
function chordOf({ key, scale }: { key: number; scale: string }) {
  const steps = isScale(scale) && scale !== 'chromatic' ? SCALES[scale].steps : [0, 4, 7], root = 60 + (key > 6 ? key - 12 : key)
  return steps.length > 4 ? [0, 2, 4].map((i) => root + steps[i]) : [root, root + (steps[1] ?? 4), root + (steps.at(-1) ?? 7)]
}
export function keepOf(p: ReturnType<typeof usePart>) {
  const kit = isKit(p), place = `${openPlace(state())}:${kit}`
  let keep = kept.get(place)
  if (!keep) kept.set(place, keep = new Set(kit ? [70, 66, 63, 62, 60] : p.patterns[p.active].notes.length ? [] : chordOf(state().project)))
  return keep
}
/** What a pattern had stays as rows when it is emptied. */
export const keepRows = (p: ReturnType<typeof usePart>) => { for (const n of p.patterns[p.active].notes) keepOf(p).add(n.pitch) }

/** Pixels per step, from a whole pattern at a glance to single ticks. */
const ZOOMS = [10, 17, 28, 44, 64]
/** One bar per note, as tall as the note is loud. A mouse draws across them; a finger taps, so that it can still scroll. */
function Velocities({ len, notes, ids }: { len: number; notes: readonly Note[]; ids: ReadonlySet<number> }) {
  const zoom = useUi((u) => u.zoom), box = useRef<HTMLDivElement>(null), draw = useRef<{ x: number; v: number } | null>(null), tap = useRef<{ x: number; y: number } | null>(null)
  const at = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * len, v: clamp(1 - (e.clientY - r.top) / r.height, 0.05, 1) } }
  const set = (e: React.PointerEvent) => {
    const { x, v: velocity } = at(e)
    const was = draw.current, inside = notes.filter((n) => n.start < len), to = new Map<number, number>()
    if (was) draw.current = { x, v: velocity }
    const near = inside.reduce<Note | null>((b, n) => (Math.abs(n.start + 0.25 - x) < Math.abs((b?.start ?? 1e9) + 0.25 - x) ? n : b), null)
    // Of notes that begin together, only the chosen ones move, if any are.
    const stack = (start: number, v: number) => { const all = inside.filter((n) => Math.abs(n.start - start) < 0.01), some = all.filter((n) => ids.has(n.id)); for (const n of some.length ? some : all) to.set(n.id, v) }
    // A quick stroke passes over notes between two places the pointer tells of.
    if (was && was.x !== x) for (const n of inside) { const f = (n.start + 0.25 - was.x) / (x - was.x); if (f > 0 && f < 1) stack(n.start, was.v + (velocity - was.v) * f) }
    if (near && Math.abs(near.start + 0.25 - x) <= 0.75) stack(near.start, velocity)
    if (to.size) changeNotes(new Set(to.keys()), (n) => ({ ...n, velocity: to.get(n.id)! }), 'vel')
  }
  // The slider named Velocity below the grid does the same for the keyboard and for screen readers.
  return <div className="vel" ref={box} aria-hidden="true" style={{ minWidth: len * ZOOMS[zoom] }}
    onPointerDown={(e) => { if (e.button) return; endGesture(); if (e.pointerType === 'touch') { tap.current = { x: e.clientX, y: e.clientY }; return } e.currentTarget.setPointerCapture(e.pointerId); set(e); draw.current = at(e) }}
    onPointerMove={(e) => { if (draw.current) set(e) }}
    onPointerUp={(e) => { if (tap.current && Math.hypot(e.clientX - tap.current.x, e.clientY - tap.current.y) < 8) set(e); tap.current = null; draw.current = null; endGesture() }}
    onPointerCancel={() => { tap.current = null; draw.current = null; endGesture() }}>
    {notes.filter((n) => n.start < len).map((n) => <i key={n.id} className={ids.has(n.id) ? 'sel' : n.accent ? 'acc' : ''} style={{ left: `${(n.start / len) * 100}%`, height: `${n.velocity * 100}%` }} />)}
  </div>
}
export function copy() {
  const c = clip(pattern().notes.filter((n) => useSel.getState().ids.has(n.id)))
  if (!c) return
  useSel.setState({ copy: c })
  say(`Copied ${c.notes.length} ${c.notes.length === 1 ? 'note' : 'notes'}`)
}
/** Puts the copy down at the cursor, in whichever pattern or part is open, and moves on by its length. */
export function paste() {
  const { copy: c, at: wanted } = useSel.getState(), len = pattern().length, at = Math.min(wanted, lastPlace(len, Math.min(1, useUi.getState().quantize || 0.25)))
  if (!c) return
  const fit = placed(c, at, len), ids = addNotes(fit)
  if (!fit.length) return notify('info', `Nothing of the copy fits after step ${Math.floor(at) + 1}.`)
  if (!ids.length) return
  select(ids)
  useSel.setState({ at: (at + c.span) % len })
  say(`Pasted ${ids.length} at step ${at + 1}${fit.length < c.notes.length ? `, ${c.notes.length - fit.length} did not fit` : ''}`)
}

/** What the tools of the foot would change now, in a few words. */
function useTarget() {
  const p = usePart(), pat = p.patterns[p.active], sel = useSel((s) => s.ids), kit = isKit(p), chosen = pat.notes.filter((n) => sel.has(n.id)), one = chosen[0]
  return { chosen, name: !one ? '' : chosen.length > 1 ? `${chosen.length} notes` : kit && one.pitch >= 60 && one.pitch < 72 ? DRUMS[one.pitch % 12] : noteName(one.pitch), place: one && chosen.length === 1 ? `step ${Math.round((one.start + 1) * 100) / 100}` : '' }
}
/** Everything one note can be. It stands under the editor, so a note can be pressed and changed at once. */
function NoteEdit() {
  const p = usePart(), pat = p.patterns[p.active], sel = useSel((s) => s.ids), quant = useUi((u) => u.quantize), len = pat.length, unit = quant || 0.25, { chosen, name: called } = useTarget(), one = chosen[0]
  const set = (k: string, f: (n: Note) => Note) => changeNotes(sel, f, k)
  // Moved as a group from where they stand, so chords and rhythms keep their shape at the ends.
  const lift = (v: number) => { const by = pitchRoom(chosen.map((n) => n.pitch), v - one.pitch); set('pitch', (n) => ({ ...n, pitch: n.pitch + by })) }
  const slide = (v: number) => { const by = shiftRoom(chosen.map((n) => n.start), v - one.start, len); set('start', (n) => ({ ...n, start: n.start + by })) }
  const times = one?.repeat ?? 1, coarse = useCoarse(), kit = isKit(p), rows = useUi((u) => u.section) === 'steps'
  return <div className={one ? 'note-edit' : 'note-edit none'} role="group" aria-label="Selected notes">
    {one ? <>
      <Slide label="Pitch" value={one.pitch} min={0} max={127} step={1} text={chosen.length === 1 ? called : kit && one.pitch >= 60 && one.pitch < 72 ? DRUMS[one.pitch % 12] : noteName(one.pitch)} onChange={lift} />
      <Slide label="Start" value={one.start} min={0} max={Math.max(unit, lastPlace(len, unit))} step={unit} text={`step ${Math.round((one.start + 1) * 100) / 100}`} onChange={slide} />
      <Slide label="Length" value={Math.min(16, one.length)} min={0.1} max={16} step={0.05} text={`${Number(one.length.toFixed(2))} steps`} onChange={(length) => set('len', (n) => ({ ...n, length }))} />
      <Slide label="Velocity" value={one.velocity} min={0.05} max={1} step={0.01} text={`${Math.round(one.velocity * 127)}`} onChange={(velocity) => set('vel', (n) => ({ ...n, velocity }))} />
      <Slide label="Chance" value={one.probability} min={0} max={1} step={0.05} text={`${Math.round(one.probability * 100)}%`} onChange={(probability) => set('prob', (n) => ({ ...n, probability }))} />
      <Slide label="Repeats" value={times} min={1} max={REPEATS} step={1} text={times === 1 ? 'Once' : `${times} times`} onChange={(v) => set('rep', ({ repeat: _, ...n }) => (v > 1 ? { ...n, repeat: v } : n))} />
      <div className="row">
        <button type="button" className="word-key" aria-pressed={one.accent} onClick={() => { endGesture(); set('', (n) => ({ ...n, accent: !one.accent })) }}>Accent</button>
        <button type="button" className="icon" aria-label="Delete" title="Delete (Delete)" onClick={() => { say(`Deleted ${chosen.length} ${chosen.length === 1 ? 'note' : 'notes'}`); removeNotes(sel); select([]); (document.querySelector<SVGElement>('#main [role="application"]') ?? document.querySelector<HTMLElement>('#main .step[tabindex="0"], #main .step'))?.focus({ preventScroll: true }) }}><Trash size={18} /></button>
      </div>
    </> : <p>{rows ? 'Press a step to write a note, then change it here.' : 'Press in the grid to write a note, then change it here.'} {coarse ? 'With Select several you choose more than one.' : `Drag across empty ${rows ? 'steps' : 'space in the roll'} to select several.`}</p>}
  </div>
}
/** Changes to the selected notes, or to the whole pattern when nothing is selected. */
function PhraseTools() {
  const p = usePart(), pat = p.patterns[p.active], sel = useSel((s) => s.ids), held = useSel((s) => s.copy), at = useSel((s) => s.at), quant = useUi((u) => u.quantize)
  const key = useStore((s) => s.project.key), raw = useStore((s) => s.project.scale), scale = isScale(raw) ? raw : 'chromatic', [unit, setUnit] = useState<Interval>('semitone')
  const inside = pat.notes.filter((n) => n.start < pat.length), chosen = inside.filter((n) => sel.has(n.id)), ids = new Set((chosen.length ? chosen : inside).map((n) => n.id)), none = !ids.size
  const apply = (key: string, f: (n: readonly Note[]) => Note[] | null, no = '') => {
    const next = f(pat.notes)
    if (!next) return say(no)
    if (!key) endGesture()
    editPattern(key, (x) => ({ ...x, notes: next }))
  }
  const by = (d: number) => apply('trans', (n) => transposed(n, ids, d, unit, key, scale), 'That is as far as notes go')
  const move = (d: number) => apply('shift', (n) => shifted(n, ids, d * (quant || 1), pat.length))
  const twice = () => {
    const next = doubled(pat, MAX_NOTES)
    if (!next) return say(pat.length > LONGEST / 2 ? 'A pattern has at most 64 steps' : `A pattern holds ${MAX_NOTES} notes`)
    endGesture()
    editPattern('', () => next)
    say(`Pattern is now ${next.length} steps`)
  }
  return <div className="phrase" role="group" aria-label={chosen.length ? 'Change the selected notes' : 'Change the whole pattern'}>
    <div className="tied"><span aria-hidden="true">Pitch</span>
      <button type="button" className="icon" aria-label="Lower" title="Lower" disabled={none} onClick={() => by(-1)}><ArrowDown size={18} /></button>
      <button type="button" className="icon" aria-label="Higher" title="Higher" disabled={none} onClick={() => by(1)}><ArrowUp size={18} /></button>
      <select aria-label="Move notes by" value={unit} onChange={(e) => setUnit(e.target.value as Interval)}><option value="semitone">Semitone</option><option value="scale">Scale step</option><option value="octave">Octave</option></select>
    </div>
    <div className="tied"><span aria-hidden="true">Time</span>
      <button type="button" className="icon" aria-label="Earlier" title="Earlier" disabled={none} onClick={() => move(-1)}><ArrowLeft size={18} /></button>
      <button type="button" className="icon" aria-label="Later" title="Later" disabled={none} onClick={() => move(1)}><ArrowRight size={18} /></button>
    </div>
    <div className="tied">
      <button type="button" className="word-key" disabled={none} title="Hold each note until the next. Voices in Legato mode slide between them." onClick={() => { apply('', (n) => tied(n, ids, pat.length)); say('Tied to the next note') }}>Tie</button>
      <button type="button" className="word-key" disabled={none} onClick={() => { apply('', (n) => reversed(n, ids, pat.length)); say('Reversed') }}>Reverse</button>
      <button type="button" className="word-key" disabled={none || isKit(p)} title="Upside down between the highest and the lowest note" onClick={() => { apply('', (n) => inverted(n, ids, key, scale)); say('Turned upside down') }}>Invert</button>
    </div>
    <div className="tied">
      <button type="button" className="word-key" disabled={!inside.length || pat.length * 2 > LONGEST} onClick={twice}>Double length</button>
    </div>
    <div className="tied">
      <button type="button" className="word-key" disabled={!chosen.length} onClick={copy}>Copy</button>
      <button type="button" className="word-key" disabled={!held} onClick={paste}>Paste{held ? ` at ${Math.min(at, pat.length - 1) + 1}` : ''}</button>
    </div>
  </div>
}

/** Rhythms, variations and feel. Everything here can be repeated by its number and taken back with Undo. It stays in the page while another word of the foot is open, so that a variation can be gone on with. */
function Ideas({ face }: { face: Foot }) {
  const p = usePart(), pat = p.patterns[p.active], sel = useSel((s) => s.ids), kit = isKit(p), key = useStore((s) => s.project.key), raw = useStore((s) => s.project.scale), scale = isScale(raw) ? raw : 'chromatic'
  const [hits, setHits] = useState(5), [cycle, setCycle] = useState(16), [turn, setTurn] = useState(0), [row, setRow] = useState(-1), [much, setMuch] = useState(0.4), [feel, setFeel] = useState(0.4)
  const inside = pat.notes.filter((n) => n.start < pat.length), some = inside.filter((n) => sel.has(n.id)), ids = new Set((some.length ? some : inside).map((n) => n.id))
  const rows = kit ? Array.from({ length: 12 }, (_, i) => 60 + i) : [...new Set([...inside.map((n) => n.pitch), ...Array.from({ length: 37 }, (_, i) => 36 + i).filter((n) => inScale(n, key, scale))])].sort((a, b) => a - b)
  const pitch = rows.includes(row) ? row : inside.length ? Math.min(...inside.map((n) => n.pitch)) : kit ? 60 : 48 + key, on = euclid(Math.min(hits, cycle), cycle, turn)
  // Variations are always made from what the player wrote, not from the last variation.
  const base = useRef<{ kind: string; from: readonly Note[]; to: readonly Note[]; ids: ReadonlySet<number>; seed: number }>({ kind: '', from: [], to: [], ids: new Set(), seed: 0 }), [seed, setSeed] = useState(0)
  const make = (kind: 'vary' | 'feel', amount: number, by: number) => {
    const b = base.current, again = b.kind === kind && b.to === pat.notes, from = again ? b.from : pat.notes, own = again ? b.ids : ids, next = Math.max(1, (again ? b.seed : 0) + by)
    const to = kind === 'vary' ? varied(from, own, amount, next, key, scale, kit) : loosened(from, own, amount, next, pat.length)
    base.current = { kind, from, to, ids: own, seed: next }
    if (by) endGesture()
    editPattern(kind, (x) => ({ ...x, notes: to }))
    setSeed(next)
    say(kind === 'vary' ? `Variation ${next}` : 'Loosened')
  }
  const live = (kind: string) => base.current.kind === kind && base.current.to === pat.notes
  return face === 'rhythm' ? <section className="ideas" aria-label="Rhythm">
      <Field label="Plays">{(id) => <select id={id} value={pitch} onChange={(e) => setRow(Number(e.target.value))}>{rows.map((n) => <option key={n} value={n}>{kit ? DRUMS[n % 12] : noteName(n)}</option>)}</select>}</Field>
      <Slide label="Hits" value={Math.min(hits, cycle)} min={1} max={cycle} step={1} text={`${Math.min(hits, cycle)} in ${cycle}`} onChange={setHits} />
      <Slide label="Steps" value={cycle} min={3} max={16} step={1} text={`${cycle}`} onChange={(v) => { setCycle(v); setTurn(Math.min(turn, v - 1)) }} />
      <Slide label="Begin later" value={turn} min={0} max={cycle - 1} step={1} text={`${turn}`} onChange={setTurn} />
      <p className="beads" aria-hidden="true">{on.map((x, i) => <i key={i} className={x ? 'on' : ''} />)}</p>
      <button type="button" className="word-key" onClick={() => { const made = rhythm(pat, pitch, Math.min(hits, cycle), cycle, turn); if (made.notes.length > MAX_NOTES) return notify('error', `A pattern holds ${MAX_NOTES} notes.`); endGesture(); editPattern('', () => made); say(`${kit ? DRUMS[pitch % 12] : noteSpoken(pitch)}: ${Math.min(hits, cycle)} hits in ${cycle} steps`) }}>Write this row</button>
    </section>
    : face === 'vary' ? <section className="ideas" aria-label="Variation">
      <Slide label="Share that may change" value={much} min={0.05} max={1} step={0.05} text={`${Math.round(much * 100)}%`} onChange={(v) => { setMuch(v); if (live('vary')) make('vary', v, 0) }} />
      <button type="button" disabled={!ids.size} onClick={() => make('vary', much, 1)}>{live('vary') ? 'Another' : 'Make one'}</button>
      <button type="button" className="word-key" disabled={!live('vary') || seed < 2} onClick={() => make('vary', much, -1)}>The one before</button>
      <p className="help">{live('vary') ? `This is number ${seed}. ` : ''}Notes on the beat always stay{kit ? '' : ', and pitches stay in the key'}.</p>
    </section>
    : face === 'feel' ? <section className="ideas" aria-label="Feel">
      <Slide label="How loose" value={feel} min={0} max={1} step={0.05} text={`${Math.round(feel * 100)}%`} onChange={(v) => { setFeel(v); if (live('feel')) make('feel', v, 0) }} />
      <button type="button" className="word-key" disabled={!ids.size} onClick={() => make('feel', feel, 1)}>Loosen</button>
      <p className="help">Moves timing by a quarter of a step at most, and loudness a little. Quantize straightens it again.</p>
    </section> : null
}
const FEET: readonly [Foot, string][] = [['note', 'Note'], ['phrase', 'Phrase'], ['rhythm', 'Rhythm'], ['vary', 'Variation'], ['feel', 'Feel']]
/** Under the notes: what can be done to them, one thing at a time and always in the same place. On a phone it is folded to one line until it is asked for. */
export function NoteFoot({ tools }: { /** Signs that stand here where there is no room for them above. */ tools?: ReactNode }) {
  const { foot, open } = useBench(), phone = usePhone(), { chosen, name, place } = useTarget(), shown = !phone || open
  const words = chosen.length ? <><b>{name}</b>{place && <span>{place}</span>}</> : <b>{phone && !open ? 'Edit' : 'Whole pattern'}</b>
  return <section className={shown ? 'note-foot' : 'note-foot folded'} aria-label="Change notes">
    <div className="foot-line">
      {shown ? <div className="foot-words seg" role="group" aria-label="What to change">{FEET.map(([id, text]) => <button key={id} type="button" aria-pressed={id === foot} onClick={() => useBench.setState({ foot: id })}>{text}</button>)}</div>
        : <button type="button" className="word-key foot-open" aria-expanded={false} onClick={(e) => { useBench.setState({ open: true }); landOn(e, '.foot-words [aria-pressed="true"]') }}>{chosen.length ? <><span className="sr">Edit </span>{words}</> : words}<CaretDown size={14} weight="bold" /></button>}
      {!phone && (foot !== 'note' || chosen.length > 0) && <p className="foot-of">{words}</p>}
      {!(phone && open) && tools}
      {phone && open && <button type="button" className="icon" aria-label="Close editing" title="Close" onClick={(e) => { useBench.setState({ open: false }); landOn(e, '.foot-open') }}><X size={20} /></button>}
    </div>
    {/* The variations stay in the page, so that one can look at a note and go on with them. */}
    <div className="foot-tray" hidden={!shown}>{foot === 'note' ? <NoteEdit /> : foot === 'phrase' ? <PhraseTools /> : null}<Ideas face={foot} /></div>
  </section>
}
/** Writes what is played at the cursor, a chord at a time, and moves on when the last key is up. */
function useStepInput() {
  const on = useStore((s) => s.stepIn)
  useEffect(() => {
    if (!on) return
    let was: ReadonlySet<number> = new Set(), wrote = false
    const off = onKeys((_, all) => {
      // With a keyboard split over instruments, only what the open one plays is written.
      const played = new Set([...all].filter((n) => playedHere(n))), s = state(), len = pattern().length, unit = useUi.getState().quantize || 1, at = Math.min(useSel.getState().at, lastPlace(len, Math.min(1, unit)))
      if (s.playing) { was = played; return }
      if (!was.size && played.size) endGesture()
      for (const pitch of played) if (!was.has(pitch) && !pattern().notes.some((n) => n.pitch === pitch && Math.abs(n.start - at) < 0.01)) { if (addNote({ start: at, pitch, length: unit * 0.95, velocity: struck(pitch) }, 'step') > 0) wrote = true }
      if (!played.size && wrote) { wrote = false; endGesture(); const next = at + unit; useSel.setState({ at: next >= len - 0.01 ? 0 : next }); say(`Step ${Math.floor(useSel.getState().at) + 1}`) }
      was = played
    })
    return () => { off(); endGesture() }
  }, [on])
  useEffect(() => () => setState({ stepIn: false }), [])
  return on
}

const LOW = 0, HIGH = 127
/** How high the line with the bars and the line with the velocities are. They lie over the upper and the lower edge. */
const RULER = 20
const GRIDS = [[4, '1/4'], [2, '1/8'], [4 / 3, '1/8 triplet'], [1, '1/16'], [2 / 3, '1/16 triplet'], [0.5, '1/32'], [0, 'Free']] as const
/** The signs beside the notes: how fine the grid is, several notes at once, and how near one looks. */
export function RollTools({ grid }: { grid?: boolean }) {
  const several = useBench((b) => b.several), zoom = useUi((u) => u.zoom)
  return <div className="roll-tools">
    {grid && <GridChoice />}
    <button type="button" className="icon" aria-label="Select several" aria-pressed={several} title="Select several: each note you press joins the selection or leaves it, and a drag over empty space selects what it covers" onClick={() => useBench.setState({ several: !several })}><SelectionPlus size={20} /></button>
    <div className="zoom" role="group" aria-label="Zoom">
      <button type="button" className="icon" aria-label="Zoom out" title="Zoom out" disabled={zoom === 0} onClick={() => setUi({ zoom: zoom - 1 })}><MagnifyingGlassMinus size={20} /></button>
      <button type="button" className="icon" aria-label="Zoom in" title="Zoom in" disabled={zoom === ZOOMS.length - 1} onClick={() => setUi({ zoom: zoom + 1 })}><MagnifyingGlassPlus size={20} /></button>
    </div>
  </div>
}
function GridChoice() {
  const quant = useUi((u) => u.quantize)
  return <Field label="Grid">{(id) => <select id={id} value={quant} onChange={(e) => useUi.setState({ quantize: Number(e.target.value) })}>{GRIDS.map(([v, name]) => <option key={name} value={v}>{name}</option>)}</select>}</Field>
}
/** What is set once and then left alone, behind one word. */
export function MoreTools({ roll }: { roll?: boolean }) {
  const p = usePart(), pat = p.patterns[p.active], len = pat.length, sel = useSel((s) => s.ids), quant = useUi((u) => u.quantize), stepping = useStore((s) => s.stepIn), narrow = useNarrow()
  return <Pop label="Tools" text="Tools"><div className="tool-sheet">
    {roll && <>{narrow && <GridChoice />}
      <button type="button" className="word-key" disabled={!pat.notes.length || !quant} title="Moves notes to the nearest line of the grid" onClick={() => { const own = pat.notes.filter((n) => n.start < len), some = own.filter((n) => sel.has(n.id)); endGesture(); changeNotes(new Set((some.length ? some : own).map((n) => n.id)), (n) => ({ ...n, start: onGrid(n.start, quant || 0.25, len) }), '') }}>Quantize</button>
      <button type="button" className="word-key" aria-pressed={stepping} title="While nothing plays, every key you press is written at the cursor, which then moves on by one grid step" onClick={() => setState({ stepIn: !stepping })}>Step input</button></>}
    <FollowButton />
    <KeyAndScale />
  </div></Pop>
}
/** While keys are written step by step, this says so and holds what it needs. */
export function StepInput() {
  const on = useStore((s) => s.stepIn), at = useSel((s) => s.at), quant = useUi((u) => u.quantize), len = useStore((s) => s.project.parts[s.focus].patterns[s.project.parts[s.focus].active].length)
  if (!on) return null
  const cur = Math.min(at, lastPlace(len, Math.min(1, quant || 0.25)))
  return <div className="stepping"><p><i className="lamp bad" aria-hidden="true" />Play keys: step {Math.floor(cur) + 1}</p><button type="button" className="word-key" onClick={() => { const next = cur + (quant || 1); useSel.setState({ at: next >= len - 0.01 ? 0 : next }) }}>Rest</button><button type="button" className="word-key" onClick={() => setState({ stepIn: false })}>End</button></div>
}
type Grab = { kind: 'move' | 'size' | 'box'; x: number; y: number; from: Note[]; step: number; pitch: number; moved: boolean; where: string }
/** The pattern on screen. A drag that began in another one must not go on in this one. */
const place = () => openPlace(state())
export function PianoRoll() {
  const p = usePart(), pat = p.patterns[p.active], quant = useUi((u) => u.quantize)
  const key = useStore((s) => s.project.key), raw = useStore((s) => s.project.scale), scale = isScale(raw) ? raw : 'chromatic', kit = isKit(p)
  const sel = useSel((x) => x.ids), setSel = (ids: ReadonlySet<number>) => select(ids), stepping = useStepInput(), here = useSel((x) => x.at), [spot, setSpot] = useState(60), [box, setBox] = useState<[number, number, number, number] | null>(null)
  const grab = useRef<Grab | null>(null), svg = useRef<SVGSVGElement>(null), head = useRef<HTMLDivElement>(null), scroller = useRef<HTMLDivElement>(null)
  useHead(head, pat.length)
  // Rows are taller where a finger has to hit them.
  const [ROW] = useState(() => (matchMedia('(pointer: coarse)').matches ? 24 : 14)), zoom = useUi((u) => u.zoom), [band] = useState(() => (matchMedia('(max-height: 800px)').matches ? 44 : 58))
  // While a phone shows the values of a note, loudness is one of them and its band makes room.
  const phone = usePhone(), open = useBench((b) => b.open), bare = phone && open, FOOT = bare ? 0 : band
  const H = (HIGH - LOW + 1) * ROW, len = pat.length, unit = quant || 0.25, several = useBench((b) => b.several)
  const which = useStore(openPlace), meter = METERS[useStore((s) => s.project.meter ?? '4/4')]
  // biome-ignore lint/correctness/useExhaustiveDependencies: centre once per pattern, not after every note
  useEffect(() => {
    const ns = pat.notes.map((n) => n.pitch), mid = ns.length ? (Math.min(...ns) + Math.max(...ns)) / 2 : 62, el = scroller.current
    if (el) el.scrollTop = (HIGH - mid) * ROW - (el.clientHeight - RULER - FOOT) / 2
  }, [which])
  // A pattern may have become shorter than where the cursor stood.
  const end = lastPlace(len, Math.min(1, unit)), cur = { step: Math.min(here, end), pitch: spot }
  const setCur = (c: { step: number; pitch: number }) => { setSpot(c.pitch); useSel.setState({ at: c.step }) }
  const chosen = pat.notes.filter((n) => sel.has(n.id)), one = chosen[0]
  const at = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect()
    return { step: ((e.clientX - r.left) / r.width) * len, pitch: HIGH - Math.floor((e.clientY - r.top) / ROW) }
  }
  /** Each press adds a note to the selection or takes it out, and a drag over empty space selects what it covers, also with a finger. */
  const many = useRef(false), out = useRef(-1)
  many.current = several
  useEffect(() => () => useBench.setState({ several: false }), [])
  const snapTo = (v: number) => (quant ? Math.round(v / quant) * quant : v)
  const down = (e: React.PointerEvent) => {
    if (e.button) return
    const q = at(e), el = (e.target as Element).closest<SVGElement>('[data-id]'), n = el && pat.notes.find((x) => x.id === Number(el.dataset.id))
    svg.current!.setPointerCapture(e.pointerId)
    svg.current!.focus({ preventScroll: true })
    endGesture()
    if (n) {
      const next = sel.has(n.id) ? sel : e.shiftKey || several ? new Set([...sel, n.id]) : new Set([n.id])
      out.current = several && sel.has(n.id) ? n.id : -1
      setSel(next)
      const edge = (e.target as Element).classList.contains('grip')
      grab.current = { kind: edge ? 'size' : 'move', x: q.step, y: q.pitch, from: pat.notes.filter((x) => next.has(x.id)), step: q.step, pitch: q.pitch, moved: false, where: place() }
      setCur({ step: Math.floor(n.start), pitch: n.pitch })
      hear(n.pitch, n.velocity)
    } else grab.current = { kind: 'box', x: q.step, y: q.pitch, from: [], step: q.step, pitch: q.pitch, moved: false, where: place() }
  }
  const drag = (e: React.PointerEvent) => {
    const g = grab.current
    if (!g) return
    if (g.where !== place()) { grab.current = null; setBox(null); return }
    const q = at(e), dx = q.step - g.x, dy = q.pitch - g.y
    if (Math.abs(dx) * (svg.current!.clientWidth / len) > 4 || dy) g.moved = true
    if (!g.moved) return
    if (g.kind === 'box') return setBox([Math.min(g.x, q.step), Math.min(g.y, q.pitch), Math.max(g.x, q.step), Math.max(g.y, q.pitch)])
    const was = new Map(g.from.map((n) => [n.id, n])), want = snapTo(dx), room = shiftRoom(g.from.map((n) => n.start), want, len), dp = pitchRoom(g.from.map((n) => n.pitch), dy)
    // Held back by the right edge, the notes stop on the grid.
    const ds = quant && room < want ? Math.floor(room / quant + 1e-6) * quant : room
    changeNotes(new Set(was.keys()), (n) => {
      const o = was.get(n.id)!
      return g.kind === 'size' ? { ...n, length: Math.min(64, Math.max(unit / 2, o.length + snapTo(dx))) }
        : { ...n, start: o.start + ds, pitch: o.pitch + dp }
    }, 'roll')
  }
  const up = (e: React.PointerEvent) => {
    const g = grab.current
    grab.current = null
    endGesture()
    if (!g || g.where !== place()) return setBox(null)
    if (g.kind !== 'box' && !g.moved && out.current >= 0) setSel(new Set([...sel].filter((id) => id !== out.current)))
    if (g.kind === 'box') {
      if (box) setSel(new Set([...(several ? sel : []), ...pat.notes.filter((n) => n.start < Math.min(len, box[2]) && n.start + n.length > box[0] && n.pitch >= box[1] && n.pitch <= box[3]).map((n) => n.id)]))
      else if (several) { /* A press beside the notes changes nothing: that would lose the whole selection. */ }
      else if (sel.size > 1 && !e.shiftKey) setSel(new Set())
      else {
        const start = quant ? Math.floor(g.step / quant) * quant : g.step
        const id = addNote({ start, pitch: g.pitch, length: (quant || 1) * 0.95 })
        if (id > 0) { setSel(new Set([id])); setCur({ step: Math.floor(start), pitch: g.pitch }); hear(g.pitch) }
      }
      setBox(null)
    }
  }
  const describe = (step: number, pitch: number) => {
    const n = pattern().notes.find((x) => x.pitch === pitch && x.start < step + 1 && x.start + x.length > step)
    say(`${noteSpoken(pitch)}, step ${step + 1}, ${n ? 'note' : 'empty'}`)
  }
  /** Brings a step into view. `lead`: how far from the left edge it then stands, as a share of what is visible. */
  const across = (step: number, lead: number) => {
    const el = scroller.current, grid = el?.querySelector<HTMLElement>('.roll-grid'), keys = el?.querySelector<HTMLElement>('.roll-keys')?.offsetWidth ?? 0
    if (!el || !grid) return
    const one = grid.offsetWidth / len, x = step * one, view = el.clientWidth - keys
    if (x < el.scrollLeft || x + Math.min(one, view / 2) > el.scrollLeft + view) el.scrollLeft = Math.max(0, x - view * lead)
  }
  useFollow(scroller, (at) => across(at, 0.05))
  const show = (pitch: number, step: number) => {
    across(step, 0.3)
    const el = scroller.current, y = (HIGH - pitch) * ROW
    if (el && (y < el.scrollTop || y > el.scrollTop + el.clientHeight - RULER - FOOT - ROW)) el.scrollTop = y - (el.clientHeight - RULER - FOOT) / 2
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the display has become smaller
  useEffect(() => { if (bare && one) show(one.pitch, one.start) }, [bare])
  // A finger on a note moves the note; anywhere else it scrolls. Only a cancelled touchstart does that in every browser.
  useEffect(() => {
    const el = svg.current!, f = (e: TouchEvent) => { if (many.current || (e.target as Element).closest('[data-id]')) e.preventDefault() }
    el.addEventListener('touchstart', f, { passive: false })
    return () => el.removeEventListener('touchstart', f)
  }, [])
  const keyed = (e: React.KeyboardEvent) => {
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]
    if (arrow) {
      e.preventDefault()
      if (one && e.shiftKey) {
        const k = one.id
        // The group stops at an edge as a whole, so its rhythm and its chords survive.
        const right = shiftRoom(chosen.map((n) => n.start), arrow[0] * unit, len), up = pitchRoom(chosen.map((n) => n.pitch), arrow[1])
        changeNotes(sel, (n) => ({ ...n, start: n.start + right, pitch: n.pitch + up }), 'roll')
        const n = pattern().notes.find((x) => x.id === k)!
        setCur({ step: Math.floor(n.start), pitch: n.pitch })
        show(n.pitch, n.start)
        return say(`${chosen.length > 1 ? `${chosen.length} notes, first at ` : ''}${noteSpoken(n.pitch)}, step ${Math.round((n.start + 1) * 100) / 100}`)
      }
      const step = Math.max(0, Math.min(end, cur.step + arrow[0])), pitch = Math.max(LOW, Math.min(HIGH, cur.pitch + arrow[1]))
      setCur({ step, pitch })
      describe(step, pitch)
      return show(pitch, step)
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      const n = pat.notes.find((x) => x.pitch === cur.pitch && x.start < cur.step + 1 && x.start + x.length > cur.step)
      if (n) { setSel(new Set([n.id])); say(`Selected ${noteSpoken(n.pitch)}`) } else { const id = addNote({ start: cur.step, pitch: cur.pitch, length: 0.95 }); if (id > 0) { setSel(new Set([id])); hear(cur.pitch); say(`Added ${noteSpoken(cur.pitch)}`) } }
    } else if ((e.ctrlKey || e.metaKey) && ['c', 'x', 'v'].includes(e.key.toLowerCase())) {
      const k = e.key.toLowerCase()
      if (k === 'v' ? !useSel.getState().copy : !chosen.length) return
      e.preventDefault()
      if (k === 'v') paste()
      else { copy(); if (k === 'x') { removeNotes(sel); select([]) } }
    } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (chosen.length) { say(`Deleted ${chosen.length}`); removeNotes(sel); setSel(new Set()) } }
    else if (e.key === 'Escape') { if (sel.size) { e.preventDefault(); e.stopPropagation(); setSel(new Set()) } }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); const all = pat.notes.filter((n) => n.start < len); setSel(new Set(all.map((n) => n.id))); say(`${all.length} selected`) }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && chosen.length) {
      e.preventDefault()
      const by = clip(chosen)!.span, fit = chosen.filter((n) => n.start + by < len), ids = addNotes(fit.map(({ id: _, ...n }) => ({ ...n, start: n.start + by })))
      if (!fit.length) return notify('info', 'The copy would begin after the end of the pattern.')
      if (ids.length) { setSel(new Set(ids)); say(`Duplicated ${ids.length}${ids.length < chosen.length ? `, ${chosen.length - ids.length} did not fit` : ''}`) }
    }
  }
  return <section className="roll-part" aria-labelledby="roll-h">
    <h2 id="roll-h" className="sr">Piano roll</h2>
    <div className={bare ? 'roll glass bare' : 'roll glass'} ref={scroller} style={{ '--h': `${H}px`, '--row': `${ROW}px`, '--ruler': `${RULER}px`, '--foot': `${FOOT}px` } as React.CSSProperties}>
      <div className="roll-corner" aria-hidden="true" />
      <div className="roll-bars" aria-hidden="true" style={{ minWidth: len * ZOOMS[zoom] }}>{Array.from({ length: Math.ceil(len / meter.bar) }, (_, i) => <span key={i} style={{ left: `${((i * meter.bar) / len) * 100}%` }}>{i + 1}</span>)}</div>
      <div className="roll-keys" aria-hidden="true">{Array.from({ length: HIGH - LOW + 1 }, (_, i) => HIGH - i).map((n) => <div key={n} className={[1, 3, 6, 8, 10].includes(n % 12) ? 'b' : ''}>{kit && n >= 60 && n < 72 ? DRUMS[n % 12] : n % 12 === 0 ? noteName(n) : ''}</div>)}</div>
      <div className="roll-grid" style={{ minWidth: len * ZOOMS[zoom] }}>
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the editor is one composite widget */}
        <svg ref={svg} style={several ? { touchAction: 'none' } : undefined} width="100%" height={H} viewBox={`0 0 ${len} ${HIGH - LOW + 1}`} preserveAspectRatio="none" tabIndex={0} role="application"
          aria-label="Piano roll. Arrow keys move the cursor, Enter adds or selects a note, Shift with arrows moves it, Delete removes it, Control C and V copy and paste."
          onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={() => { grab.current = null; setBox(null); endGesture() }} onKeyDown={keyed}>
          {Array.from({ length: HIGH - LOW + 1 }, (_, i) => HIGH - i).map((n) => <rect key={n} x={0} y={HIGH - n} width={len} height={1} className={`rr${inScale(n, key, scale) ? ' in' : ''}${(n - key + 120) % 12 === 0 ? ' root' : ''}`} />)}
          {Array.from({ length: len + 1 }, (_, i) => <line key={i} x1={i} x2={i} y1={0} y2={HIGH - LOW + 1} className={i % meter.bar === 0 ? 'l1' : i % meter.beat === 0 ? 'l2' : 'l3'} vectorEffect="non-scaling-stroke" />)}
          {stepping && <rect x={cur.step} y={0} width={quant || 1} height={HIGH - LOW + 1} className="here" />}
          <rect x={cur.step} y={HIGH - cur.pitch} width={1} height={1} className="cur" vectorEffect="non-scaling-stroke" />
          {pat.notes.filter((n) => n.pitch >= LOW && n.pitch <= HIGH && n.start < len).map((n) => <g key={n.id} data-id={n.id}>
            <rect x={n.start} y={HIGH - n.pitch + 0.06} width={Math.min(n.length, len - n.start)} height={0.88} className={`nt${sel.has(n.id) ? ' sel' : ''}${n.accent ? ' acc' : ''}`} style={{ opacity: 0.45 + n.velocity * 0.55 }} vectorEffect="non-scaling-stroke" />
            {n.accent && <rect x={n.start} y={HIGH - n.pitch + 0.06} width={Math.min(0.28, n.length * 0.5)} height={0.88} className="tip" />}
            {(n.repeat ?? 1) > 1 && Array.from({ length: n.repeat! - 1 }, (_, i) => n.start + (i + 1) * strikeGap(n)).filter((x) => x < len).map((x) => <line key={x} x1={x} x2={x} y1={HIGH - n.pitch} y2={HIGH - n.pitch + 1} className="strike" vectorEffect="non-scaling-stroke" />)}
            <rect x={n.start + Math.max(n.length * 0.6, n.length - 0.35)} y={HIGH - n.pitch} width={Math.min(0.45, n.length * 0.4)} height={1} className="grip" />
          </g>)}
          {box && <rect x={box[0]} y={HIGH - box[3]} width={box[2] - box[0]} height={box[3] - box[1] + 1} className="lasso" vectorEffect="non-scaling-stroke" />}
        </svg>
        <div className="head" ref={head} aria-hidden="true" />
      </div>
      {!pat.notes.length && <p className="roll-none">No notes yet. Press in the grid to write one.</p>}
      <div className="vel-name" aria-hidden="true">Velocity</div>
      <Velocities len={len} notes={pat.notes} ids={sel} />
    </div>
  </section>
}
