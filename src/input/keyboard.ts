import { noteOff, noteOn, panic, pause, play, record, releaseSources, saveNow, toggle } from '../state/engine.ts'
import { LETTERS } from '../dsp/score.ts'
import { aloud, called, type Mode, redo, say, setFocus, setState, state, undo, unplug } from '../state/store.ts'
import { isNarrow, setUi, tapTempo, useUi, view } from '../ui/ui.ts'
import { unfill } from '../ui/work.ts'
import { askLayout, learn } from './layout.ts'

/** Physical key positions, so the layout is a piano on every keyboard language. */
export const PIANO: Record<string, number> = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16,
}
const MODES: [Mode, string][] = [['perform', 'Perform'], ['shape', 'Shape'], ['patch', 'Patch'], ['sequence', 'Sequence'], ['studio', 'Studio']]
/** Far enough that every note from 0 to 127 can be played, with the letters and on the smallest screen. */
export const OCTAVES = { min: -5, max: 6 }
export const typedBase = (octave = state().octave) => Math.max(0, Math.min(120, 60 + octave * 12))
export function shiftOctave(by: number) {
  setOctave(state().octave + by)
}
export function setOctave(to: number) {
  const octave = Math.max(OCTAVES.min, Math.min(OCTAVES.max, to))
  if (octave === state().octave) return
  releaseSources('kb:')
  setState({ octave, announce: aloud(`Keyboard octave ${octave > 0 ? '+' : ''}${octave}`) })
}

/** How hard the letters and the front of the keys play. */
function shiftVelocity(by: number) {
  const touchVelocity = Math.round(Math.max(0.1, Math.min(1, state().touchVelocity + by)) * 20) / 20
  setState({ touchVelocity, announce: aloud(`Velocity ${Math.round(touchVelocity * 127)}`) })
}

/** What was last pressed with a mouse or finger, until a key that moves the focus is used. */
let pressed: Node | null = null
const typesText = (t: HTMLElement) => t.matches('input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea, [contenteditable]')

/** Space plays or stops. With Shift it pauses, and goes on from there. */
const space = (hold: boolean) => (!hold ? toggle() : state().playing ? pause() : void play())

export function listenKeyboard() {
  void askLayout()
  window.addEventListener('pointerdown', (e) => { pressed = e.target as Node }, true)
  // After choosing from a menu by hand, letters play notes again instead of changing the menu.
  window.addEventListener('change', (e) => { const t = e.target as HTMLElement; if (t.matches('select') && pressed && t.contains(pressed)) t.blur() })
  // Space plays, also right after clicking a step or a button. Once the keyboard moves the focus, Space belongs to what is focused.
  let taken = false
  window.addEventListener('keydown', (e) => {
    if (/^(Tab|Arrow|Enter|Home|End|Page)/.test(e.key)) pressed = null
    const t = e.target as HTMLElement
    if (e.code !== 'Space' || e.ctrlKey || e.metaKey || e.altKey || !pressed || !t.contains(pressed) || typesText(t) || t.matches('select, body') || document.querySelector('dialog[open]:not(.over)')) return
    e.preventDefault()
    e.stopPropagation()
    taken = true
    if (!e.repeat) space(e.shiftKey)
  }, true)
  window.addEventListener('keyup', (e) => { if (e.code === 'Space' && taken) { taken = false; e.preventDefault(); e.stopPropagation() } }, true)
  window.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement
    const writing = typesText(t)
    // macOS never reports letters released while Command is down.
    if (e.key === 'Meta') releaseSources('kb:')
    const cmd = e.ctrlKey || e.metaKey
    if (cmd && !e.altKey) {
      const k = e.key.toLowerCase()
      if (writing && k !== 's') return
      if (k === 'z') { e.preventDefault(); return e.shiftKey ? redo() : undo() }
      if (k === 'y') { e.preventDefault(); return redo() }
      if (k === 's') { e.preventDefault(); if (!e.repeat) void saveNow().then(() => { if (state().saved === 'clean') say('Saved') }) }
      return
    }
    if (e.altKey || document.querySelector('dialog[open]:not(.over)')) return
    if (e.key === 'Escape') {
      if (state().pending) { setState({ pending: null }); say('Cable put down') }
      // Whatever else is open closes first: a panel, a menu, a field.
      else if (!e.defaultPrevented && !writing && useUi.getState().near && !useUi.getState().allKeys && !useUi.getState().adjust && !document.querySelector(':popover-open')) { view.stage?.resetView(); say('Whole instrument') }
      else if (!e.defaultPrevented && !writing && !useUi.getState().allKeys && !useUi.getState().adjust && !document.querySelector(':popover-open')) unfill()
      return
    }
    if (writing || t.matches('select')) return
    if (e.defaultPrevented) return
    if (e.code === 'Space' && !e.repeat && !t.closest('button, a, summary, input:not([type=range]), [role=slider], [role=application], label')) { e.preventDefault(); return space(e.shiftKey) }
    if ((e.key === 'Delete' || e.key === 'Backspace') && state().cable && t.closest('.stage')) return unplug(state().cable!)
    // Everything below is a bare letter, digit or sign, which Settings can switch off.
    if (!useUi.getState().typing) return
    if (!e.shiftKey) learn(e.code, e.key)
    const n = PIANO[e.code]
    if (n !== undefined && !e.shiftKey) {
      e.preventDefault()
      if (!e.repeat && typedBase() + n < 128) noteOn(`kb:${e.code}`, typedBase() + n, state().touchVelocity)
      return
    }
    if (e.repeat) return
    if (e.code === 'KeyZ' && !e.shiftKey) return shiftOctave(-1)
    if (e.code === 'KeyX' && !e.shiftKey) return shiftOctave(1)
    if (e.code === 'KeyC' && !e.shiftKey) return shiftVelocity(-0.1)
    if (e.code === 'KeyV' && !e.shiftKey) return shiftVelocity(0.1)
    if (e.shiftKey) {
      if (e.code === 'KeyR') return void record()
      if (e.code === 'KeyT') return tapTempo()
      if (e.code === 'KeyM') return setUi((u) => ({ muted: !u.muted }))
      if (e.code === 'KeyC') return setUi((u) => ({ click: { ...u.click, on: !u.click.on } }))
    }
    if (e.code === 'Period' && e.shiftKey) return panic()
    if (/^Digit[1-8]$/.test(e.code) && (!e.shiftKey || e.code < (isNarrow() ? 'Digit5' : 'Digit6'))) {
      const i = Number(e.code[5]) - 1
      if (e.shiftKey) {
        setState({ mode: MODES[i][0] })
        say(`${MODES[i][1]} view`)
        // The control that had the focus may have gone with the old view.
        requestAnimationFrame(() => { if (document.activeElement === document.body) document.getElementById('main')?.focus() })
      } else {
        const p = state().project.parts[i]
        if (!p) return
        setFocus(i)
        say(`Instrument ${LETTERS[i]}, ${called(p)}`)
      }
    }
  })
  window.addEventListener('keyup', (e) => { if (PIANO[e.code] !== undefined) noteOff(`kb:${e.code}`) })
}
