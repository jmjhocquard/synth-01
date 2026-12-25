import { useSyncExternalStore } from 'react'
import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import { getSetting, putSetting } from '../state/db.ts'
import { setQuantize } from '../state/engine.ts'
import { paramById } from '../spec/instrument.ts'
import { setState, state, useStore } from '../state/store.ts'
import type { Stage } from '../three/stage.ts'

export type DialogId = 'presets' | 'projects' | 'export' | 'settings' | 'help' | 'sound' | 'save'
export type MidiState = 'off' | 'asking' | 'on' | 'denied' | 'unsupported'
interface Ui {
  dialog: DialogId | null
  /** Letter keys play notes. Can be switched off so they never surprise anyone. */
  typing: boolean
  /** Flat drawing instead of the 3D model, by choice or because WebGL is missing. */
  flat: boolean
  stage: 'loading' | 'ready' | 'failed'
  stageError: string
  progress: number
  midi: MidiState
  midiInputs: string[]
  quantize: number
  /** How far the piano roll is zoomed in, 0 to 4. */
  zoom: number
  taping: boolean
  /** Share of the running WAV export that is done, or null. */
  exporting: number | null
  exported: string
  /** An export that was held back because nobody would hear anything, and why. */
  silent: { why: string[]; options: import('./jobs.ts').WavOptions } | null
  /** 0 listens to every MIDI channel, 1 to 16 to one. */
  midiChannel: number
  /** Name of the only MIDI device to listen to, or empty for all of them. */
  midiDevice: string
  /** The last MIDI message that arrived, in words. */
  midiHeard: string
  /** Shows the explanation of every control in the side panel. */
  explain: boolean
  /** The 3D instrument opened up. */
  inside: boolean
  /** The four quick controls are being exchanged for others. */
  swapping: boolean
  /** On a small screen the 3D instrument is loaded only when asked for. */
  look: boolean
  /** Which half of Patch is shown: the diagram, or the panel with its jacks. */
  diagram: boolean
  surface: 'keys' | 'pads'
  /** Playing nearer the front edge of a key is louder. */
  dynamic: boolean
  /** Choosing a sound plays it, unless the song is playing. */
  audition: boolean
  /** Ids of favourite sounds, and of those used last, newest first. */
  favourites: string[]
  recent: string[]
}
export const useUi = create<Ui>()(subscribeWithSelector((): Ui => ({
  dialog: null, typing: true, flat: false, stage: 'loading', stageError: '', progress: 0, midi: 'off', midiInputs: [], quantize: 1, zoom: 1, taping: false, exporting: null, exported: '', silent: null, midiChannel: 0, midiDevice: '', midiHeard: '', explain: false,
  inside: false, swapping: false, look: false, diagram: true, surface: 'keys', dynamic: true, audition: true, favourites: [], recent: [],
})))
export const setUi = useUi.setState
/** After something in a list is removed, puts focus on what took its place, or on the list itself. */
export function refocus(list: HTMLElement | null, selector: string, i: number) {
  requestAnimationFrame(() => {
    const all = list?.querySelectorAll<HTMLElement>(selector)
    ;(all?.[Math.max(0, Math.min(i, all.length - 1))] ?? list)?.focus()
  })
}
/** When the button that was pressed goes away with its press, gives the focus to what comes next. Only after a press with the keyboard. */
export function landOn(e: { detail: number }, ...selectors: string[]) {
  if (e.detail) return
  requestAnimationFrame(() => { for (const s of selectors) { const el = document.querySelector<HTMLElement>(s); if (el) return el.focus() } })
}
export const openDialog = (dialog: DialogId | null) => setUi({ dialog })

/** The live 3D stage, when there is one. */
export const view: { stage: Stage | null } = { stage: null }

/** Room for the phone layout only. The style sheet uses the same query. */
const NARROW = '(max-width: 900px), (max-height: 480px)'
const media = typeof matchMedia === 'undefined' ? null : matchMedia(NARROW)
export const useNarrow = () => useSyncExternalStore((f) => { media?.addEventListener('change', f); return () => media?.removeEventListener('change', f) }, () => !!media?.matches)

/** What is remembered on this device between visits, besides the projects. */
const KEPT = ['typing', 'flat', 'quantize', 'zoom', 'midiChannel', 'midiDevice', 'surface', 'dynamic', 'audition', 'diagram', 'favourites', 'recent'] as const
type Kept = Pick<Ui, (typeof KEPT)[number]>
const pick = (u: Ui): Kept => Object.fromEntries(KEPT.map((k) => [k, u[k]])) as unknown as Kept
export async function restoreSettings() {
  // Version 1 writes only three of these under `ui`, so they have a place of their own since version 2.
  const s = await getSetting<Partial<Kept>>('ui2').then((x) => x ?? getSetting<Partial<Kept>>('ui')).catch(() => undefined)
  if (s) {
    const now = pick(useUi.getState())
    // Only what has the right kind of value is taken over: another version may have written this.
    setUi(Object.fromEntries(KEPT.filter((k) => typeof s[k] === typeof now[k] && Array.isArray(s[k]) === Array.isArray(now[k])).map((k) => [k, s[k]])))
    setQuantize(useUi.getState().quantize)
  }
  const cc = await getSetting<Record<number, string>>('ccMap').catch(() => undefined)
  if (cc) setState({ ccMap: Object.fromEntries(Object.entries(cc).filter(([k, id]) => Number(k) < 128 && paramById.has(id))) })
  useUi.subscribe(pick, (now) => { setQuantize(now.quantize); void putSetting('ui2', now).catch(() => {}) }, { equalityFn: (a, b) => KEPT.every((k) => a[k] === b[k]) })
  useStore.subscribe((x) => x.ccMap, () => void putSetting('ccMap', state().ccMap).catch(() => {}))
}

/** The path of the sound, in the order it is worked on. */
export const GROUPS = [
  { id: 'source', name: 'Source', of: ['oscA', 'oscB', 'noise', 'sampler', 'grains', 'mixer'] },
  { id: 'tone', name: 'Tone', of: ['filter', 'env1', 'env2', 'vca'] },
  { id: 'motion', name: 'Motion', of: ['lfo1', 'lfo2', 'util', 'control', 'arp'] },
  { id: 'effects', name: 'Effects', of: ['drive', 'phaser', 'chorus', 'delay', 'reverb', 'master'] },
] as const
