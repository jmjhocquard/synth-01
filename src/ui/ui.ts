import { useSyncExternalStore } from 'react'
import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import { FINISHES } from '../spec/finish.ts'
import { OUT, type Out, cleanOut } from '../audio/plan.ts'
import { getSetting, putSetting } from '../state/db.ts'
import { CLICK, CLICKS, type ClickSettings } from '../dsp/monitor.ts'
import { cleanConfig } from '../input/midi/config.ts'
import { LAYOUTS, type LayoutId } from '../input/layout.ts'
import { type Into, type Launch, setClick, setMuted, setQuantize, setTakes } from '../state/engine.ts'
import { type Hear, edit, setState, state, useStore } from '../state/store.ts'
import { Tap } from '../music/tap.ts'
import type { Stage } from '../three/stage.ts'
import type { KeySize } from './Keys.tsx'

export type PreviewAs = 'phrase' | 'note' | 'chord'
export type Sort = 'kind' | 'name' | 'newest'
export type DialogId = 'presets' | 'projects' | 'export' | 'settings' | 'help' | 'sound' | 'save' | 'explore' | 'macros' | 'snaps' | 'sampling' | 'midi'
export interface Ui {
  dialog: DialogId | null
  /** Letter keys play notes. Can be switched off so they never surprise anyone. */
  typing: boolean
  skin: Skin
  /** Flat drawing instead of the 3D model, by choice or because WebGL is missing. */
  flat: boolean
  stage: 'loading' | 'ready' | 'failed'
  stageError: string
  /** How often the 3D was asked for. Counting on starts it again. */
  tries: number
  progress: number
  quantize: number
  /** How far the piano roll is zoomed in, 0 to 4. */
  zoom: number
  /** Whether the editors move along with the music. */
  follow: boolean
  taping: boolean
  /** A recording that has ended is being saved. If that failed, `stranded` says why, and the recording waits to be saved another way. */
  keeping: boolean
  stranded: string | null
  /** Share of the running export that is done, or null, and what it is doing. */
  exporting: number | null
  phase: string
  /** The whole patch diagram fitted to the width of a slender screen, to be looked at and to jump from. */
  fit: boolean
  /** Every control offers to be moved by a MIDI device. */
  assigning: boolean
  /** The patch diagram is wider than its frame. */
  wide: boolean
  exported: string
  /** What the last export brought, as a headline over `exported`, or empty when it brought nothing. */
  made: string
  /** What was last chosen for exports. */
  out: Out
  /** An export that was held back because nobody would hear anything, and why. */
  silent: { why: string[]; order: import('./jobs.ts').Order } | null
  /** MIDI was on at the last visit, so it is taken up again where the browser allows that without asking. */
  midiAuto: boolean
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
  /** What the front edge of the case is. */
  surface: 'keys' | 'pads' | 'steps'
  /** Where the keys at the front edge are folded away, place by place. What is not in it is as the screen needs it. */
  shut: Record<string, boolean>
  /** The list of sounds stands beside the work. */
  sounds: boolean
  /** How the notes are shown, or that the mix or the song is. */
  section: 'steps' | 'roll' | 'mix' | 'lanes' | 'song'
  /** What lies beside the display in Perform, and the beats a snapshot takes to arrive. */
  live: 'knobs' | 'macros' | 'pad' | 'snaps' | 'patterns'
  /** Patterns chosen while playing: when they take over, and whether every part changes. */
  launch: Launch
  launchAll: boolean
  glideTo: number
  /** Playing nearer the front edge of a key is louder. */
  dynamic: boolean
  /** Choosing a sound previews it, unless the song is playing. Off until the player wants it. */
  autoPreview: boolean
  previewLevel: number
  /** What a preview plays. */
  previewAs: PreviewAs
  /** The metronome, and the bars counted before a recording. Both are off until somebody wants them: nothing sounds unasked. */
  click: ClickSettings
  /** "Nothing to play yet" was dismissed for as long as the music runs. */
  hushed: boolean
  countIn: number
  clickWhen: 'playing' | 'recording'
  /** What is heard while recording, and where the notes go. */
  takeHear: Hear
  takeInto: Into
  /** The names of the letter keys, the size of the keys on the screen, and whether the keyboard has the screen to itself. */
  layout: LayoutId
  keySize: KeySize
  allKeys: boolean
  /** Knobs follow a hand going up, down or sideways, or one going round them. */
  turn: 'straight' | 'round'
  /** Where the 3D camera went, in words, or empty while it shows the whole. */
  near: string
  /** The control whose automation is drawn. */
  lane: string
  /** On a wide screen, whether the panel with the 3D instrument is in front. */
  stageOn: boolean
  /** Whether any place has shown the instrument yet. It is loaded only then, and kept. */
  stageAsked: boolean
  muted: boolean
  /** Ids of favourite sounds, and of those used last, newest first. */
  favourites: string[]
  recent: string[]
  /** Order of the sounds. */
  sort: Sort
  /** The saved sound whose name and place are being changed, while the Save dialog is open for that. */
  editing: string | null
  /** The control whose large controls are open, by parameter or macro, with where its dial is. */
  adjust: { id: string; name: string; by: DOMRect } | null
  /** The open place of the library, besides sounds and projects, and the lesson being followed in the project that was opened for it. */
  explore: 'samples' | 'phrases' | 'rhythms' | 'motion' | 'songs' | 'new' | 'lessons'
  lesson: { id: string; step: number; loads: number } | null
}
export const useUi = create<Ui>()(subscribeWithSelector((): Ui => ({
  turn: 'straight', near: '', lane: 'filter.cutoff', stageOn: true, stageAsked: false, dialog: null, typing: true, skin: 'signal', flat: false, stage: 'loading', stageError: '', tries: 0, progress: 0, quantize: 1, zoom: 1, follow: true, taping: false, keeping: false, stranded: null, exporting: null, phase: '', fit: false, exported: '', made: '', out: OUT, silent: null, midiAuto: false, explain: false,
  hushed: false, wide: false,
  inside: false, swapping: false, assigning: false, look: false, diagram: true, surface: 'keys', shut: {}, sounds: false, section: 'steps', live: 'knobs', glideTo: 0, launch: 'bar', launchAll: false, dynamic: true, autoPreview: false, previewLevel: 0.7, previewAs: 'phrase', click: CLICK, countIn: 0, takeHear: 'all', takeInto: 'add', layout: 'auto', keySize: 'normal', allKeys: false, clickWhen: 'playing', muted: false, favourites: [], recent: [], sort: 'kind', editing: null, adjust: null, explore: 'songs', lesson: null,
})))
export const setUi = useUi.setState

/** Colour schemes, each a finish of spec/finish.ts. Kept in localStorage, which can be read before anything is drawn. */
export const SKINS = [{ id: 'signal', name: 'Aluminium', head: FINISHES.signal.shell }, { id: 'ivory', name: 'Bone', head: FINISHES.ivory.shell }, { id: 'graphite', name: 'Graphite', head: FINISHES.graphite.shell }, { id: 'olive', name: 'Field', head: FINISHES.olive.shell }, { id: 'cobalt', name: 'Cobalt', head: FINISHES.cobalt.shell }] as const
export type Skin = (typeof SKINS)[number]['id']
export function setSkin(id: Skin) {
  document.documentElement.dataset.skin = id
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', SKINS.find((s) => s.id === id)!.head)
  setUi({ skin: id })
  try { localStorage.setItem('skin', id) } catch { /* Storage is blocked: the choice lasts until the page closes. */ }
}
export function restoreSkin() {
  let id: string | null = null
  try { id = localStorage.getItem('skin') } catch { /* The first skin, then. */ }
  setSkin(SKINS.find((s) => s.id === id)?.id ?? 'signal')
}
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
  // Tried one by one: behind an open window everything can be found, and nothing takes the focus.
  requestAnimationFrame(() => { for (const el of selectors.flatMap((s) => [...document.querySelectorAll<HTMLElement>(s)])) { if (el.checkVisibility()) el.focus(); if (document.activeElement === el) return } })
}
export const openDialog = (dialog: DialogId | null) => setUi({ dialog })

/** The live 3D stage, when there is one. */
export const view: { stage: Stage | null } = { stage: null }

/** Names of modules that fit under a pictogram. */
export const SHORT: Readonly<Record<string, string>> = { oscA: 'Osc A', oscB: 'Osc B', env1: 'Env 1', env2: 'Env 2', arp: 'Arp', master: 'Output' }
/** Room for the phone layout only. The style sheet uses the same query. */
const NARROW = '(max-width: 900px), (max-height: 480px)'
/** Follows a media query. */
const watch = (query: string) => {
  const m = typeof matchMedia === 'undefined' ? null : matchMedia(query), on = (f: () => void) => { m?.addEventListener('change', f); return () => m?.removeEventListener('change', f) }
  return () => useSyncExternalStore(on, () => !!m?.matches)
}
export const useNarrow = watch(NARROW)
export const isNarrow = () => typeof matchMedia !== 'undefined' && matchMedia(NARROW).matches
/** A phone, upright or on its side: one thing at a time. The style sheet uses the same queries. */
export const usePhone = watch('(max-width: 599px), (max-height: 480px)')
/** A tablet on its side or a small window: the panels beside the instrument are slender. */
/** Where the panel in 3D is the front of PLAY itself, and not a picture beside the controls. */
export const usePlate = watch('(min-width: 1001px) and (min-height: 640px)')
/** Room in the line of the sound for every key that belongs to it. */
export const useRoomy = watch('(min-width: 1241px)')
export const useTight = watch('(max-width: 1120px)')
/** No room for a volume slider in the header (frame.css), so the menu has one. */
export const useNoVolume = watch('(max-width: 1140px)')
/** Too slender for sixteen steps side by side. */
export const useSlim = watch('(max-width: 599px)')
/** Not wide enough for sixteen steps that a finger can hit. The style sheet uses the same width. */
export const useFewSteps = watch('(max-width: 799px)')
/** A tablet held upright: the sounds have room beside the display. The style sheet uses the same query. */
export const useUpright = watch('(min-width: 600px) and (max-width: 900px) and (min-height: 860px)')
/** A phone on its side. */
export const useLow = watch('(max-height: 480px) and (min-width: 560px)')
/** A phone so short that the transport gives its room to the keys. It is then under More. */
/** A phone upright with the bars of its browser in the way: the knobs of a module need the height that the keys would take. */
export const useBars = watch('(max-width: 599px) and (max-height: 779px)')
export const useShort = watch('(max-height: 610px) and (min-height: 401px) and (max-width: 559px)')
/** A tablet. The style sheet uses the same query. */
export const useTablet = watch('(pointer: coarse) and (max-width: 1400px)')
export const useCoarse = watch('(pointer: coarse)')

/** What is remembered on this device between visits, besides the projects. */
const KEPT = ['turn', 'typing', 'flat', 'quantize', 'zoom', 'follow', 'midiAuto', 'surface', 'live', 'glideTo', 'launch', 'launchAll', 'dynamic', 'autoPreview', 'previewLevel', 'previewAs', 'sort', 'click', 'countIn', 'clickWhen', 'takeHear', 'takeInto', 'layout', 'keySize', 'diagram', 'favourites', 'recent', 'out'] as const
type Kept = Pick<Ui, (typeof KEPT)[number]>
const pick = (u: Ui): Kept => Object.fromEntries(KEPT.map((k) => [k, u[k]])) as unknown as Kept
const cleanClick = (c: Partial<ClickSettings>): ClickSettings => {
  const n = (v: unknown, def: number, lo: number, hi: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : def)
  return { on: false, level: n(c.level, CLICK.level, 0, 1), accent: n(c.accent, CLICK.accent, 0, 1), divide: Math.round(n(c.divide, 1, 1, 4)), sound: Math.round(n(c.sound, 0, 0, CLICKS.length - 1)) }
}
function tellClick() {
  const { click, countIn, clickWhen } = useUi.getState()
  setClick({ ...click, on: click.on && (clickWhen === 'playing' || state().recording) }, countIn)
}
const taps = new Tap()
export const setTempo = (v: number) => edit('tempo', (p) => ({ ...p, tempo: Math.max(40, Math.min(240, Math.round(v * 10) / 10)) }))
export function tapTempo() {
  const v = taps.tap(performance.now())
  if (v !== null) setTempo(v)
}
type Loose = Record<string, unknown>
/** MIDI settings of this version, or what the one before kept: a table of controllers, a channel, and a device by its name. */
async function midiSettings(old: Loose | undefined) {
  const now = await getSetting<unknown>('midi2').catch(() => undefined)
  if (now) return cleanConfig(now)
  const cc = await getSetting<Record<string, unknown>>('ccMap').catch(() => undefined), name = typeof old?.midiDevice === 'string' ? old.midiDevice : ''
  return cleanConfig({
    channel: old?.midiChannel, device: name && `name:${name}`, devices: name ? [{ id: `name:${name}`, name, maker: '' }] : [],
    mappings: Object.entries(cc ?? {}).map(([k, to]) => (Number(k) === 128 ? { source: 'pressure', to } : { source: 'cc', number: Number(k), to })),
  })
}
export async function restoreSettings() {
  // Version 1 writes only three of these under `ui`, so they have a place of their own since version 2.
  const s = await getSetting<Partial<Kept>>('ui2').then((x) => x ?? getSetting<Partial<Kept>>('ui')).catch(() => undefined)
  if (s) {
    const now = pick(useUi.getState())
    // Only what has the right kind of value is taken over: another version may have written this.
    setUi(Object.fromEntries(KEPT.filter((k) => typeof s[k] === typeof now[k] && Array.isArray(s[k]) === Array.isArray(now[k])).map((k) => [k, s[k]])))
    setUi((u) => ({ out: cleanOut(u.out), click: cleanClick(u.click), countIn: Math.max(0, Math.min(4, Math.round(u.countIn))) }))
    if (!['knobs', 'macros', 'pad', 'snaps', 'patterns'].includes(useUi.getState().live)) setUi({ live: 'knobs' })
    if (!['bar', 'top', 'now'].includes(useUi.getState().launch)) setUi({ launch: 'bar' })
    if (!['playing', 'recording'].includes(useUi.getState().clickWhen)) setUi({ clickWhen: 'playing' })
    if (!['all', 'part', 'mine'].includes(useUi.getState().takeHear)) setUi({ takeHear: 'all' })
    if (!['add', 'replace', 'new'].includes(useUi.getState().takeInto)) setUi({ takeInto: 'add' })
    if (!(useUi.getState().layout in LAYOUTS)) setUi({ layout: 'auto' })
    if (!['large', 'normal', 'small'].includes(useUi.getState().keySize)) setUi({ keySize: 'normal' })
    setQuantize(useUi.getState().quantize)
    tellClick()
  }
  setState({ midi: await midiSettings(s as Loose | undefined) })
  useUi.subscribe(pick, (now) => { setQuantize(now.quantize); void putSetting('ui2', now).catch(() => {}) }, { equalityFn: (a, b) => KEPT.every((k) => a[k] === b[k]) })
  useUi.subscribe((u) => u, (a, b) => { if (a.click !== b.click || a.countIn !== b.countIn || a.clickWhen !== b.clickWhen) tellClick() })
  useStore.subscribe((x) => x.recording, tellClick)
  const takes = () => setTakes(useUi.getState().takeHear, useUi.getState().takeInto)
  takes()
  useUi.subscribe((u) => `${u.takeHear} ${u.takeInto}`, takes)
  useUi.subscribe((u) => u.muted, setMuted)
  useStore.subscribe((x) => x.midi, (now) => {
    void putSetting('midi2', now).catch(() => {})
    // What version 2.3.2 can read of it, for a way back.
    void putSetting('ccMap', Object.fromEntries(now.mappings.filter((m) => (m.source === 'cc' || m.source === 'pressure') && !m.to.startsWith('do:')).map((m) => [m.source === 'pressure' ? 128 : m.number, m.to]))).catch(() => {})
  })
}

/** The path of the sound, in the order it is worked on. */
export const GROUPS = [
  { id: 'source', name: 'Source', of: ['oscA', 'oscB', 'noise', 'sampler', 'grains', 'mixer'] },
  { id: 'tone', name: 'Tone', of: ['filter', 'env1', 'env2', 'vca'] },
  { id: 'motion', name: 'Motion', of: ['lfo1', 'lfo2', 'util', 'control', 'arp'] },
  { id: 'effects', name: 'Effects', of: ['drive', 'phaser', 'chorus', 'delay', 'reverb', 'master'] },
] as const
