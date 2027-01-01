import type * as React from 'react'
import { useEffect, useRef } from 'react'
import { LESSONS, type Lesson } from '../content/lessons.ts'
import { cleanParams, newProject } from '../project/schema.ts'
import { PARAMS } from '../spec/instrument.ts'
import { stop } from '../state/engine.ts'
import { openProject, state, useStore } from '../state/store.ts'
import { Browser } from './Browser.tsx'
import { NotePicture } from './Drawing.tsx'
import { Phrases, Rhythms } from './Figures.tsx'
import { letter } from './library.ts'
import { away } from './Menu.tsx'
import { Motion } from './Motion.tsx'
import { Dialog } from './parts.tsx'
import { PLACES, type Place, Places, Target, placeOf } from './Places.tsx'
import { New, Projects, Songs } from './Projects.tsx'
import { Samples } from './samples/Samples.tsx'
import { isNarrow, landOn, setUi, useUi } from './ui.ts'
import { goTo } from './work.ts'
import { Check, X } from './signs.tsx'

function begin(l: Lesson) {
  const p = newProject(l.name), x = p.parts[0]
  Object.assign(p, { tempo: l.tempo, notes: 'A lesson for SYNTH-01. CC BY 4.0.' })
  p.parts[0] = { ...x, name: l.name, params: cleanParams(l.params), patterns: [l.pattern] }
  openProject(p, null)
  goTo(l.steps[0].view, l.steps[0].module ? { module: l.steps[0].module } : {})
  setUi({ lesson: { id: l.id, step: 0, loads: state().loads }, dialog: null })
}
const Lessons = () => <>
  <p>Build a sound yourself in a few minutes. A phrase plays along once you press Play, and each step says what to turn and notices when you have done it.</p>
  <ul className="lines lessons">{LESSONS.map((l) => <li key={l.id}><button type="button" className="line" onClick={() => void away(() => begin(l))}><NotePicture pattern={l.pattern} /><span className="lesson-text"><b>{l.name}</b><span>{l.about}</span></span><small>{l.steps.length} steps</small></button></li>)}</ul>
</>
/** What choosing something here does to the music, in one line. */
const LINES: Record<Place, (part: string) => string> = {
  sounds: (p) => `A sound changes how instrument ${p} is heard, never its notes.`,
  samples: (p) => `Recordings on this device. Instrument ${p} can play one of them over the keyboard, or several as a kit. Its notes stay as they are.`,
  phrases: (p) => `A phrase writes notes into instrument ${p}: a melody, chords or a bass line. You choose where, and Undo takes it back.`,
  rhythms: (p) => `A rhythm writes drums into instrument ${p}. You choose where, and Undo takes it back.`,
  motion: (p) => `A movement makes instrument ${p} change by itself. Its notes stay as they are, and Undo takes it back.`,
  songs: () => 'A song opens as a project of its own. What you changed in the open one is saved first and stays under Projects.',
  projects: () => 'Opening a project puts it in place of the one that is open, which is saved first.',
  new: () => 'A new project starts without a note. What you changed in the open one is saved first and stays under Projects.',
  lessons: () => 'A lesson opens a project of its own. What you changed in the open one is saved first and stays under Projects.',
}
const PAGES: Record<Place, () => React.ReactNode> = { sounds: () => <><Target /><Browser inside /></>, samples: Samples, phrases: Phrases, rhythms: Rhythms, motion: Motion, songs: Songs, projects: Projects, new: New, lessons: Lessons }
/** The library: every place in one dialog. On a wide screen the sounds are also a panel of their own. */
export function Library() {
  const at = useUi((u) => placeOf(u.dialog, u.explore)), focus = useStore((s) => s.focus), Page = PAGES[at], part = letter(focus), page = useRef<HTMLDivElement>(null), first = useRef(true)
  // Another place starts at its top, whatever was scrolled in the last one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the place changes
  useEffect(() => { if (first.current) { first.current = false; return } for (const e of [page.current, page.current?.closest('dialog')]) e?.scrollTo(0, 0) }, [at])
  return <Dialog title={at === 'new' ? 'New project' : PLACES[at].here ? `${PLACES[at].name} for instrument ${part}` : PLACES[at].name} wide>
    <div className="lib">
      <Places at={at} label="Library" />
      <div className="lib-page" ref={page} key={at}><p className="lib-line">{LINES[at](part)}</p><Page /></div>
    </div>
  </Dialog>
}

/** The lesson being followed: one step at a time, above whatever view it needs. */
export function LessonBar() {
  const at = useUi((u) => u.lesson), loads = useStore((s) => s.loads), lesson = at && at.loads === loads ? LESSONS.find((l) => l.id === at.id) : undefined, step = lesson?.steps[at!.step]
  const part = useStore((s) => s.project.parts[0]), mode = useStore((s) => s.mode), held = useStore((s) => s.pending), playing = useStore((s) => s.playing), done = !!step?.done?.(part) || (!!step?.play && playing)
  // The control the step is about is marked where it stands, whichever view shows it.
  useEffect(() => {
    if (!step?.at) return
    // Of a cable, first the end to take it from, then the one to put it in.
    const at = step.from && held !== step.from && !done ? `out:${step.from}` : `in:${step.at}`, find = `[data-param="${step.at}"], [data-port="${at}"]`, mark = () => { for (const el of document.querySelectorAll(`#main :is(${find})`)) el.classList.add('pointed') }
    const t = setTimeout(() => { mark(); document.querySelector('#main .pointed')?.scrollIntoView({ block: isNarrow() ? 'nearest' : 'center', inline: 'center' }) }, 60), w = new MutationObserver(mark)
    w.observe(document.getElementById('main')!, { childList: true, subtree: true })
    return () => { clearTimeout(t); w.disconnect(); for (const el of document.querySelectorAll('.pointed')) el.classList.remove('pointed') }
  }, [step, held, done])
  const toPlay = !!step?.play && !playing
  // biome-ignore lint/correctness/useExhaustiveDependencies: another view can have another Play button
  useEffect(() => {
    if (!toPlay) return
    const all = document.querySelectorAll('.go')
    for (const b of all) b.classList.add('pointed')
    return () => { for (const b of all) b.classList.remove('pointed') }
  }, [toPlay, mode])
  if (!lesson || !step) return null
  const go = (i: number) => {
    const next = lesson.steps[i], p = PARAMS.find((x) => x.id === next.at)
    setUi({ lesson: { ...at!, step: i } })
    goTo(next.view, p || next.module ? { module: p?.module ?? next.module } : {})
  }
  const last = at!.step === lesson.steps.length - 1, close = () => { stop(); setUi({ lesson: null }) }
  return <section className="lesson" aria-label={`Lesson: ${lesson.name}`}>
    <p role="status"><b>{at!.step + 1} of {lesson.steps.length}</b> {step.text}{done && <span className="well"><Check size={18} weight="bold" /> Done</span>}</p>
    <div className="row">
      {mode !== step.view && <button type="button" className="word-key" onClick={() => goTo(step.view)}>Show me</button>}
      <button type="button" className="word-key" disabled={at!.step === 0} onClick={() => go(at!.step - 1)}>Back</button>
      <button type="button" className={done || !(step.done || step.play) ? 'primary' : ''} onClick={(e) => { if (!last) return go(at!.step + 1); close(); landOn(e, '#main') }}>{last ? 'Finish' : 'Next'}</button>
      <button type="button" className="icon" aria-label="Leave the lesson" title="Leave the lesson. The sound stays." onClick={(e) => { close(); landOn(e, '#main') }}><X size={18} /></button>
    </div>
  </section>
}
