/** The instruments of a project: the row in the header and the button that adds one. Mixer.tsx has their strips and everything that can be done to them. */
import type * as React from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { CATEGORIES, PRESETS } from '../content/presets.ts'
import { LETTERS, MAX_PARTS, slotOf } from '../dsp/score.ts'
import { addInstrument, called, seat, setFocus, state, useStore } from '../state/store.ts'
import { Glyph } from './Glyph.tsx'
import { Pop } from './parts.tsx'
import { isNarrow, openDialog, useNarrow } from './ui.ts'
import { showPanel } from './work.ts'
import { Plus } from './signs.tsx'

/** Closes the small panel a button lies in. */
export const shut = (e: { currentTarget: HTMLElement }) => e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover()
/** Focus after the list has changed: the panel that was open went with the old one. */
export const land = (find: () => Element | null | undefined) => requestAnimationFrame(() => (find() as HTMLElement | null)?.focus({ preventScroll: true }))
const pressed = () => document.querySelector('.parts [aria-pressed="true"]')
export const strip = (slot: number) => document.querySelector(`.mixer [data-slot="${slot}"] .icon`) ?? pressed()
/** Opens the library for the chosen instrument, where this layout has it. */
export function chooseSound() {
  if (isNarrow()) return openDialog('presets')
  showPanel('sounds')
  requestAnimationFrame(() => document.getElementById('find')?.focus())
}

/** Why an instrument is not heard, or an empty string. */
export const quietBy = (parts: readonly { mute: boolean; solo: boolean }[], i: number) => (parts[i].mute ? 'Muted' : parts.some((p) => p.solo) && !parts[i].solo ? 'Quiet: another is on solo' : '')

/** A new instrument, with a sound of a family or the plainest one there is. */
export function Add({ text }: { text?: string }) {
  const full = useStore((s) => s.project.parts.length >= MAX_PARTS)
  const add = (e: React.MouseEvent<HTMLElement>, family?: string) => {
    const has = new Set(state().project.parts.map((p) => p.name)), all = PRESETS.filter((p) => p.category === family)
    shut(e)
    if (addInstrument(all.find((p) => !has.has(p.name)) ?? all[0])) land(() => (text ? strip(seat()) : pressed()))
  }
  if (full) return null
  return <Pop label="Add instrument" text={text} icon={<Plus size={18} weight="bold" />}>
    <p className="help">It comes last in the list and is chosen at once. It makes no sound until you play it.</p>
    <div className="families">{CATEGORIES.map((c) => <button key={c} type="button" onClick={(e) => add(e, c)}><Glyph name={c} size={22} /> {c}</button>)}</div>
    <button type="button" onClick={(e) => add(e)}>Plain sound, to build your own</button>
  </Pop>
}

/** How much of the names fits: all of them, only that of the chosen one, or letters alone. */
type Fit = 'all' | 'one' | 'none'
const LETTER = 44
/** Which instrument is played, recorded and edited, with a light for each one that sounds. */
export function Parts({ rail }: { /** They stand under each other. */ rail?: boolean }) {
  const project = useStore((s) => s.project), { parts } = project, focus = useStore((s) => s.focus), narrow = useNarrow(), n = parts.length
  const box = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null), [fit, setFit] = useState<Fit>('all')
  useLayoutEffect(() => {
    const el = box.current!, see = () => {
      if (rail) return setFit(el.clientHeight >= n * 48 + 52 ? 'all' : 'none')
      const room = el.clientWidth - (n < MAX_PARTS ? LETTER : 0)
      setFit(room >= n * (narrow ? 74 : 112) ? 'all' : room >= n * LETTER + (narrow ? 50 : 90) ? 'one' : 'none')
    }
    see()
    const ro = new ResizeObserver(see)
    ro.observe(el)
    return () => ro.disconnect()
  }, [n, narrow, rail])
  // biome-ignore lint/correctness/useExhaustiveDependencies: each of them can move the chosen one out of sight
  useLayoutEffect(() => {
    const el = list.current!, b = el.children[focus] as HTMLElement | undefined
    if (rail) { b?.scrollIntoView({ block: 'nearest' }); return }
    if (b && (b.offsetLeft < el.scrollLeft || b.offsetLeft + b.offsetWidth > el.scrollLeft + el.clientWidth)) el.scrollLeft = b.offsetLeft - (el.clientWidth - b.offsetWidth) / 2
  }, [focus, fit, n, rail])
  useEffect(() => host.onTele(() => { for (const [i, b] of [...list.current!.children].entries()) (b as HTMLElement).style.setProperty('--v', String(Math.min(1, Math.sqrt(host.tele[TELE.parts + i]) * 1.4))) }), [])
  return <div className={`parts fit-${fit}`} ref={box} role="group" aria-label="Instruments">
    <div className="parts-list" ref={list}>{parts.map((p, i) => {
      const quiet = quietBy(parts, i), on = i === focus
      return <button key={slotOf(project, i)} type="button" className={`part${quiet ? ' muted' : ''}`} aria-pressed={on} title={`${called(p)}${on ? '. Plays and records' : ''}${quiet ? `. ${quiet}` : ''} (${i + 1})`} onClick={() => setFocus(i)}>
        <b><span className="sr">Instrument </span>{LETTERS[i]}<span className="sr">, </span></b><span className="part-name">{called(p)}</span>{(on || quiet) && <span className="sr">{on ? ', plays and records' : ''}{quiet ? `, ${quiet.toLowerCase()}` : ''}</span>}<i /></button>
    })}</div>
    <Add />
  </div>
}
