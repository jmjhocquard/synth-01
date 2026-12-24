import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import { getSetting, putSetting } from '../state/db.ts'
import { setQuantize } from '../state/engine.ts'
import { paramById } from '../spec/instrument.ts'
import { setState, state, useStore } from '../state/store.ts'
import type { Stage } from '../three/stage.ts'

export type DialogId = 'presets' | 'projects' | 'export' | 'settings' | 'help'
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
  taping: boolean
  /** Share of the running WAV export that is done, or null. */
  exporting: number | null
  exported: string
  /** Shows the explanation of every control in the side panel. */
  explain: boolean
}
export const useUi = create<Ui>()(subscribeWithSelector((): Ui => ({
  dialog: null, typing: true, flat: false, stage: 'loading', stageError: '', progress: 0, midi: 'off', midiInputs: [], quantize: 1, taping: false, exporting: null, exported: '', explain: false,
})))
export const setUi = useUi.setState
/** After something in a list is removed, puts focus on what took its place, or on the list itself. */
export function refocus(list: HTMLElement | null, selector: string, i: number) {
  requestAnimationFrame(() => {
    const all = list?.querySelectorAll<HTMLElement>(selector)
    ;(all?.[Math.max(0, Math.min(i, all.length - 1))] ?? list)?.focus()
  })
}
export const openDialog = (dialog: DialogId | null) => setUi({ dialog })

/** The live 3D stage, when there is one. */
export const view: { stage: Stage | null } = { stage: null }

interface Saved { typing?: boolean; flat?: boolean; quantize?: number }
export async function restoreSettings() {
  const s = await getSetting<Saved>('ui').catch(() => undefined)
  if (s) {
    setUi({ typing: s.typing ?? true, flat: s.flat ?? false, quantize: s.quantize ?? 1 })
    setQuantize(s.quantize ?? 1)
  }
  const cc = await getSetting<Record<number, string>>('ccMap').catch(() => undefined)
  if (cc) setState({ ccMap: Object.fromEntries(Object.entries(cc).filter(([k, id]) => Number(k) < 128 && paramById.has(id))) })
  const keep = () => {
    const { typing, flat, quantize } = useUi.getState()
    void putSetting('ui', { typing, flat, quantize }).catch(() => {})
  }
  useUi.subscribe((x) => [x.typing, x.flat, x.quantize] as const, () => { setQuantize(useUi.getState().quantize); keep() }, { equalityFn: (a, b) => a.every((v, i) => v === b[i]) })
  useStore.subscribe((x) => x.ccMap, () => void putSetting('ccMap', state().ccMap).catch(() => {}))
}
