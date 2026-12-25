import { CATEGORIES, PRESETS } from '../content/presets.ts'
import { cleanCables } from '../patch/rules.ts'
import { type Patch, cleanParams, cleanQuick } from '../project/schema.ts'
import { type PatchRow, db } from '../state/db.ts'
import { host } from '../audio/host.ts'
import { noteOff, noteOn, power } from '../state/engine.ts'
import { loadPatch, notify, part, state, useStore } from '../state/store.ts'
import { create } from 'zustand'
import { setUi, useUi } from './ui.ts'

/** One list for the sounds that come with the instrument and those saved on this device. */
export interface Entry extends Patch { id: string; category: string; about: string; tags: readonly string[]; try: number[]; own?: PatchRow }
const FACTORY: Entry[] = PRESETS.map((p) => ({ ...p, try: [...p.try] }))
export const useOwn = create<{ rows: Entry[] }>()(() => ({ rows: [] }))
export const refuse = () => notify('error', 'This browser is blocking storage, so saved items are not available.')
export async function refreshOwn() {
  try {
    const rows = await db.patches.orderBy('updated').reverse().toArray()
    useOwn.setState({ rows: rows.map((r) => ({
      id: `own:${r.id}`, name: r.name, category: 'Yours', about: 'Saved on this device.', tags: [], try: [48, 60, 64, 67], own: r,
      params: cleanParams(r.data.params ?? {}), cables: cleanCables(r.data.cables ?? []), quick: cleanQuick(r.data.quick),
    })) })
  } catch { refuse() }
}
export const everything = () => [...useOwn.getState().rows, ...FACTORY]
export const SHELVES = ['All', 'Favourites', 'Recent', ...CATEGORIES, 'Yours'] as const
export type Shelf = (typeof SHELVES)[number]
export function browse(all: readonly Entry[], shelf: Shelf, find: string, favourites: readonly string[], recent: readonly string[]): Entry[] {
  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const list = shelf === 'All' ? all : shelf === 'Favourites' ? all.filter((e) => favourites.includes(e.id))
    : shelf === 'Recent' ? recent.flatMap((id) => all.filter((e) => e.id === id)) : all.filter((e) => e.category === shelf)
  return list.filter((e) => { const text = `${e.name} ${e.about} ${e.category} ${e.tags.join(' ')}`.toLowerCase(); return words.every((w) => text.includes(w)) })
}
export function favour(id: string) {
  setUi((u) => ({ favourites: u.favourites.includes(id) ? u.favourites.filter((x) => x !== id) : [id, ...u.favourites] }))
}

let run = 0
/** Plays the notes a sound was written for. Stays silent while the song plays, which shows the sound already. */
export async function audition(e: Entry) {
  if (!useUi.getState().audition || (state().playing && host.state === 'running') || !(await power())) return
  const mine = ++run, together = ['Pad', 'Texture', 'Keys', 'Arp', 'Effect', 'Yours'].includes(e.category) || e.params['arp.on'] > 0
  for (const [i, n] of e.try.entries()) setTimeout(() => {
    if (mine !== run) return
    noteOn(`try:${mine}:${i}`, n, 0.8)
    setTimeout(() => noteOff(`try:${mine}:${i}`), together ? 1500 : 420)
  }, together ? 0 : i * 460)
}
export const hush = () => { run++ }
export function choose(e: Entry) {
  loadPatch(e)
  setUi((u) => ({ recent: [e.id, ...u.recent.filter((x) => x !== e.id)].slice(0, 24) }))
  void audition(e)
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
