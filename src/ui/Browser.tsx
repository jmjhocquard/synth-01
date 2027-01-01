import type * as React from 'react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BANKS } from '../content/catalog.ts'
import { CATEGORIES } from '../content/presets.ts'
import { ask } from '../state/ask.ts'
import { db } from '../state/db.ts'
import { soundsFile } from '../state/bundle.ts'
import { previewLevel, stopPreview } from '../state/engine.ts'
import { editPart, notify, part, say, state, useStore } from '../state/store.ts'
import { Glyph } from './Glyph.tsx'
import { ANY, type Entry, FACTORY_NAMES, NARROW, SHELVES, type Shelf, audition, browse, choices, choose, duplicate, everything, favour, keepSound, letter, refreshOwn, refuse, setDetails, useFind, useOrigin, useOwn } from './library.ts'
import { Dialog, Field, Import, Pop, Slide } from './parts.tsx'
import { MorePlaces } from './Places.tsx'
import { ImportAudio } from './samples/Samples.tsx'
import { giveFile, openWith } from './samples/import.ts'
import { SoundInfo } from './SoundInfo.tsx'
import { type PreviewAs, type Sort, landOn, openDialog, refocus, setUi, useNarrow, useUi } from './ui.ts'
import { CaretDown, DownloadSimple, Ear, GridFour, Info, MagnifyingGlass, Play, Star, Stop, X } from './signs.tsx'

const LABEL = { bank: 'Bank', genre: 'Genre', character: 'Character', made: 'Made with', voices: 'Plays' } as const
const sentence = (words: readonly string[]) => { const s = words.join(', ').toLowerCase().replace(/\b(fm|ebm|idm|uk)\b/g, (w) => w.toUpperCase()); return s && s[0].toUpperCase() + s.slice(1) }

/** The families as a bank of keys, each with its drawing. One lies down: the chosen one, or the first, which stands for all of them or for none. */
function Families({ value, onPick, none, nameOf }: { value: string; onPick: (family: string) => void; /** What the first key says. */ none: string; /** What it is called aloud. */ nameOf?: string }) {
  const box = useRef<HTMLDivElement>(null)
  // On a phone the bank is one row that slides, and the chosen key is always in it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: another choice is another key to bring into the row
  useEffect(() => {
    const b = box.current!, see = new ResizeObserver(() => { const k = b.querySelector<HTMLElement>('[aria-pressed="true"]'); if (k && b.scrollWidth > b.clientWidth) b.scrollLeft = k.offsetLeft - b.offsetLeft - (b.clientWidth - k.offsetWidth) / 2 })
    see.observe(b)
    return () => see.disconnect()
  }, [value])
  return <div className="families" role="group" aria-label="Family" ref={box}>
    <button type="button" aria-pressed={!value} aria-label={nameOf} onClick={() => onPick('')}><GridFour size={22} /><span>{none}</span></button>
    {CATEGORIES.map((c) => <button key={c} type="button" aria-pressed={c === value} onClick={() => onPick(c === value ? '' : c)}><Glyph name={c} size={22} /><span>{c}</span></button>)}
  </div>
}
/** One sound: its preview, its name, which loads it, and what else can be done with it. */
function Sound({ e, on, changed, i, tab, head, headed, removed }: { e: Entry; on: boolean; changed: boolean; i: number; tab: 0 | -1; /** The family that begins with this one, printed above it. */ head?: string; /** It stands under such a head. */ headed: boolean; removed: (i: number) => void }) {
  const playing = useStore((s) => s.previewing === e.id), fav = useUi((u) => u.favourites.includes(e.id)), [more, setMore] = useState(false), id = useId()
  const remove = async () => {
    if (!(await ask({ title: `Delete the sound “${e.name}”?`, text: 'It is taken off this device. This cannot be undone.', yes: 'Delete' }))) return
    try { await db.patches.delete(e.own!.id) } catch { return refuse() }
    await refreshOwn()
    say(`${e.name} deleted`)
    removed(i)
  }
  // The head of its family says it, and most descriptions begin with it.
  const plainKind = !(on && changed) && !e.own && e.tags.join(' ').toLowerCase().includes(e.category.toLowerCase())
  const copy = () => duplicate(e).then((name) => say(`Copied as ${name}`), refuse)
  /** Right shows what a sound is made of, Left puts it away. */
  const unfold = (k: React.KeyboardEvent) => { if ((k.key !== 'ArrowRight' && k.key !== 'ArrowLeft') || k.ctrlKey || k.metaKey || k.altKey) return; k.preventDefault(); setMore(k.key === 'ArrowRight') }
  return <li className={on ? 'on' : undefined}>
    {head && <p className="lib-family" aria-hidden="true"><Glyph name={head} size={18} />{head}</p>}
    <button type="button" tabIndex={tab} className={playing ? 'icon hear on' : 'icon hear'} aria-pressed={playing} aria-label={playing ? `Stop the preview of ${e.name}` : `Preview ${e.name}`} title={playing ? 'Stop preview' : 'Preview'} onClick={() => audition(e)}>{playing ? <Stop size={16} weight="fill" /> : <Play size={16} weight="fill" />}</button>
    <button type="button" tabIndex={tab} className="line sound" aria-pressed={on} onKeyDown={unfold} onClick={() => choose(e)}>
      <b>{e.name}</b><small className={headed && !e.own && !(on && changed) ? 'sr lib-known' : plainKind ? 'sr' : undefined}>{on && changed ? 'Changed' : e.own && e.category !== 'Yours' ? `Yours, ${e.category.toLowerCase()}` : e.category}</small>{/* The first words; About has them all. */}<span>{e.tags.length > 0 ? sentence(e.tags.slice(0, 2)) : e.about}</span>
    </button>
    <button type="button" tabIndex={tab} className="icon aside" aria-expanded={more} aria-controls={id} aria-label={`About ${e.name}`} title="About this sound" onClick={() => setMore(!more)}><Info size={18} /></button>
    <button type="button" tabIndex={tab} className="icon star aside" aria-pressed={fav} aria-label={`${e.name}, favourite`} title="Favourite" onClick={() => favour(e.id)}><Star size={18} weight={fav ? 'fill' : 'regular'} /></button>
    {more && <div id={id} className="line-more">
      {e.own && <div className="lib-own">
        <button type="button" className="word-key" aria-label={`Rename ${e.name}`} title="Name, kind and words" onClick={() => { setUi({ editing: e.own!.id }); openDialog('save') }}>Rename</button>
        <button type="button" className="word-key" aria-label={`Duplicate ${e.name}`} onClick={() => void copy()}>Duplicate</button>
        <button type="button" className="word-key" aria-label={`Delete ${e.name}`} onClick={() => void remove()}>Delete</button>
      </div>}
      <SoundInfo e={e} />
    </div>}
  </li>
}
/** Every sound, found by word, family and what it is for. Pressing one loads it; its play sign lets it be heard without loading it. */
export function Browser({ inside = false }: { inside?: boolean }) {
  const f = useFind(), set = useFind.setState, rows = useOwn((s) => s.rows), favourites = useUi((u) => u.favourites), recent = useUi((u) => u.recent), sort = useUi((u) => u.sort)
  const { entry, changed } = useOrigin(), current = entry?.id, focus = useStore((s) => s.focus), list = useRef<HTMLUListElement>(null), field = useRef<HTMLInputElement>(null), [at, setAt] = useState(-1), drawer = useId(), narrow = useNarrow()
  useEffect(() => { void refreshOwn(); return stopPreview }, [])
  const all = useMemo(() => [...rows, ...everything().filter((e) => !e.own)], [rows]), offer = useMemo(() => choices(all), [all])
  const found = useMemo(() => browse(all, f, favourites, recent, sort), [all, f, favourites, recent, sort])
  const used = NARROW.filter((k) => f[k]).length, narrowed = !!f.q || f.shelf !== 'All' || !!f.family || used > 0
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
  // The list opens where its sound is, and a new search begins at its top.
  const where = useRef({ q: f.q, family: f.family, shelf: f.shelf })
  useLayoutEffect(() => {
    const ul = list.current!, was = where.current, li = ul.querySelector<HTMLElement>(':scope > .on')
    if (was.q !== f.q || was.family !== f.family || was.shelf !== f.shelf) { where.current = { q: f.q, family: f.family, shelf: f.shelf }; ul.scrollTop = 0 } else if (li && !ul.scrollTop && ul.scrollHeight > ul.clientHeight) {
      // It lands on the top of a row, never in the middle of one.
      const to = li.offsetTop - ul.clientHeight / 3, top = [...ul.children].findLast((r) => (r as HTMLElement).offsetTop <= to) as HTMLElement | undefined
      ul.scrollTop = top ? Math.max(0, top.offsetTop - ul.offsetTop) : 0
    }
  }, [f.q, f.family, f.shelf])
  // In the order of the families each begins under its name; what is searched for says its family itself.
  const heads = sort === 'kind' && !f.q && !f.family && f.shelf === 'All', kin = (e?: Entry) => (e?.own ? 'Yours' : e?.category)
  const bank = <Families value={f.family} none="All" nameOf="All families" onPick={(family) => set({ family })} />
  const shelves = <div className="seg collection" role="group" aria-label="Collection">{SHELVES.map((c) => <button key={c} type="button" aria-pressed={c === f.shelf} title={c === 'Favourites' ? c : undefined} onClick={() => set({ shelf: c })}>{c === 'Favourites' ? <><Star size={18} /><span>{c}</span></> : c}</button>)}</div>
  const filter = <button type="button" className="word-key lib-filter" aria-expanded={f.open} aria-controls={f.open ? drawer : undefined} onClick={() => set({ open: !f.open })}>Narrow{used > 0 && <b>{used}<span className="sr"> in use</span></b>}<CaretDown size={12} weight="bold" className="turn" /></button>
  const more = <div className="lib-ways" role="group" aria-label="More for the list">
    <Pop label="Previews" text={narrow ? undefined : 'Previews'} icon={narrow ? <Ear size={20} /> : undefined}><Previews /></Pop>
    <Pop label="Files" text={narrow ? undefined : 'Files'} icon={narrow ? <DownloadSimple size={20} /> : undefined}><div className="lib-files"><Files own={rows} /></div></Pop>
    {!inside && <Pop label="More of the library" text="Library"><MorePlaces /></Pop>}
  </div>
  // Escape shuts the list that stands beside the instrument, and the focus goes back to the sound's name. The search field keeps its own Escape, which clears it; so does a menu that is open.
  const shut = (e: React.KeyboardEvent) => {
    if (e.key !== 'Escape' || inside || !useUi.getState().sounds || (e.target as HTMLElement).matches('input[type="search"]') || document.querySelector(':popover-open')) return
    e.preventDefault()
    setUi({ sounds: false })
    landOn(e, '.sound-name')
  }
  // biome-ignore lint/a11y/noStaticElementInteractions: only hears Escape from the controls inside
  return <div className="browser" onKeyDown={shut}>
    <div className="browser-top">
      {!inside && <h2 className="sr">Sounds</h2>}
      <div className="find-row">
      {/* One glass: the word that is looked for, and how many there are of it, or why there are none and the way back. */}
      <div className="find glass">
        <MagnifyingGlass size={18} />
        <input ref={field} id={inside ? undefined : 'find'} type="search" aria-label="Search sounds" placeholder="Name or word" value={f.q} onChange={(e) => set({ q: e.target.value })} onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); list.current?.querySelector<HTMLElement>('.sound')?.focus() } }} />
        <div className={found.length ? 'count' : 'count none'}><span role="status">{found.length === 1 ? '1 sound' : found.length ? `${found.length} sounds` : nothing}</span>{!inside && found.length > 0 && <span className="for-part">for {letter(focus)}</span>}{narrowed && <button type="button" title={found.length ? 'Show all' : undefined} onClick={() => { set(ANY); field.current?.focus() }}>{found.length ? <><X size={16} /><span className="sr">Show all</span></> : f.q ? 'Clear search' : 'Show all'}</button>}</div>
      </div>
      {narrow && more}
      </div>
      {!narrow && bank}
      <div className="lib-row">{shelves}{filter}</div>
      {f.open && <div id={drawer} className="lib-filters">
        {NARROW.map((k) => <Field key={k} label={LABEL[k]}>{(id) => <select id={id} value={f[k]} onChange={(e) => set({ [k]: e.target.value })}><option value="">Any</option>{offer[k].map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select>}</Field>)}
        <Field label="Order">{(id) => <select id={id} value={sort} onChange={(e) => setUi({ sort: e.target.value as Sort })}><option value="kind">By family</option><option value="name">By name</option><option value="newest">Your newest first</option></select>}</Field>
        {f.bank && <p className="lib-bank">{BANKS.find((b) => b.id === f.bank)!.about}</p>}
        {narrow && <button type="button" className="primary show-found" disabled={!found.length} onClick={() => { set({ open: false }); requestAnimationFrame(() => list.current?.focus({ preventScroll: true })) }}>{found.length === 1 ? 'Show 1 sound' : `Show ${found.length} sounds`}</button>}
      </div>}
    </div>
    <ul className="lines sounds" ref={list} tabIndex={-1} aria-label="Sounds" onKeyDown={walk} onFocus={(e) => { const li = (e.target as HTMLElement).closest('li'); if (li) setAt([...list.current!.children].indexOf(li)) }}>{found.map((e, i) => <Sound key={e.id} e={e} i={i} tab={i === stop ? 0 : -1} on={e.id === current} changed={changed} headed={heads} head={heads && kin(e) !== kin(found[i - 1]) ? kin(e) : undefined} removed={(n) => refocus(list.current, '.sound', n)} />)}</ul>
    <div className="lib-hands"><Running />{narrow && bank}{!narrow && more}</div>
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
/** Sounds come in from a file and go out into one. */
const Files = ({ own }: { own: Entry[] }) => <><Import label="Import sounds" icon={<DownloadSimple size={20} />} accept=".json,application/json,.zip,application/zip" onFile={(f) => void openWith(f).then(refreshOwn)} /><ImportAudio />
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
  const form = useId()
  return <Dialog title={row ? 'Change this sound’s details' : 'Save this sound'} kind="saving" foot={<>
    {!row && mine && <button type="button" className="word-key" onClick={() => void save(true)}>Replace “{mine.name}”</button>}
    <button type="submit" form={form} className="primary">{row ? 'Save details' : 'Save sound'}</button>
  </>}>
    <form id={form} className="save" onSubmit={(e) => { e.preventDefault(); void save(false) }}>
      <Field label="Name">{(id) => <input id={id} className="save-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />}</Field>
      <div className="save-family"><p aria-hidden="true">Family</p><Families value={kind === 'Yours' ? '' : kind} none="None" onPick={(k) => setKind(k || 'Yours')} /></div>
      <Field label="Words to find it by">{(id) => <input id={id} value={words} maxLength={200} placeholder="warm, slow, for the bridge" onChange={(e) => setWords(e.target.value)} />}</Field>
      {!row && <p className="help">It is kept in this browser, under Yours.{FACTORY_NAMES.includes(name.trim()) && ' The sounds that come with SYNTH-01 stay as they are, so yours gets a number after its name.'}</p>}
    </form>
  </Dialog>
}
