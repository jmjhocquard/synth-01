import { create } from 'zustand'
import { BANKS, type Card, TECHNIQUES, VOICES, technique, voicesOf } from '../content/catalog.ts'
import type { Figure } from '../content/phrasebook.ts'
import { phraseFor } from '../content/phrases.ts'
import { CATEGORIES, PRESETS, presetById } from '../content/presets.ts'
import { USER_SAMPLE } from '../dsp/samples.ts'
import { swung } from '../dsp/score.ts'
import { cleanMacros } from '../music/live.ts'
import { cleanCables } from '../patch/rules.ts'
import { MAX_PATTERNS, type Patch, cleanParams, cleanQuick } from '../project/schema.ts'
import { type PatchRow, db, freshName } from '../state/db.ts'
import { preview, stopPreview } from '../state/engine.ts'
import { edit, endGesture, loadPatch, notify, part, say, setState, state, useStore } from '../state/store.ts'
import { type Sort, setUi, useUi } from './ui.ts'

/** One list for the sounds that come with the instrument and those saved on this device. */
export interface Entry extends Patch { id: string; category: string; about: string; tags: readonly string[]; try: number[]; card?: Card; own?: PatchRow; /** How it is made and played, read from the patch. */ made: string[]; voices: string }
const read = (p: Patch) => ({ made: technique(p) as string[], voices: voicesOf(p.params) as string })
const FACTORY: Entry[] = PRESETS.map((p) => ({ ...p, try: [...p.try], ...read(p) }))
export const FACTORY_NAMES = FACTORY.map((e) => e.name)
export const useOwn = create<{ rows: Entry[] }>()(() => ({ rows: [] }))
export const refuse = () => notify('error', 'This browser is blocking storage, so saved items are not available.')
const TRY: Record<string, number[]> = { Bass: [36, 43], Drums: [60, 62, 64, 66], Lead: [67, 72], Effect: [60] }
export async function refreshOwn() {
  try {
    const rows = await db.patches.orderBy('updated').reverse().toArray()
    useOwn.setState({ rows: rows.map((r) => {
      const category = (CATEGORIES as readonly string[]).includes(r.data.category ?? '') ? r.data.category! : 'Yours'
      const p = { params: cleanParams(r.data.params ?? {}), cables: cleanCables(r.data.cables ?? []) }
      return { id: `own:${r.id}`, name: r.name, category, about: r.data.sampleName ? `Plays your file ${r.data.sampleName}.` : 'Saved on this device.', tags: Array.isArray(r.data.tags) ? r.data.tags.filter((t) => typeof t === 'string') : [], try: TRY[category] ?? [48, 60, 64, 67], own: r,
        ...p, quick: cleanQuick(r.data.quick), macros: cleanMacros(r.data.macros), sampleKey: r.data.sampleKey, sampleName: r.data.sampleName, ...read({ name: r.name, ...p }) }
    }) })
  } catch { refuse() }
}
export const everything = () => [...useOwn.getState().rows, ...FACTORY]

/** What the list is narrowed to. An empty string is no choice. All choices apply together. */
export interface Find { q: string; shelf: Shelf; family: string; bank: string; genre: string; character: string; made: string; voices: string }
export const SHELVES = ['All', 'Favourites', 'Recent', 'Yours'] as const
export type Shelf = (typeof SHELVES)[number]
export const ANY: Find = { q: '', shelf: 'All', family: '', bank: '', genre: '', character: '', made: '', voices: '' }
/** Kept while the app is open, so that a look at another view does not lose the place. */
export const useFind = create<Find & { open: boolean }>()(() => ({ ...ANY, open: false }))
export const NARROW = ['bank', 'genre', 'character', 'made', 'voices'] as const
const bankName = (id?: string) => BANKS.find((b) => b.id === id)?.name ?? ''
export function browse(all: readonly Entry[], f: Find, favourites: readonly string[], recent: readonly string[], sort: Sort = 'kind'): Entry[] {
  const words = f.q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const list = f.shelf === 'All' ? all : f.shelf === 'Favourites' ? all.filter((e) => favourites.includes(e.id)) : f.shelf === 'Recent' ? recent.flatMap((id) => all.filter((e) => e.id === id)) : all.filter((e) => e.own)
  const found = list.filter((e) => {
    if ((f.family && e.category !== f.family) || (f.bank && e.card?.bank !== f.bank) || (f.genre && !e.card?.genres.some((g) => g === f.genre)) || (f.character && !e.card?.character.some((c) => c === f.character))) return false
    if ((f.made && !e.made.includes(f.made)) || (f.voices && e.voices !== f.voices)) return false
    const text = `${e.name} ${e.about} ${e.category} ${e.tags.join(' ')} ${e.card?.genres.join(' ') ?? ''} ${bankName(e.card?.bank)} ${e.made.join(' ')}`.toLowerCase()
    return words.every((w) => text.includes(w))
  })
  // Recent has an order of its own. The library itself is in the order of its families, with one's own sounds, newest first, before it.
  if (f.shelf === 'Recent' || sort === 'kind') return found
  if (sort === 'name') return found.sort((a, b) => a.name.localeCompare(b.name))
  return found.sort((a, b) => (b.own?.updated ?? 0) - (a.own?.updated ?? 0))
}
/** The choices worth offering: those that find something among `all`. */
export const choices = (all: readonly Entry[]) => ({
  bank: BANKS.map((b) => [b.id, b.name] as const),
  genre: [...new Set(all.flatMap((e) => e.card?.genres ?? []))].sort().map((x) => [x, x] as const),
  character: [...new Set(all.flatMap((e) => e.card?.character ?? []))].sort().map((x) => [x, x] as const),
  made: TECHNIQUES.map((x) => [x, x] as const), voices: VOICES.map((x) => [x, x] as const),
})
export function favour(id: string) {
  setUi((u) => ({ favourites: u.favourites.includes(id) ? u.favourites.filter((x) => x !== id) : [id, ...u.favourites] }))
}

/** Plays a phrase that suits the sound, without loading it. Pressed again, it stops. */
export function audition(e: Entry) {
  if (state().previewing === e.id) return stopPreview()
  const { previewLevel, previewAs } = useUi.getState()
  void preview(e.id, { params: e.params, cables: e.cables, level: previewLevel, ...phraseFor(e, previewAs) }, e.own ? e.sampleKey : undefined)
}
/** Loads a sound into the part being played. Nothing sounds, unless the player asked for automatic previews. */
export function choose(e: Entry) {
  stopPreview()
  loadPatch(e)
  setUi((u) => ({ recent: [e.id, ...u.recent.filter((x) => x !== e.id)].slice(0, 24) }))
  if (useUi.getState().autoPreview && !state().playing) audition(e)
}
const same = (a: Patch, b: Patch) => Object.keys(b.params).every((k) => Math.abs((a.params[k] ?? 0) - b.params[k]) < 1e-9) && a.cables.length === b.cables.length &&
  b.cables.every((c) => a.cables.some((x) => x.from === c.from && x.to === c.to && x.amount === c.amount))
/** The library sound the part came from, found by its name, and whether it was changed since. */
export function useOrigin(): { entry: Entry | null; changed: boolean } {
  const p = useStore((s) => s.project.parts[s.focus]), rows = useOwn((s) => s.rows), entry = [...rows, ...FACTORY].find((e) => e.name === p.name) ?? null
  return { entry, changed: !!entry && !same(p, entry) }
}
export function step(by: number, list: readonly Entry[]) {
  if (!list.length) return
  const i = list.findIndex((e) => e.name === part().name)
  choose(list[i < 0 ? (by > 0 ? 0 : list.length - 1) : (i + by + list.length) % list.length])
}

/** Lets the original be heard in place of a changed sound, and back. The changes stay in the project all the while. */
export function compare() {
  const p = part(), { focus, compare: now } = state(), from = everything().find((e) => e.name === p.name)
  if (now?.part === focus) { setState({ compare: null }); return say('Your changes') }
  if (!from) return
  setState({ compare: { part: focus, patch: from, params: p.params, cables: p.cables } })
  say(`${from.name} as it was`)
}

/** Saves the sound being played, as a new one or, with `over`, in place of one saved before. Returns the name it got. */
export async function keepSound(name: string, category: string, tags: string[], over?: PatchRow): Promise<string> {
  const p = part(), taken = [...FACTORY_NAMES, ...useOwn.getState().rows.filter((e) => e.own!.id !== over?.id).map((e) => e.name)], title = freshName(name, taken)
  const imported = p.sampleKey && p.params['sampler.sample'] === USER_SAMPLE ? { sampleKey: p.sampleKey, sampleName: p.sampleName } : {}
  await db.patches.put({ id: over?.id ?? crypto.randomUUID(), name: title, updated: Date.now(), data: { name: title, params: p.params, cables: p.cables, ...(p.quick ? { quick: p.quick } : {}), ...(p.macros ? { macros: p.macros } : {}), category, tags, ...imported } })
  await refreshOwn()
  return title
}
/** Changes what a saved sound is called and where it is found, not how it sounds. */
export async function setDetails(row: PatchRow, name: string, category: string, tags: string[]): Promise<string> {
  const title = freshName(name, [...FACTORY_NAMES, ...useOwn.getState().rows.filter((e) => e.own!.id !== row.id).map((e) => e.name)])
  await db.patches.put({ ...row, name: title, data: { ...row.data, name: title, category, tags } })
  await refreshOwn()
  return title
}
export async function duplicate(e: Entry): Promise<string> {
  const title = freshName(e.name, everything().map((x) => x.name))
  const { params, cables, quick, macros, category, tags, sampleKey, sampleName } = e
  await db.patches.put({ id: crypto.randomUUID(), name: title, updated: Date.now(), data: { name: title, params, cables, ...(quick ? { quick } : {}), ...(macros ? { macros } : {}), category, tags, ...(sampleKey ? { sampleKey, sampleName } : {}) } })
  await refreshOwn()
  return title
}

/** Plays a figure with its own sound, beside the project. */
export function hearFigure(f: Figure) {
  const id = `figure:${f.id}`, p = presetById.get(f.sound)!, len = f.pattern.length, step = 15 / f.tempo
  if (state().previewing === id) return stopPreview()
  const laps = Array.from({ length: Math.ceil(32 / len) }, (_, i) => f.pattern.notes.map((n) => ({ ...n, start: n.start + i * len }))).flat()
  const notes = laps.filter((n) => n.probability > 0.5).map((n) => ({ at: swung(n.start, f.swing ?? 0.5) * step, length: n.length * step, note: n.pitch, velocity: Math.min(1, n.velocity + (n.accent ? 0.2 : 0)) }))
  void preview(id, { params: p.params, cables: p.cables, level: useUi.getState().previewLevel, tempo: f.tempo, notes }, undefined)
}
/**
 * Writes a figure into the open pattern of the part being played, or into the next empty one: never over other notes.
 * It moves to the key of the song. A song without any notes takes on the key, tempo and swing of the figure instead. One step for Undo.
 */
export function takeFigure(f: Figure, withSound: boolean): boolean {
  const { project, focus } = state(), p = project.parts[focus], free = (x?: (typeof p.patterns)[number]) => !x || (!x.notes.length && !x.lanes.length)
  const at = free(p.patterns[p.active]) ? p.active : p.patterns.findIndex(free) >= 0 ? p.patterns.findIndex(free) : p.patterns.length
  if (at >= MAX_PATTERNS) { notify('error', `All eight patterns of part ${'ABCD'[focus]} have notes. Clear one, or choose another part.`); return false }
  const fresh = project.parts.every((x) => x.patterns.every((q) => !q.notes.length)), drums = f.scale === 'chromatic', by = fresh || drums ? 0 : ((project.key - f.key + 18) % 12) - 6
  endGesture()
  edit('', (x) => ({
    ...x, mode: 'pattern', ...(fresh ? { tempo: f.tempo, swing: f.swing ?? 0.5, ...(drums ? {} : { key: f.key, scale: f.scale }) } : {}),
    parts: x.parts.map((q, i) => {
      if (i !== focus) return q
      const patterns = [...q.patterns], s = presetById.get(f.sound)!
      patterns[at] = { ...f.pattern, notes: f.pattern.notes.map((n) => ({ ...n, pitch: n.pitch + by })) }
      return { ...q, patterns, active: at, ...(withSound ? { name: s.name, params: { ...s.params }, quick: s.quick && [...s.quick], macros: undefined, cables: s.cables.map((c) => ({ ...c })) } : {}) }
    }),
  }))
  say(`${f.name} written into pattern ${at + 1} of part ${'ABCD'[focus]}`)
  return true
}
