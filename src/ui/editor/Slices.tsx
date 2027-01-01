import { useEffect, useMemo } from 'react'
import { setOctave } from '../../input/keyboard.ts'
import { noteName } from '../../music/theory.ts'
import { LOOPS, firstKey, guessSteps } from '../../sampling/slices.ts'
import { wayOf } from '../../sampling/ways.ts'
import { MAX_ZONES, type Sampling } from '../../sampling/zone.ts'
import { patternName, placeOf, say, useStore } from '../../state/store.ts'
import { isFree } from '../bring.ts'
import { Field } from '../parts.tsx'
import { landOn } from '../ui.ts'
import { type Cutting, marksFor, sliced, used, writePhrase } from './act.ts'
import { type At, Choose, Turned } from './panels.tsx'

/** How the next cut is made. It lives in the editor, so that it is still there after a look at another group. */
export interface Plan { how: Cutting['by']; sense: number; parts: number; steps: number; /** Length of the loop in sixteenths, or 0 for the guess. */ long: number; /** Whether a cut is being chosen: then it is shown in the picture. */ open: boolean }
export const PLAN: Plan = { how: 'sound', sense: 0.5, parts: 8, steps: 4, long: 0, open: false }
const EACH = [[16, 'One bar'], [8, 'Half a bar'], [4, 'One beat'], [2, 'Half a beat'], [1, 'A quarter of a beat']] as const
/** So many sixteenths in the words of a musician. */
export const inBars = (n: number) => (n % 16 === 0 ? `${n / 16} ${n === 16 ? 'bar' : 'bars'}` : n % 16 === 8 && n > 16 ? `${Math.floor(n / 16)} and a half bars` : `${n / 4} ${n === 4 ? 'beat' : 'beats'}`)

/** The keyboard on the screen, and the letters, go to where the slices are: a cut that stays silent under the hand looks broken. */
const toKeys = (first: number) => { setOctave(Math.floor(first / 12) - 5); say(`The keyboard begins at ${noteName(first)} now, where the slices are`) }

interface Props extends At { plan: Plan; setPlan(p: Plan): void; setProposed(at: readonly number[]): void; /** Changes the slices, after asking when written notes would play others. */ change(to: Sampling, done: () => void): void }
export function SlicePanel({ slot, s, z, x, plan, setPlan, setProposed, change }: Props) {
  const tempo = useStore((q) => q.project.tempo), p = useStore((q) => q.project.parts[placeOf(slot, q.project)]), cut = wayOf(s) === 'slices', [from, to] = used(s.zones, z.key), open = plan.open || !cut
  const marks = useMemo(() => (x && open ? marksFor(plan.how === 'sound' ? { by: 'sound', sense: plan.sense } : plan.how === 'parts' ? { by: 'parts', parts: plan.parts } : { by: 'beat', steps: plan.steps }, x, from, to, tempo) : []), [x, open, plan.how, plan.sense, plan.parts, plan.steps, from, to, tempo])
  useEffect(() => { setProposed(marks); return () => setProposed([]) }, [marks, setProposed])
  if (!x || !p) return null
  const set = (c: Partial<Plan>) => setPlan({ ...plan, open: true, ...c }), shut = () => setPlan({ ...plan, open: false }), seconds = (to - from) / x.rate, steps = plan.long || guessSteps(seconds, tempo), next = (): Sampling => (open ? sliced(s, z, marks) : s)
  const now = p.patterns[p.active], free = isFree(now), name = patternName(p, p.active), n = open ? marks.length : s.zones.length, one = n < 2
  const write = (into: 'open' | 'new') => { if (writePhrase(slot, next(), steps, into)) shut() }
  const about = one ? (plan.how === 'sound' ? 'No beginnings were found inside. Raise the sensitivity, or cut into equal parts.' : 'The recording is too short for that.') : `${n} slices, on the keys ${noteName(firstKey(n))} to ${noteName(firstKey(n) + n - 1)}.${n > 128 - 36 ? ' So many do not fit above C2, so they begin lower.' : ''}${n === MAX_ZONES ? ' There can be no more than 128.' : ''}`
  return <div className="ed-cols">
    <div className="ed-knobs">
      {plan.how === 'sound' ? <Turned label="Sensitivity" value={plan.sense} min={0} max={1} step={0.01} def={0.5} unit={0.01} text={`${Math.round(plan.sense * 100)}%`} onChange={(sense) => set({ sense })} />
        : plan.how === 'parts' ? <Turned label="Parts" value={plan.parts} min={2} max={MAX_ZONES} step={1} def={8} text={`${plan.parts}`} onChange={(parts) => set({ parts })} />
          : <Field label={`Each slice, at ${tempo} beats a minute`}>{(id) => <select id={id} value={plan.steps} onChange={(e) => set({ steps: Number(e.target.value) })}>{EACH.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>}</Field>}
    </div>
    <div className="ed-words">
      <Choose label="Cut" value={plan.how} of={[['sound', 'Where sounds begin'], ['parts', 'Equal parts'], ['beat', 'By the beat']]} onChange={(how) => set({ how })} />
      <p className="help" role="status">{open ? about : `Cut into ${n} slices. Move a marker by its number in the picture. To add one, press a place there, then Add marker.`}</p>
      {open && <div className="ed-act"><button type="button" className="primary" disabled={one} onClick={(e) => { change(next(), () => { shut(); toKeys(firstKey(n)) }); landOn(e, '.ed-part select') }}>{one ? 'Cut' : `Cut into ${n} slices`}</button>{cut && <button type="button" className="word-key" onClick={(e) => { shut(); landOn(e, '.ed-part select') }}>Keep the slices as they are</button>}</div>}
    </div>
    <div className="ed-part">
      <h3>Play the loop from the pattern</h3>
      <p className="help">Writes one note for each slice, so that the loop follows the tempo of the project.{!free && ` ${name} is not empty: it has ${now.notes.length === 1 ? 'one note' : `${now.notes.length} notes`}${now.lanes.length ? ' and movements of knobs' : ''}. Replacing takes its notes away, and Undo brings them back.`}</p>
      <Field label="The loop is this long">{(id) => <select id={id} value={steps} onChange={(e) => setPlan({ ...plan, long: Number(e.target.value) })}>{LOOPS.map((k) => <option key={k} value={k}>{inBars(k)}, if it was made at {Math.round((k * 15) / seconds)} beats a minute</option>)}</select>}</Field>
      <div className="ed-act"><button type="button" disabled={one} onClick={() => write(free ? 'open' : 'new')}>{open ? 'Cut, and write' : 'Write'} into {free ? name : 'a new pattern'}</button>{!free && <button type="button" className="word-key" disabled={one} onClick={() => write('open')}>{open ? 'Cut, and replace' : 'Replace'} the notes of {name}</button>}</div>
    </div>
  </div>
}
