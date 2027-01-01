import type * as React from 'react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { BANKS } from '../content/catalog.ts'
import { CATEGORIES } from '../content/presets.ts'
import { ask } from '../state/ask.ts'
import { db } from '../state/db.ts'
import { soundsFile } from '../state/bundle.ts'
import { previewLevel, stopPreview } from '../state/engine.ts'
import { editPart, notify, part, say, state, useStore } from '../state/store.ts'
import { Glyph } from './Glyph.tsx'
import { ANY, type Entry, FACTORY_NAMES, NARROW, SHELVES, type Shelf, audition, browse, choices, choose, duplicate, everything, favour, keepSound, letter, refreshOwn, refuse, setDetails, useFind, useOrigin, useOwn } from './library.ts'
import { Dialog, Field, Import, Slide } from './parts.tsx'
import { MorePlaces } from './Places.tsx'
import { ImportAudio } from './samples/Samples.tsx'
import { giveFile, openWith } from './samples/import.ts'
import { SoundInfo } from './SoundInfo.tsx'
import { type PreviewAs, type Sort, openDialog, refocus, setUi, useNarrow, useUi } from './ui.ts'
import { CaretDown, GridFour, Info, MagnifyingGlass, Play, Star, Stop, X } from './signs.tsx'

const LABEL = { bank: 'Bank', genre: 'Genre', character: 'Character', made: 'Made with', voices: 'Plays' } as const
const sentence = (words: readonly string[]) => { const s = words.join(', ').toLowerCase().replace(/\b(fm|ebm|idm|uk)\b/g, (w) => w.toUpperCase()); return s && s[0].toUpperCase() + s.slice(1) }

/** One sound: its preview, its name, which loads it, and what else can be done with it. */
function Sound({ e, on, changed, i, tab, removed }: { e: Entry; on: boolean; changed: boolean; i: number; tab: 0 | -1; removed: (i: number) => void }) {
  const playing = useStore((s) => s.previewing === e.id), fav = useUi((u) => u.favourites.includes(e.id)), [more, setMore] = useState(false), id = useId()
  const remove = async () => {
    if (!(await ask({ title: `Delete the sound “${e.name}”?`, text: 'It is taken off this device. This cannot be undone.', yes: 'Delete' }))) return
    try { await db.patches.delete(e.own!.id) } catch { return refuse() }
    await refreshOwn()
    say(`${e.name} deleted`)
    removed(i)
  }
  // The picture shows the family, and most descriptions begin with it.
  const plainKind = !(on && changed) && !e.own && e.tags.join(' ').toLowerCase().includes(e.category.toLowerCase())
  const copy = () => duplicate(e).then((name) => say(`Copied as ${name}`), refuse)
  /** Right shows what a sound is made of, Left puts it away. */
  const unfold = (k: React.KeyboardEvent) => { if ((k.key !== 'ArrowRight' && k.key !== 'ArrowLeft') || k.ctrlKey || k.metaKey || k.altKey) return; k.preventDefault(); setMore(k.key === 'ArrowRight') }
  return <li className={on ? 'on graphite' : undefined}>
    <button type="button" tabIndex={tab} className={playing ? 'icon hear on' : 'icon hear'} aria-pressed={playing} aria-label={playing ? `Stop the preview of ${e.name}` : `Preview ${e.name}`} title={playing ? 'Stop preview' : 'Preview'} onClick={() => audition(e)}>{playing ? <Stop size={16} weight="fill" /> : <Play size={16} weight="fill" />}</button>
    <button type="button" tabIndex={tab} className="line sound" aria-pressed={on} onKeyDown={unfold} onClick={() => choose(e)}>
      <Glyph name={e.category} size={22} /><b>{e.name}</b><small className={plainKind ? 'sr' : undefined}>{on && changed ? 'Changed' : e.own && e.category !== 'Yours' ? `Yours, ${e.category.toLowerCase()}` : e.category}</small>{/* The first words; About has them all. */}<span>{e.tags.length > 0 ? sentence(e.tags.slice(0, 2)) : e.about}</span>
    </button>
    <button type="button" tabIndex={tab} className="icon" aria-expanded={more} aria-controls={id} aria-label={`About ${e.name}`} title="About this sound" onClick={() => setMore(!more)}><Info size={18} /></button>
    <button type="button" tabIndex={tab} className="icon star" aria-pressed={fav} aria-label={`${e.name}, favourite`} title="Favourite" onClick={() => favour(e.id)}><Star size={18} weight={fav ? 'fill' : 'regular'} /></button>
    {e.own && <div className="sound-own">
      <button type="button" tabIndex={tab} className="small" aria-label={`Rename ${e.name}`} title="Name, kind and words" onClick={() => { setUi({ editing: e.own!.id }); openDialog('save') }}>Rename</button>
      <button type="button" tabIndex={tab} className="small" aria-label={`Duplicate ${e.name}`} onClick={() => void copy()}>Duplicate</button>
      <button type="button" tabIndex={tab} className="small" aria-label={`Delete ${e.name}`} onClick={() => void remove()}>Delete</button>
    </div>}
    {more && <div id={id} className="line-more"><SoundInfo e={e} /></div>}
  </li>
}
type Drawer = 'filter' | 'previews' | 'files' | 'places'
/** Every sound, found by word, family and what it is for. Pressing one loads it; its play button lets it be heard without loading it. */
export function Browser({ inside = false }: { inside?: boolean }) {
  const f = useFind(), set = useFind.setState, rows = useOwn((s) => s.rows), favourites = useUi((u) => u.favourites), recent = useUi((u) => u.recent), sort = useUi((u) => u.sort)
  const { entry, changed } = useOrigin(), current = entry?.id, focus = useStore((s) => s.focus), list = useRef<HTMLUListElement>(null), field = useRef<HTMLInputElement>(null), [at, setAt] = useState(-1), drawerId = useId(), narrow = useNarrow(), [pulled, pull] = useState<Drawer | ''>('')
  useEffect(() => { void refreshOwn(); return stopPreview }, [])
  const all = useMemo(() => [...rows, ...everything().filter((e) => !e.own)], [rows]), offer = useMemo(() => choices(all), [all])
  const found = useMemo(() => browse(all, f, favourites, recent, sort), [all, f, favourites, recent, sort])
  const used = NARROW.filter((k) => f[k]).length, narrowed = !!f.q || f.shelf !== 'All' || !!f.family || used > 0
  // One drawer is out at a time. The filter stays where it was while another view is looked at.
  const drawer = f.open ? 'filter' : pulled, slide = (d: Drawer) => { set({ open: d === 'filter' && !f.open }); pull(d === 'filter' || d === pulled ? '' : d) }
  const handle = (d: Drawer, name: React.ReactNode, title?: string) => <button type="button" aria-expanded={drawer === d} aria-controls={d !== 'filter' || f.open ? `${drawerId}-${d}` : undefined} aria-label={title} title={title} onClick={() => slide(d)}>{name}<CaretDown size={12} weight="bold" className="turn" /></button>
  const empty: Partial<Record<Shelf, string>> = { Favourites: 'No favourites yet. Press the star beside a sound to keep it here.', Recent: 'Sounds you try appear here.', Yours: 'No saved sounds yet. Shape one, then press Save sound.' }
  // Tab enters the list at one sound and leaves it after that; the arrow keys go through the others.
  const stop = at >= 0 && at < found.length ? at : Math.max(0, found.findIndex((e) => e.id === current))
  const nothing = f.q && !f.family && !used && f.shelf === 'All' ? `No sound is called or described as “${f.q}”.` : f.q || f.family || used ? 'No sound fits all of this.' : empty[f.shelf]
  /** Up and down walk from sound to sound, Home and End to the ends. */
  const walk = (e: React.KeyboardEvent) => {
    const at = (e.target as HTMLElement).closest('li'), names = [...list.current!.querySelectorAll<HTMLElement>('.sound')], i = at ? names.indexOf(at.querySelector<HTMLElement>('.sound')!) : -1
    const to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? names.length - 1 : -2
    if (to < 0 || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    names[Math.min(to, names.length - 1)]?.focus()
  }
  return <div className="browser">
    <div className="browser-top">
      {!inside && <h2 className="sr">Sounds</h2>}
      {/* One glass: the word that is looked for, and how many there are of it, or why there are none and the way back. */}
      <div className="find glass">
        <MagnifyingGlass size={18} />
        <input ref={field} id={inside ? undefined : 'find'} type="search" aria-label="Search sounds" placeholder="Name, genre, word" value={f.q} onChange={(e) => set({ q: e.target.value })} onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); list.current?.querySelector<HTMLElement>('.sound')?.focus() } }} />
        <div className={found.length ? 'count' : 'count none'}><span role="status">{found.length === 1 ? '1 sound' : found.length ? `${found.length} sounds` : nothing}</span>{!inside && found.length > 0 && <span className="for-part">for {letter(focus)}</span>}{narrowed && <button type="button" title={found.length ? 'Show all' : undefined} onClick={() => { set(ANY); field.current?.focus() }}>{found.length ? <><X size={16} /><span className="sr">Show all</span></> : f.q ? 'Clear search' : 'Show all'}</button>}</div>
      </div>
      <div className="families" role="group" aria-label="Family"><button type="button" aria-pressed={!f.family} aria-label="All families" onClick={() => set({ family: '' })}><GridFour size={18} />All</button>{CATEGORIES.map((c) => <button key={c} type="button" title={c} aria-pressed={c === f.family} onClick={() => set({ family: c === f.family ? '' : c })}><Glyph name={c} size={18} /><span>{c}</span></button>)}</div>
      <div className="seg collection" role="group" aria-label="Collection">{SHELVES.map((c) => <button key={c} type="button" className="small" aria-pressed={c === f.shelf} onClick={() => set({ shelf: c })}>{c}</button>)}</div>
      <div className="drawers" role="group" aria-label="More for the list">
        {handle('filter', <>Filter {used > 0 && <b>{used}<span className="sr"> in use</span></b>}</>)}{handle('previews', 'Previews')}{handle('files', 'Files')}{!inside && handle('places', 'More', 'More of the library')}
      </div>
      {drawer === 'filter' && <div id={`${drawerId}-filter`} className="drawer narrow">
        {NARROW.map((k) => <Field key={k} label={LABEL[k]}>{(id) => <select id={id} value={f[k]} onChange={(e) => set({ [k]: e.target.value })}><option value="">Any</option>{offer[k].map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select>}</Field>)}
        <Field label="Order">{(id) => <select id={id} value={sort} onChange={(e) => setUi({ sort: e.target.value as Sort })}><option value="kind">By family</option><option value="name">By name</option><option value="newest">Your newest first</option></select>}</Field>
        {f.bank && <p className="bank">{BANKS.find((b) => b.id === f.bank)!.about}</p>}
        {narrow && <button type="button" className="primary show-found" disabled={!found.length} onClick={() => { set({ open: false }); requestAnimationFrame(() => { list.current?.focus({ preventScroll: true }); list.current?.scrollIntoView({ block: 'start' }) }) }}>{found.length === 1 ? 'Show 1 sound' : `Show ${found.length} sounds`}</button>}
      </div>}
      <div id={`${drawerId}-previews`} className="drawer" hidden={drawer !== 'previews'}><Previews /></div>
      <div id={`${drawerId}-files`} className="drawer row" hidden={drawer !== 'files'}><Files own={rows} /></div>
      {!inside && <div id={`${drawerId}-places`} className="drawer" hidden={drawer !== 'places'}><MorePlaces /></div>}
    </div>
    <ul className="lines sounds" ref={list} tabIndex={-1} aria-label="Sounds" onKeyDown={walk} onFocus={(e) => { const li = (e.target as HTMLElement).closest('li'); if (li) setAt([...list.current!.children].indexOf(li)) }}>{found.map((e, i) => <Sound key={e.id} e={e} i={i} tab={i === stop ? 0 : -1} on={e.id === current} changed={changed} removed={(n) => refocus(list.current, '.sound', n)} />)}</ul>
    <Running />
  </div>
}
const AS: Record<PreviewAs, string> = { phrase: 'A phrase', note: 'One note', chord: 'A chord' }
/** How previews are heard. They never touch the instrument itself. */
function Previews() {
  const id = useId(), auto = useUi((u) => u.autoPreview), loud = useUi((u) => u.previewLevel), as = useUi((u) => u.previewAs)
  return <>
    <Slide label="Preview volume" value={loud} min={0.1} max={1} step={0.05} text={`${Math.round(loud * 100)}%`} onChange={(v) => { setUi({ previewLevel: v }); previewLevel(v) }} />
    <Field label="Preview plays">{(x) => <select id={x} value={as} onChange={(e) => setUi({ previewAs: e.target.value as PreviewAs })}>{Object.entries(AS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</Field>
    <div className="toggle"><label htmlFor={id}>Preview a sound when I choose it</label><input id={id} type="checkbox" role="switch" checked={auto} onChange={(e) => setUi({ autoPreview: e.target.checked })} /></div>
  </>
}
const Files = ({ own }: { own: Entry[] }) => <><Import label="Import sounds" accept=".json,application/json,.zip,application/zip" onFile={(f) => void openWith(f).then(refreshOwn)} /><ImportAudio />
  {own.length > 0 && <button type="button" onClick={() => void giveFile('Writing your sounds', (w) => soundsFile(own, w))}>Export all of yours</button>}</>
/** What is being previewed, at the lower edge of the list for as long as it is heard. */
function Running() {
  const previewing = useStore((s) => s.previewing), name = previewing && everything().find((e) => e.id === previewing)?.name
  return previewing ? <div className="now glass"><span>{name ? `Preview: ${name}` : 'A sample is playing'}</span><button type="button" onClick={stopPreview}><Stop size={16} weight="fill" /> Stop preview</button></div> : null
}
/** Saves the current sound, or changes the name and place of a saved one. */
export function SaveSound() {
  const { entry } = useOrigin(), editing = useUi((u) => u.editing), row = useOwn((s) => s.rows).find((e) => e.own!.id === editing), mine = row ?? (entry?.own ? entry : null), from = row ?? entry
  const [name, setName] = useState(row?.name ?? part().name), [kind, setKind] = useState(from?.category ?? 'Yours'), [words, setWords] = useState((from?.tags ?? []).join(', '))
  useEffect(() => () => setUi({ editing: null }), [])
  const save = async (over: boolean) => {
    const title = (name.trim() || part().name).slice(0, 40), tags = words.split(',').map((w) => w.trim().slice(0, 40)).filter(Boolean).slice(0, 12)
    try {
      const was = row?.name, got = row ? await setDetails(row.own!, title, kind, tags) : await keepSound(title, kind, tags, over ? mine!.own : undefined)
      if (got === null) { openDialog(null); return notify('error', `${was} is no longer here. It was deleted in another tab.`) }
      // The part keeps showing which sound it holds.
      if (!row || state().project.parts.some((p) => p.name === was)) state().project.parts.forEach((p, i) => { if (row ? p.name === was : i === state().focus) editPart('', (x) => ({ ...x, name: got }), i) })
      openDialog(null)
      notify('info', `${got} saved on this device.`)
    } catch { refuse() }
  }
  return <Dialog title={row ? 'Change this sound’s details' : 'Save this sound'}>
    <form className="save" onSubmit={(e) => { e.preventDefault(); void save(false) }}>
      <Field label="Name">{(id) => <input id={id} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="Family">{(id) => <select id={id} value={kind} onChange={(e) => setKind(e.target.value)}><option value="Yours">None</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>}</Field>
      <Field label="Words to find it by">{(id) => <input id={id} value={words} maxLength={200} placeholder="warm, slow, for the bridge" onChange={(e) => setWords(e.target.value)} />}</Field>
      {!row && <p className="help">It is kept in this browser, under Yours.{FACTORY_NAMES.includes(name.trim()) && ' The sounds that come with SYNTH-01 stay as they are, so yours gets a number after its name.'}</p>}
      <div className="row"><button type="submit" className="primary">{row ? 'Save details' : 'Save sound'}</button>
        {!row && mine && <button type="button" onClick={() => void save(true)}>Replace “{mine.name}”</button>}</div>
    </form>
  </Dialog>
}
