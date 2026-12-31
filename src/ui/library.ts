import { create } from 'zustand'
import { BANKS, type Card, FORMER, TECHNIQUES, VOICES, technique, voicesOf } from '../content/catalog.ts'
import { phraseFor } from '../content/phrases.ts'
import { CATEGORIES, PRESETS } from '../content/presets.ts'
import { USER_SAMPLE } from '../dsp/samples.ts'
import { cleanSampling } from '../sampling/zone.ts'
import { cleanMacros } from '../music/live.ts'
import { cleanCables } from '../patch/rules.ts'
import { type Patch, cleanParams, cleanQuick } from '../project/schema.ts'
import { type PatchRow, db, freshName } from '../state/db.ts'
import { preview, stopPreview } from '../state/engine.ts'
import { loadPatch, notify, part, say, setState, state, useStore } from '../state/store.ts'
import { type Sort, setUi, useUi } from './ui.ts'

/** One list for the sounds that come with the instrument and those saved on this device. */
export interface Entry extends Patch { id: string; category: string; about: string; tags: readonly string[]; try: number[]; card?: Card; own?: PatchRow; /** How it is made and played, read from the patch. */ made: string[]; voices: string }
const read = (p: Patch) => ({ made: technique(p) as string[], voices: voicesOf(p.params) as string })
const FACTORY: Entry[] = PRESETS.map((p) => ({ ...p, try: [...p.try], ...read(p) }))
/** Names nobody else's sound may take: those of today and those from before 2.3, by which older projects find their sound. */
export const FACTORY_NAMES = [...FACTORY.map((e) => e.name), ...Object.keys(FORMER)]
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
        ...p, quick: cleanQuick(r.data.quick), macros: cleanMacros(r.data.macros), sampleKey: r.data.sampleKey, sampleName: r.data.sampleName, sampling: cleanSampling(r.data.sampling), ...read({ name: r.name, ...p }) }
    }) })
  } catch { refuse() }
}
export const everything = () => [...useOwn.getState().rows, ...FACTORY]
/** The library sound a part came from, by the name it carries. One's own come first; a name from before 2.3 still finds its sound. */
export const originOf = (name: string, rows: readonly Entry[] = useOwn.getState().rows): Entry | null =>
  rows.find((e) => e.name === name) ?? FACTORY.find((e) => e.name === name) ?? (Object.hasOwn(FORMER, name) ? FACTORY.find((e) => e.id === FORMER[name])! : null)
/** Letter of an instrument. */
export const letter = (i: number) => String.fromCharCode(65 + i)

/** What the list is narrowed to. An empty string is no choice. All choices apply together. */
export interface Find { q: string; shelf: Shelf; family: string; bank: string; genre: string; character: string; made: string; voices: string }
export const SHELVES = ['All', 'Favourites', 'Recent', 'Yours'] as const
export type Shelf = (typeof SHELVES)[number]
export const ANY: Find = { q: '', shelf: 'All', family: '', bank: '', genre: '', character: '', made: '', voices: '' }
/** Kept while the app is open, so that a look at another view does not lose the place. */
export const useFind = create<Find & { open: boolean }>()(() => ({ ...ANY, open: false }))
export const NARROW = ['bank', 'genre', 'character', 'made', 'voices'] as const
const WAS = new Map(Object.entries(FORMER).map(([name, id]) => [id, name]))
const bankName = (id?: string) => BANKS.find((b) => b.id === id)?.name ?? ''
export function browse(all: readonly Entry[], f: Find, favourites: readonly string[], recent: readonly string[], sort: Sort = 'kind'): Entry[] {
  const words = f.q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const list = f.shelf === 'All' ? all : f.shelf === 'Favourites' ? all.filter((e) => favourites.includes(e.id)) : f.shelf === 'Recent' ? recent.flatMap((id) => all.filter((e) => e.id === id)) : all.filter((e) => e.own)
  const found = list.filter((e) => {
    if ((f.family && e.category !== f.family) || (f.bank && e.card?.bank !== f.bank) || (f.genre && !e.card?.genres.some((g) => g === f.genre)) || (f.character && !e.card?.character.some((c) => c === f.character))) return false
    if ((f.made && !e.made.includes(f.made)) || (f.voices && e.voices !== f.voices)) return false
    const text = `${e.name} ${WAS.get(e.id) ?? ''} ${e.about} ${e.category} ${e.tags.join(' ')} ${e.card?.genres.join(' ') ?? ''} ${bankName(e.card?.bank)} ${e.made.join(' ')}`.toLowerCase()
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
  void preview(e.id, { params: e.params, cables: e.cables, level: previewLevel, ...phraseFor(e, previewAs) }, e.own && (e.sampleKey || e.sampling) ? e : undefined)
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
  const p = useStore((s) => s.project.parts[s.focus]), rows = useOwn((s) => s.rows), entry = originOf(p.name, rows)
  return { entry, changed: !!entry && !same(p, entry) }
}
export function step(by: number, list: readonly Entry[]) {
  if (!list.length) return
  const now = originOf(part().name)?.id, i = list.findIndex((e) => e.id === now)
  choose(list[i < 0 ? (by > 0 ? 0 : list.length - 1) : (i + by + list.length) % list.length])
}

/** Lets the original be heard in place of a changed sound, and back. The changes stay in the project all the while. */
export function compare() {
  const p = part(), { focus, compare: now } = state(), from = originOf(p.name)
  if (now?.part === focus) { setState({ compare: null }); return say('Your changes') }
  if (!from) return
  setState({ compare: { part: focus, patch: from, params: p.params, cables: p.cables } })
  say(`${from.name} as it was`)
}

/** Saves the sound being played, as a new one or, with `over`, in place of one saved before. Returns the name it got. */
export async function keepSound(name: string, category: string, tags: string[], over?: PatchRow): Promise<string> {
  const p = part(), taken = [...FACTORY_NAMES, ...useOwn.getState().rows.filter((e) => e.own!.id !== over?.id).map((e) => e.name)], title = freshName(name, taken)
  const imported = p.params['sampler.sample'] !== USER_SAMPLE ? {} : { ...(p.sampleKey ? { sampleKey: p.sampleKey, sampleName: p.sampleName } : {}), ...(p.sampling ? { sampling: p.sampling } : {}) }
  await db.patches.put({ id: over?.id ?? crypto.randomUUID(), name: title, updated: Date.now(), data: { name: title, params: p.params, cables: p.cables, ...(p.quick ? { quick: p.quick } : {}), ...(p.macros ? { macros: p.macros } : {}), category, tags, ...imported } })
  await refreshOwn()
  return title
}
/** Changes what a saved sound is called and where it is found, not how it sounds. Null when it is gone. */
export async function setDetails(row: PatchRow, name: string, category: string, tags: string[]): Promise<string | null> {
  const title = freshName(name, [...FACTORY_NAMES, ...useOwn.getState().rows.filter((e) => e.own!.id !== row.id).map((e) => e.name)])
  // From what is stored now: another tab may have saved the sound again since this list was read.
  const there = await db.transaction('rw', db.patches, async () => {
    const now = await db.patches.get(row.id)
    if (now) await db.patches.put({ ...now, name: title, data: { ...now.data, name: title, category, tags } })
    return !!now
  })
  await refreshOwn()
  return there ? title : null
}
export async function duplicate(e: Entry): Promise<string> {
  const title = freshName(e.name, [...FACTORY_NAMES, ...everything().map((x) => x.name)])
  const { params, cables, quick, macros, category, tags, sampleKey, sampleName, sampling } = e
  await db.patches.put({ id: crypto.randomUUID(), name: title, updated: Date.now(), data: { name: title, params, cables, ...(quick ? { quick } : {}), ...(macros ? { macros } : {}), category, tags, ...(sampleKey ? { sampleKey, sampleName } : {}), ...(sampling ? { sampling } : {}) } })
  await refreshOwn()
  return title
}
