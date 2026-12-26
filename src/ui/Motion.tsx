import { CaretDown } from '@phosphor-icons/react/dist/csr/CaretDown'
import { Check } from '@phosphor-icons/react/dist/csr/Check'
import { Play } from '@phosphor-icons/react/dist/csr/Play'
import { Stop } from '@phosphor-icons/react/dist/csr/Stop'
import { useId, useState } from 'react'
import { MOVEMENTS, type Movement, holds } from '../content/movements.ts'
import { stopPreview } from '../state/engine.ts'
import { useStore } from '../state/store.ts'
import { bedOf, hearMovement, move } from './bring.ts'
import { CurvePicture } from './Drawing.tsx'
import { letter } from './library.ts'
import { Target, intoView, reveal, useEndWithout, useQuietEnd } from './Places.tsx'
import { openDialog, setUi, useNarrow } from './ui.ts'
import { goTo } from './work.ts'

const WAYS = { lane: 'Automation lane', cable: 'LFO and cable', effect: 'Effect' } as const
const time = (s: number) => `${s < 1 ? s.toFixed(2) : s.toFixed(1)} s`

function One({ m, open, onOpen }: { m: Movement; open: boolean; onOpen: () => void }) {
  const project = useStore((s) => s.project), focus = useStore((s) => s.focus), on = useStore((s) => s.previewing === `motion:${m.id}`), id = useId(), p = project.parts[focus], bed = bedOf(project, focus), plan = m.plan(bed), there = holds(bed, plan), at = p.active + 1
  useEndWithout(`motion:${m.id}`, open)
  const add = () => {
    stopPreview()
    const done = move(m)
    if (!done) return
    openDialog(null)
    // To where it can be seen and changed.
    if (done.lane) { setUi({ section: 'lanes' }); reveal('sequence', 'lanes', { page: 0 }) } else if (done.cable) reveal('patch', 'diagram')
    else reveal('shape', 'shape', { module: 'chorus' })
  }
  return <li className={open ? 'open' : ''} ref={open ? intoView : undefined}>
    <button type="button" className="pick" aria-expanded={open} aria-controls={open ? id : undefined} onClick={onOpen}>
      <CurvePicture plan={plan} />
      <span className="pick-text"><b>{m.name}</b><small>{plan.moves}</small><small>{plan.span === 'in its own time' ? `One turn in ${time(plan.seconds)}` : `${plan.span.replace(/^./, (c) => c.toUpperCase())}, ${time(plan.seconds)}${plan.span.startsWith('a new') ? ' shown' : ''}`}</small></span>
      {there ? <span className="there"><Check size={16} weight="bold" /> In place</span> : <CaretDown size={16} className="turn" />}
    </button>
    {open && <div id={id} className="pick-more">
      <p>{m.about}</p>
      <dl className="pick-facts"><div><dt>Moves</dt><dd>{plan.moves}</dd></div><div><dt>Between</dt><dd>{plan.low} and {plan.high}</dd></div><div><dt>Written as</dt><dd>{WAYS[m.way]}{plan.lane ? `, in pattern ${at} only` : ', in every pattern'}</dd></div>{plan.also.length > 0 && <div><dt>{plan.cable ? 'Uses' : 'Also'}</dt><dd>{plan.also.join(' ')}</dd></div>}</dl>
      {!there && plan.over.length > 0 && <div className="gives-way"><b>This gives way to it</b><ul>{plan.over.map((o) => <li key={o}>{o}</li>)}</ul></div>}
      {plan.lane && !p.patterns[p.active].notes.length && <p className="effects">Pattern {at} has no notes yet, so there is nothing to hear until it has some.</p>}
      <div className="row">
        {!there && <button type="button" className="primary" onClick={add}>{plan.over.length ? 'Replace and add' : 'Add'} to {plan.lane ? `pattern ${at}` : `instrument ${letter(focus)}`}</button>}
        {!plan.lane && <button type="button" aria-pressed={on} onClick={() => hearMovement(m)}>{on ? <Stop size={16} weight="fill" /> : <Play size={16} weight="fill" />} {on ? `Stop ${m.name}` : `Hear ${m.name}`}</button>}
        {plan.lane && <span className="help">A lane moves with its pattern: add it, then press Play.</span>}
      </div>
    </div>}
  </li>
}
/** Ready movements for the selected instrument, each made of what the instrument really has: lanes, LFOs, cables and effects. */
export function Motion() {
  const [open, setOpen] = useState(''), narrow = useNarrow()
  useQuietEnd()
  return <>
    <Target />
    <ul className={narrow ? 'offers motions one-row' : 'offers motions'} aria-label="Movements">{MOVEMENTS.map((m) => <One key={m.id} m={m} open={open === m.id} onOpen={() => setOpen(open === m.id ? '' : m.id)} />)}</ul>
    <p className="help">Macros, the pad and snapshots move a sound by hand. They are beside the display. <button type="button" className="small" onClick={() => { openDialog(null); setUi({ live: 'macros' }); goTo('perform') }}>Show macros</button></p>
  </>
}
