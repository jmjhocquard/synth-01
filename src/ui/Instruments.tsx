/** The instruments of a project: the row in the header and the button that adds one. Mixer.tsx has their strips and everything that can be done to them. */
import type * as React from 'react'
import { CATEGORIES, PRESETS } from '../content/presets.ts'
import { MAX_PARTS, } from '../dsp/score.ts'
import { addInstrument, seat, state, useStore } from '../state/store.ts'
import { Glyph } from './Glyph.tsx'
import { Pop } from './parts.tsx'
import { isNarrow, openDialog, setUi, useUi } from './ui.ts'
import { showPanel } from './work.ts'
import { Plus } from './signs.tsx'

/** Closes the small panel a button lies in. */
export const shut = (e: { currentTarget: HTMLElement }) => e.currentTarget.closest<HTMLElement>('[popover]')?.hidePopover()
/** Focus after the list has changed: the panel that was open went with the old one. */
export const land = (find: () => Element | null | undefined) => requestAnimationFrame(() => (find() as HTMLElement | null)?.focus({ preventScroll: true }))
const pressed = () => document.querySelector('.voices .line-pick[aria-pressed="true"]')
export const strip = (slot: number) => document.querySelector(`.mixer [data-slot="${slot}"] .icon`) ?? pressed()
/** Opens the library for the chosen instrument, where this layout has it. */
export function chooseSound() {
  if (isNarrow()) return openDialog('presets')
  const open = state().mode !== 'studio' && useUi.getState().sounds
  if (state().mode === 'studio') showPanel('sounds')
  else setUi({ sounds: !open })
  if (!open) requestAnimationFrame(() => document.getElementById('find')?.focus())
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
