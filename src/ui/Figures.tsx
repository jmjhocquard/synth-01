import { CaretDown } from '@phosphor-icons/react/dist/csr/CaretDown'
import { Play } from '@phosphor-icons/react/dist/csr/Play'
import { Stop } from '@phosphor-icons/react/dist/csr/Stop'
import { useId, useState } from 'react'
import { type Figure, PHRASES, RHYTHMS, ROLES, type Role, isRhythm } from '../content/phrasebook.ts'
import { presetById } from '../content/presets.ts'
import { NOTE_NAMES, SCALES, isScale } from '../music/theory.ts'
import { mustParam } from '../spec/instrument.ts'
import { stopPreview } from '../state/engine.ts'
import { useStore } from '../state/store.ts'
import { type Fit, type How, fitting, hearFigure, isFree, isKit, place } from './bring.ts'
import { NotePicture } from './Drawing.tsx'
import { originOf, useOrigin, useOwn } from './library.ts'
import { Target, intoView, reveal, useEndWithout, useQuietEnd } from './Places.tsx'
import { Field } from './parts.tsx'
import { landOn, openDialog, setUi, useNarrow } from './ui.ts'

export const barsOf = (steps: number) => (steps % 16 ? `${steps} steps` : steps === 16 ? '1 bar' : `${steps / 16} bars`)
const keyOf = (key: number, scale: string) => `${NOTE_NAMES[key]} ${isScale(scale) ? SCALES[scale].name.toLowerCase() : ''}`.trim()
/** What would happen to the music besides the notes that arrive. */
function effects(f: Figure, how: How, to: Fit, was: { tempo: number; key: number; scale: string; length: number; swing: number; lanes: readonly string[]; sound: string; changed: boolean; kit: boolean; bring: boolean; others: boolean }): string[] {
  const out: string[] = [], drums = isRhythm(f)
  if (to.fresh) out.push(`Your song has no notes yet, so it takes over ${f.tempo} BPM${drums ? '' : ` and ${keyOf(f.key, f.scale)}`}.`)
  else {
    if (f.tempo !== was.tempo) out.push(`It plays at your tempo of ${was.tempo} BPM. It was written for ${f.tempo}.`)
    if ((f.swing ?? 0.5) !== was.swing) out.push(`It plays with your swing of ${Math.round(was.swing * 100)}%. It was written ${f.swing && f.swing !== 0.5 ? `for ${Math.round(f.swing * 100)}%` : 'without any, which is 50%'}.`)
    if (to.by) out.push(`It moves ${Math.abs(to.by)} ${Math.abs(to.by) === 1 ? 'semitone' : 'semitones'} ${to.by > 0 ? 'up' : 'down'}, to the key of your song, ${NOTE_NAMES[was.key]}.`)
    if (to.inKey < 0.85) out.push(`${Math.round((1 - to.inKey) * 100)}% of its notes lie outside ${keyOf(was.key, was.scale)}.`)
  }
  if (how === 'add' && to.pattern.length > was.length) out.push(`Added, pattern ${to.at + 1} grows to ${barsOf(to.pattern.length)}, and what is in it repeats.`)
  if (how === 'add' && to.pattern.length % f.pattern.length) out.push(`Added, its last round is cut short: ${barsOf(f.pattern.length)} do not divide ${barsOf(to.pattern.length)}.`)
  if (how === 'add' && to.dropped) out.push(`Added, it leaves out ${to.dropped === 1 ? 'one note that is' : `${to.dropped} notes that are`} there already.`)
  const left = how === 'add' ? f.pattern.lanes.filter((l) => was.lanes.includes(l.param)).map((l) => mustParam(l.param).name) : []
  if (left.length) out.push(`Added, it leaves out its ${left.join(' and ')} lane, because this pattern has one.`)
  if (drums && !was.kit && !was.bring) out.push(`${was.sound} is not a drum kit, so the drums would be heard as notes. Bring the sound, or choose another instrument.`)
  const s = presetById.get(f.sound)!.name
  if (was.bring && s !== was.sound) out.push(`${s} takes the place of ${was.sound}${was.changed ? ' and what you changed in it' : ''}${was.others ? ', also for whatever else this instrument plays' : ''}.`)
  return out
}
function One({ f, open, onOpen }: { f: Figure; open: boolean; onOpen: () => void }) {
  const id = useId(), playing = useStore((s) => s.previewing), on = playing === `figure:${f.id}`, s = presetById.get(f.sound)!, drums = isRhythm(f)
  useEndWithout(`figure:${f.id}`)
  return <li className={open ? 'open' : ''} ref={open ? intoView : undefined}>
    <button type="button" className={on ? 'icon hear on' : 'icon hear'} aria-pressed={on} aria-label={on ? `Stop ${f.name}` : `Hear ${f.name}`} title={on ? 'Stop' : `Hear it with ${s.name}`} onClick={() => hearFigure(f)}>{on ? <Stop size={16} weight="fill" /> : <Play size={16} weight="fill" />}</button>
    <button type="button" className="pick" aria-expanded={open} aria-controls={open ? id : undefined} onClick={onOpen}>
      <NotePicture pattern={f.pattern} drums={drums} />
      <span className="pick-text"><b>{f.name}</b><small>{f.genre}, {ROLES[f.role].name.toLowerCase()}</small><small>{f.tempo} BPM{drums ? '' : `, ${keyOf(f.key, f.scale)}`}, {barsOf(f.pattern.length)}</small></span>
      <CaretDown size={16} className="turn" />
    </button>
    {open && <div id={id} className="pick-more"><Choice f={f} /></div>}
  </li>
}
/** What a figure is, what choosing it does to the open project, and the ways to choose it. */
function Choice({ f }: { f: Figure }) {
  const project = useStore((s) => s.project), focus = useStore((s) => s.focus), playing = useStore((s) => s.previewing), rows = useOwn((s) => s.rows), p = project.parts[focus], now = p.patterns[p.active], drums = isRhythm(f), kit = isKit(p.params), s = presetById.get(f.sound)!
  // A part that has music keeps its sound unless asked. Drums need drums.
  const { changed } = useOrigin(), [asked, ask] = useState<{ part: number; on: boolean } | null>(null), others = p.patterns.some((q) => q.notes.length > 0), bring = asked?.part === focus ? asked.on : drums ? !kit : !others && !changed, id = useId()
  const free = isFree(now), here = fitting(f, free ? 'new' : 'add', project, focus), next = fitting(f, 'new', project, focus), family = originOf(p.name, rows)?.category, suits = ROLES[f.role].suits as readonly string[]
  useEndWithout(`figure:${f.id}:mine`)
  const take = (how: How) => { stopPreview(); if (!place(f, how, bring)) return; openDialog(null); setUi({ section: 'steps' }); reveal('sequence', 'steps', { page: 0 }) }
  const mine = playing === `figure:${f.id}:mine`, notes = typeof here === 'string' ? [here] : effects(f, free ? 'new' : 'add', here, { tempo: project.tempo, key: project.key, scale: project.scale, length: now.length, swing: project.swing, lanes: now.lanes.map((l) => l.param), sound: p.name, changed, kit, bring, others })
  return <>
    <p>{f.about}</p>
    <dl className="pick-facts"><div><dt>Suits</dt><dd>{suits.join(', ')}{!drums && family && suits.includes(family) ? `. ${p.name} is one` : ''}</dd></div><div><dt>Written for</dt><dd>{s.name}</dd></div>{f.swing && f.swing !== 0.5 ? <div><dt>Swing</dt><dd>{Math.round(f.swing * 100)}%</dd></div> : null}{f.pattern.lanes.length > 0 && <div><dt>Lane</dt><dd>{f.pattern.lanes.map((l) => mustParam(l.param).name).join(', ')}. It moves once it is in a pattern, not when you hear it here.</dd></div>}</dl>
    <div className="toggle bring"><label htmlFor={id}>Bring its sound too</label><input id={id} type="checkbox" role="switch" checked={bring} onChange={(e) => ask({ part: focus, on: e.target.checked })} /></div>
    {notes.length > 0 && <ul className="effects">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}
    <div className="row">
      {free ? typeof next !== 'string' && <button type="button" className="primary" onClick={() => take('new')}>Write into pattern {next.at + 1}</button> : <>
        <button type="button" className="primary" onClick={() => take('add')}>Add to pattern {p.active + 1}</button>
        <button type="button" onClick={() => take('replace')}>Replace pattern {p.active + 1}</button>
        {typeof next !== 'string' && <button type="button" onClick={() => take('new')}>Put into pattern {next.at + 1}, empty</button>}</>}
      {!(drums && !kit) && <button type="button" aria-pressed={mine} onClick={() => hearFigure(f, true)}>{mine ? <Stop size={16} weight="fill" /> : <Play size={16} weight="fill" />} {mine ? 'Stop' : `Hear with ${p.name}`}</button>}
    </div>
  </>
}
/** One line on what is open now, so that adding and replacing mean something. */
function Now() {
  const p = useStore((s) => s.project.parts[s.focus]), q = p.patterns[p.active]
  return <p className="now-open">Open in this instrument: pattern {p.active + 1}, {barsOf(q.length)}, {q.notes.length ? `${q.notes.length} ${q.notes.length === 1 ? 'note' : 'notes'}` : 'empty'}.</p>
}
function Figures({ all, roles, what }: { all: readonly Figure[]; roles: readonly Role[]; what: string }) {
  const [role, setRole] = useState<Role | ''>(''), [genre, setGenre] = useState(''), [open, setOpen] = useState(''), narrow = useNarrow(), genres = [...new Set(all.map((f) => f.genre))].sort()
  const found = all.filter((f) => (!role || f.role === role) && (!genre || f.genre === genre))
  useQuietEnd()
  return <>
    <Target /><Now />
    <div className="sift">
      <div className="seg wrap" role="group" aria-label="Kind">{(['', ...roles] as const).map((r) => <button key={r} type="button" className="small" aria-pressed={r === role} onClick={() => setRole(r)}>{r ? (r === 'melody' ? 'Melodies' : r === 'chords' ? 'Chords' : `${ROLES[r].name}s`) : 'All'}</button>)}</div>
      <Field label="Genre">{(id) => <select id={id} value={genre} onChange={(e) => setGenre(e.target.value)}><option value="">All</option>{genres.map((g) => <option key={g}>{g}</option>)}</select>}</Field>
      <span role="status">{found.length} {found.length === 1 ? what.replace(/s$/, '') : what}</span>
    </div>
    {found.length ? <ul className={narrow ? 'offers one-row' : 'offers'} aria-label={what}>{found.map((f) => <One key={f.id} f={f} open={open === f.id} onOpen={() => setOpen(open === f.id ? '' : f.id)} />)}</ul> : <p className="help">Nothing fits both choices. <button type="button" className="small" onClick={(e) => { landOn(e, '.sift .seg button'); setRole(''); setGenre('') }}>Show all</button></p>}
  </>
}
export const Phrases = () => <Figures all={PHRASES} roles={['bass', 'chords', 'melody', 'arpeggio']} what="phrases" />
export const Rhythms = () => <Figures all={RHYTHMS} roles={['beat', 'fill']} what="rhythms" />
