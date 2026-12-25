import { Check } from '@phosphor-icons/react/dist/csr/Check'
import { Play } from '@phosphor-icons/react/dist/csr/Play'
import { Stop } from '@phosphor-icons/react/dist/csr/Stop'
import { X } from '@phosphor-icons/react/dist/csr/X'
import { useEffect, useMemo, useState } from 'react'
import { DEMOS, DEMO_LICENCE, songFacts } from '../content/demos.ts'
import { LESSONS, type Lesson } from '../content/lessons.ts'
import { FIGURES } from '../content/phrasebook.ts'
import { presetById } from '../content/presets.ts'
import { NOTE_NAMES, SCALES } from '../music/theory.ts'
import { cleanParams, newProject } from '../project/schema.ts'
import { PARAMS } from '../spec/instrument.ts'
import { stop, stopPreview } from '../state/engine.ts'
import { openProject, part as current, setState, state, useStore } from '../state/store.ts'
import { hearFigure, takeFigure } from './library.ts'
import { away } from './Menu.tsx'
import { Dialog, Field } from './parts.tsx'
import { landOn, openDialog, setUi, useNarrow, useUi } from './ui.ts'

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

function Songs() {
  const songs = useMemo(() => DEMOS.map((d) => ({ ...d, ...songFacts(d.build()) })), []), open = useStore((s) => s.project.name)
  return <>
    <p className="help">A song opens as a project of its own. Yours stays under Projects. Every note and every knob in it is yours to change.</p>
    <ul className="songs">{songs.map((d) => <li key={d.id}>
      <button type="button" className="card" aria-pressed={d.name === open} onClick={() => void away(() => { openProject(d.build(), null); openDialog(null) })}><b>{d.name}</b><small>{d.style}</small><span>{d.about}</span></button>
      <dl><div><dt>Tempo</dt><dd>{d.tempo} BPM</dd></div><div><dt>Key</dt><dd>{d.key}</dd></div><div><dt>Length</dt><dd>{clock(d.seconds)}</dd></div></dl>
      <p><b>Try</b> {d.look}</p>
      <p className="help">{[...new Set(d.sounds)].join(', ')}.{d.after ? ` After ${d.after}.` : ''}</p>
    </li>)}</ul>
    <p className="help">All songs were written or arranged for SYNTH-01 and may be used and changed under {DEMO_LICENCE}.</p>
  </>
}
function Phrases() {
  const [genre, setGenre] = useState(''), [sound, setSound] = useState(() => !current().patterns.some((p) => p.notes.length)), focus = useStore((s) => s.focus), playing = useStore((s) => s.previewing), narrow = useNarrow(), genres = [...new Set(FIGURES.map((f) => f.genre))]
  useEffect(() => stopPreview, [])
  const take = (f: (typeof FIGURES)[number]) => { stopPreview(); if (!takeFigure(f, sound)) return; openDialog(null); setUi({ section: 'steps' }); setState({ mode: 'sequence', page: 0 }) }
  return <>
    <p className="help">A phrase is written into the open pattern of part {'ABCD'[focus]}, or into its next empty one, and moves to the key of your song. Nothing you wrote is replaced.{sound ? ` The sound of part ${'ABCD'[focus]} changes to the one the phrase was made for.` : ''}</p>
    <div className="bar">{narrow ? <Field label="Genre">{(id) => <select id={id} value={genre} onChange={(e) => setGenre(e.target.value)}><option value="">All</option>{genres.map((g) => <option key={g}>{g}</option>)}</select>}</Field> : <div className="shelves" role="group" aria-label="Genre">{['', ...genres].map((g) => <button key={g} type="button" className="small" aria-pressed={g === genre} onClick={() => setGenre(g)}>{g || 'All'}</button>)}</div>}
      <div className="toggle"><label htmlFor="withsound">Bring its sound too</label><input id="withsound" type="checkbox" role="switch" checked={sound} onChange={(e) => setSound(e.target.checked)} /></div></div>
    <ul className="phrases">{FIGURES.filter((f) => !genre || f.genre === genre).map((f) => { const on = playing === `figure:${f.id}`; return <li key={f.id}>
      <button type="button" className={on ? 'icon hear on' : 'icon hear'} aria-pressed={on} aria-label={on ? `Stop ${f.name}` : `Hear ${f.name}`} onClick={() => hearFigure(f)}>{on ? <Stop size={16} weight="fill" /> : <Play size={16} weight="fill" />}</button>
      <div><b>{f.name}</b> <small>{f.genre}</small><span>{f.about}</span><span>{f.tempo} BPM{f.scale === 'chromatic' ? '' : `, ${NOTE_NAMES[f.key]} ${SCALES[f.scale].name.toLowerCase()}`}, {presetById.get(f.sound)!.name}</span></div>
      <button type="button" aria-label={`Use ${f.name}`} onClick={() => take(f)}>Use</button>
    </li> })}</ul>
  </>
}
function begin(l: Lesson) {
  const p = newProject(l.name), x = p.parts[0]
  Object.assign(p, { tempo: l.tempo, notes: 'A lesson for SYNTH-01. CC BY 4.0.' })
  p.parts[0] = { ...x, name: l.name, params: cleanParams(l.params), patterns: [l.pattern] }
  openProject(p, null)
  setState({ mode: l.steps[0].view })
  setUi({ lesson: { id: l.id, step: 0, loads: state().loads }, dialog: null })
}
const Lessons = () => <>
  <p className="help">Build a sound yourself in a few minutes. A phrase plays along, and each step says what to turn and notices when you have done it.</p>
  <ul className="list">{LESSONS.map((l) => <li key={l.id}><button type="button" className="card" onClick={() => void away(() => begin(l))}><b>{l.name}</b><small>{l.steps.length} steps</small><span>{l.about}</span></button></li>)}</ul>
</>
const PAGES = { songs: ['Songs', Songs], phrases: ['Phrases', Phrases], lessons: ['Lessons', Lessons] } as const
export function Explore() {
  const at = useUi((u) => u.explore), Page = PAGES[at][1]
  return <Dialog title="Songs, phrases and lessons" wide>
    <div className="seg pages" role="group" aria-label="Page">{Object.entries(PAGES).map(([k, [name]]) => <button key={k} type="button" aria-pressed={k === at} onClick={() => setUi({ explore: k as typeof at })}>{name}</button>)}</div>
    <Page />
  </Dialog>
}

/** The lesson being followed: one step at a time, above whatever view it needs. */
export function LessonBar() {
  const at = useUi((u) => u.lesson), loads = useStore((s) => s.loads), lesson = at && at.loads === loads ? LESSONS.find((l) => l.id === at.id) : undefined, step = lesson?.steps[at!.step]
  const part = useStore((s) => s.project.parts[0]), mode = useStore((s) => s.mode), held = useStore((s) => s.pending), done = !!step?.done?.(part)
  // The control the step is about is marked where it stands, whichever view shows it.
  useEffect(() => {
    if (!step?.at) return
    // Of a cable, first the end to take it from, then the one to put it in.
    const at = step.from && held !== step.from && !done ? `out:${step.from}` : `in:${step.at}`, find = `[data-param="${step.at}"], [data-port="${at}"]`, mark = () => { for (const el of document.querySelectorAll(`#main :is(${find})`)) el.classList.add('pointed') }
    const t = setTimeout(() => { mark(); document.querySelector('#main .pointed')?.scrollIntoView({ block: 'center', inline: 'center' }) }, 60), w = new MutationObserver(mark)
    w.observe(document.getElementById('main')!, { childList: true, subtree: true })
    return () => { clearTimeout(t); w.disconnect(); for (const el of document.querySelectorAll('.pointed')) el.classList.remove('pointed') }
  }, [step, held, done])
  if (!lesson || !step) return null
  const go = (i: number) => {
    const next = lesson.steps[i], p = PARAMS.find((x) => x.id === next.at)
    setUi({ lesson: { ...at!, step: i } })
    setState({ mode: next.view, ...(p ? { module: p.module } : {}) })
  }
  const last = at!.step === lesson.steps.length - 1, close = () => { stop(); setUi({ lesson: null }) }
  return <section className="lesson" aria-label={`Lesson: ${lesson.name}`}>
    <p role="status"><b>{at!.step + 1} of {lesson.steps.length}</b> {step.text}{done && <span className="well"><Check size={18} weight="bold" /> Done</span>}</p>
    <div className="row">
      {mode !== step.view && <button type="button" onClick={() => setState({ mode: step.view })}>Show me</button>}
      <button type="button" disabled={at!.step === 0} onClick={() => go(at!.step - 1)}>Back</button>
      <button type="button" className={done || !step.done ? 'primary' : ''} onClick={(e) => { if (!last) return go(at!.step + 1); close(); landOn(e, '#main') }}>{last ? 'Finish' : 'Next'}</button>
      <button type="button" className="icon" aria-label="Leave the lesson" title="Leave the lesson. The sound stays." onClick={(e) => { close(); landOn(e, '#main') }}><X size={18} /></button>
    </div>
  </section>
}
