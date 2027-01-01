import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { READS } from '../../files/formats.ts'
import { noteName } from '../../music/theory.ts'
import type { ProjectPart } from '../../project/schema.ts'
import { FIRST_KEY, MAX_ZONES } from '../../sampling/zone.ts'
import { ask } from '../../state/ask.ts'
import { type Wanted, lacking, listed, room } from '../../state/bundle.ts'
import { type Recording, type Users, allRecordings, change, keysIn, removeRecordings, users } from '../../state/recordings.ts'
import { playWith, samples } from '../../state/sampling.ts'
import { stopPreview } from '../../state/engine.ts'
import { notify, say, state, useStore } from '../../state/store.ts'
import { MicPage } from '../editor/MicPage.tsx'
import { letter } from '../library.ts'
import { Field, Slide } from '../parts.tsx'
import { Target, useQuietEnd } from '../Places.tsx'
import { landOn, setUi, useCoarse, useNarrow, useUi } from '../ui.ts'
import { AUDIO, bring, bringOlder, changed, giveRecordings, hear, hearId, older, putInPlace, reason, useBring } from './import.ts'
import { editRecording, playedBy } from './editing.ts'
import { Wave } from './Wave.tsx'
import { count, rate, sides, size, time } from './words.ts'
import { CaretDown, Check, DownloadSimple, FileAudio, MagnifyingGlass, Microphone, PencilSimple, Play, Star, Stop, Tag, Trash, X } from '../signs.tsx'

/** Chooses audio files on the device, several at once. */
export function ImportAudio({ primary, label = 'Import audio' }: { primary?: boolean; label?: string }) {
  const ref = useRef<HTMLInputElement>(null)
  return <><button type="button" className={primary ? 'primary' : ''} aria-label={label} onClick={() => ref.current?.click()}><FileAudio size={18} /><span>{label}</span></button>
    <input ref={ref} type="file" hidden multiple accept={AUDIO} aria-label={label} onChange={(e) => { const all = [...(e.target.files ?? [])]; e.target.value = ''; void bring(all) }} /></>
}
const brief = (r: Recording) => `${time(r.frames / r.rate)}, ${sides(r.channels)}`, fine = (r: Recording) => `${rate(r.rate)}, ${size(r.size)}`
const pressed = (key: string) => useBring.setState((s) => ({ chosen: s.chosen.includes(key) ? s.chosen.filter((k) => k !== key) : [...s.chosen, key] }))
/** The instruments of the open project that use each recording, snapshots included, by letter. */
function playing(parts: readonly unknown[]): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const [i, x] of parts.entries()) for (const k of keysIn(x)) out.set(k, [...(out.get(k) ?? []), letter(i)])
  return out
}
/** Who plays a recording, in words, the open project first. */
function usedBy(keys: readonly string[], all: ReadonlyMap<string, Users>, open: ReadonlyMap<string, string[]>): string[] {
  const here = [...new Set(keys.flatMap((k) => open.get(k) ?? []))].sort(), of = (what: keyof Users) => [...new Set(keys.flatMap((k) => all.get(k)?.[what] ?? []))]
  const projects = of('projects'), sounds = of('sounds')
  return [
    ...(here.length ? [`the open project, in instrument ${listed(here, 8)}`] : []),
    ...(projects.length ? [`${projects.length === 1 ? 'the project' : 'the projects'} ${listed(projects)}`] : []),
    ...(sounds.length ? [`${sounds.length === 1 ? 'the sound' : 'the sounds'} ${listed(sounds)}`] : []),
  ]
}
async function remove(all: readonly Recording[]): Promise<boolean> {
  const keys = all.map((r) => r.key)
  try {
    const by = usedBy(keys, await users(state().projectId), playing(state().project.parts)), what = all.length === 1 ? `“${all[0].name}”` : `${all.length} recordings`, it = all.length === 1 ? 'It is' : 'They are'
    if (!(await ask({ title: `Delete ${what} from this device?`, text: `${by.length ? `${it} used by ${by.join('; and by ')}. ${all.length === 1 ? 'It' : 'They'} will be missing there. ` : ''}This cannot be undone.`, yes: 'Delete' }))) return false
    stopPreview()
    await removeRecordings(keys)
  } catch (e) { notify('error', reason(e)); return false }
  useBring.setState((s) => ({ chosen: s.chosen.filter((k) => !keys.includes(k)) }))
  say(all.length === 1 ? `${all[0].name} deleted` : `${all.length} recordings deleted`)
  changed()
  return true
}
/** What of its own an instrument would lose to another recording, in words. */
const instead = (p: ProjectPart) => (!samples(p) ? p.name : p.sampling ? listed([...new Set(p.sampling.zones.map((z) => z.name))], 2) : p.sampleKey ? p.sampleName || 'its sample' : '')
/** One recording: hearing it, choosing it, and what is known of it. */
function Row({ r, at, on, by, beside }: { r: Recording; /** Its place among the chosen, from 1, or 0. */ at: number; /** The chosen instrument plays it. */ on: boolean; by: string[]; /** The row that is next when this one goes. */ beside: () => HTMLElement | null | undefined }) {
  const playing = useStore((s) => s.previewing === hearId(r.key)), [more, setMore] = useState(false), id = useId(), focus = useStore((s) => s.focus), [name, setName] = useState(r.name), [tags, setTags] = useState(r.tags.join(', '))
  const save = (to: Parameters<typeof change>[1]) => change(r.key, to).then(changed, (e) => notify('error', reason(e)))
  // Each by itself: saving the name must not take back the words that are being typed meanwhile.
  const words = r.tags.join(', ')
  useEffect(() => setName(r.name), [r.name])
  useEffect(() => setTags(words), [words])
  const rename = () => { if (name.trim() && name !== r.name) void save({ name }); else setName(r.name) }, retag = () => { if (tags !== words) void save({ tags: tags.split(',') }) }
  const was = useStore((s) => instead(s.project.parts[s.focus])), edit = () => {
    if (!on) playWith([r], 'keyboard', focus)
    editRecording(r.key, () => useBring.setState({ back: r.key }))
  }
  // On a phone it would open under the bar at the lower edge.
  const inner = useRef<HTMLDivElement>(null)
  useEffect(() => { if (more) inner.current?.scrollIntoView({ block: 'nearest' }) }, [more])
  // A preview ends when the button that stops it goes away.
  useEffect(() => () => { if (state().previewing === hearId(r.key)) stopPreview() }, [r.key])
  return <li className={at ? 'chosen on' : undefined}>
    <button type="button" className={playing ? 'icon hear on' : 'icon hear'} aria-pressed={playing} aria-label={playing ? `Stop ${r.name}` : `Hear ${r.name}`} title={playing ? 'Stop' : 'Hear it as it is'} onClick={() => void hear(r)}>{playing ? <Stop size={16} weight="fill" /> : <Play size={16} weight="fill" />}</button>
    <button type="button" className="line rec-line" aria-pressed={at > 0} onClick={() => pressed(r.key)}>
      <span className="rec-pic"><Wave shape={r.shape} />{at > 0 && <i>{at}</i>}</span>
      <span className="rec-text"><b>{r.name}</b><small>{brief(r)}<span className="rec-fine">, {fine(r)}</span></small>{(on || r.tags.length > 0) && <small>{on && <span className="there"><Check size={14} weight="bold" /> In instrument {letter(focus)}{r.tags.length > 0 && <span className="sr">, </span>}</span>}{r.tags.join(', ')}</small>}</span>
    </button>
    <button type="button" className="icon star aside" aria-pressed={r.star} aria-label={`${r.name}, favourite`} onClick={() => void save({ star: !r.star })}><Star size={18} weight={r.star ? 'fill' : 'regular'} /></button>
    <button type="button" className="icon aside" aria-expanded={more} aria-controls={id} aria-label={`Name and words of ${r.name}`} title="Name, words, delete" onClick={() => setMore(!more)}><CaretDown size={18} className="turn" /></button>
    {more && <div id={id} ref={inner} className="line-more rec-more">
      <Field label="Name">{(x) => <input id={x} value={name} maxLength={80} autoComplete="off" onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => { if (e.key === 'Enter') rename() }} />}</Field>
      <Field label="Words to find it by">{(x) => <input id={x} value={tags} maxLength={300} autoComplete="off" placeholder="rain, field, low" onChange={(e) => setTags(e.target.value)} onBlur={retag} onKeyDown={(e) => { if (e.key === 'Enter') retag() }} />}</Field>
      <p><span className="rec-said">{brief(r)}, {fine(r)}. </span>{by.length ? `Used by ${by.join('; and by ')}.` : 'No project and no sound uses it.'} Added {new Date(r.added).toLocaleDateString()}.{r.channels === 2 ? ' It is kept in stereo and plays in mono for now.' : ''}{!on && was ? ` To be edited it takes the place of ${was} in instrument ${letter(focus)}; Undo brings that back.` : ''}</p>
      <div className="row">
        <button type="button" className="word-key" onClick={edit}><PencilSimple size={18} /> {on ? 'Edit' : `Play it in instrument ${letter(focus)} and edit it`}</button>
        <button type="button" className="word-key" onClick={() => void giveRecordings([r])}><DownloadSimple size={18} /> Save as WAV</button>
        <button type="button" className="word-key" onClick={() => { const next = beside(); void remove([r]).then((gone) => { if (gone) next?.focus() }) }}><Trash size={18} /> Delete</button>
      </div>
    </div>}
  </li>
}
/** What the last import has to say about single files. It stays until it is closed or another import begins. */
function Report() {
  const report = useBring((s) => s.report)
  if (!report) return null
  const { problems, notes } = report
  return <section className={problems.length ? 'warning said glass' : 'said glass'} aria-label="About the last import" role={problems.length ? 'alert' : 'status'}>
    <button type="button" className="icon" aria-label="Close this message" onClick={(e) => { useBring.setState({ report: null }); landOn(e, 'dialog[open] .rec-ways > [aria-label="Import audio"]', 'dialog[open] .no-recs button') }}><X size={18} /></button>
    {problems.length > 0 && <><p><b>{count(problems.length, 'file')} could not be imported</b></p><ul>{problems.map((p, i) => <li key={i}><b>{p.name}</b> {p.text}</li>)}</ul></>}
    {notes.length > 0 && <ul>{notes.map((p, i) => <li key={i}><b>{p.name}</b> {p.text}</li>)}</ul>}
  </section>
}
/** Recordings the open project plays and this device does not have. */
function Missing({ all }: { all: readonly Wanted[] }) {
  const input = useRef<HTMLInputElement>(null), [at, setAt] = useState<Wanted | null>(null)
  if (!all.length) return null
  return <section className="warning said glass" aria-label="Missing recordings">
    <p><b>{count(all.length, 'recording')} of the open project {all.length === 1 ? 'is' : 'are'} not on this device</b></p>
    <p>Choose the file {all.length === 1 ? 'it' : 'each'} came from, or another one to play in its place. Opening the project from a file made with Export also brings its recordings.</p>
    <ul className="gone">{all.map((w) => <li key={w.key}><span>{w.name}</span><button type="button" aria-label={`Choose a file for ${w.name}`} onClick={() => { setAt(w); input.current?.click() }}>Choose a file</button></li>)}</ul>
    <input ref={input} type="file" hidden accept={AUDIO} aria-label="File for a missing recording" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f && at) void putInPlace(at, f) }} />
  </section>
}
const NONE: Recording[] = []
type Shelf = 'All' | 'Favourites' | 'Unused'
type Order = 'newest' | 'name' | 'longest'
interface Known { rows: Recording[]; by: Map<string, Users>; older: number; free: number }
/** Everything the page shows, read again after each change. Null while it is read for the first time. */
function useKnown(): { known: Known | null; blocked: string } {
  const turn = useBring((s) => s.turn), id = useStore((s) => s.projectId), [known, setKnown] = useState<Known | null>(null), [blocked, setBlocked] = useState('')
  // biome-ignore lint/correctness/useExhaustiveDependencies: `turn` says that something was stored
  useEffect(() => {
    let over = false
    Promise.all([allRecordings(), users(id).catch(() => new Map<string, Users>()), older().then((x) => x.length, () => 0), room()])
      .then(([rows, by, old, free]) => { if (!over) { setKnown({ rows, by, older: old, free }); setBlocked('') } }, () => { if (!over) setBlocked('This browser is blocking storage, so recordings cannot be kept here. Allow this page to store data, or leave private browsing, then load the page again.') })
    return () => { over = true }
  }, [turn, id])
  return { known, blocked }
}
export function Samples() {
  const { known, blocked } = useKnown(), chosen = useBring((s) => s.chosen), turn = useBring((s) => s.turn), focus = useStore((s) => s.focus), project = useStore((s) => s.project), part = project.parts[focus]
  const [q, setQ] = useState(''), [shelf, setShelf] = useState<Shelf>('All'), [tag, setTag] = useState(''), [order, setOrder] = useState<Order>('newest'), list = useRef<HTMLUListElement>(null), [gone, setGone] = useState<Wanted[]>([]), [mic, setMic] = useState(false), loud = useUi((u) => u.previewLevel), narrow = useNarrow(), coarse = useCoarse()
  useQuietEnd()
  // biome-ignore lint/correctness/useExhaustiveDependencies: `turn` says that something was stored
  useEffect(() => { let over = false; void lacking(project).then((x) => { if (!over) setGone(x) }); return () => { over = true } }, [project.parts, turn])
  const rows = known?.rows ?? NONE, open = useMemo(() => playing(project.parts), [project.parts]), inUse = useMemo(() => new Set([...open.keys(), ...(known?.by.keys() ?? [])]), [open, known])
  const tags = useMemo(() => [...new Set(rows.flatMap((r) => r.tags))].sort((a, b) => a.localeCompare(b)), [rows])
  const found = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const some = rows.filter((r) => (shelf === 'All' || (shelf === 'Favourites' ? r.star : !inUse.has(r.key))) && (!tag || r.tags.includes(tag)) && words.every((w) => `${r.name} ${r.tags.join(' ')}`.toLowerCase().includes(w)))
    return order === 'name' ? some.sort((a, b) => a.name.localeCompare(b.name)) : order === 'longest' ? some.sort((a, b) => b.frames / b.rate - a.frames / a.rate) : some
  }, [rows, q, shelf, tag, order, inUse])
  const mine = useMemo(() => playedBy(part), [part]), picked = chosen.flatMap((k) => rows.find((r) => r.key === k) ?? []), narrowed = !!q || shelf !== 'All' || !!tag
  const all = () => { setQ(''); setShelf('All'); setTag('') }, none = () => useBring.setState({ chosen: [] })
  /** Gives a row the focus at once: a moment later the list may have been read again, and its rows have moved up. */
  const near = (i: number) => list.current?.querySelectorAll<HTMLElement>('.rec-line')[i]?.focus()
  const leave = (gone: boolean) => { const first = found.findIndex((r) => chosen.includes(r.key)), rest = found.flatMap((r, i) => (chosen.includes(r.key) ? [] : [i])); near(gone ? rest.find((i) => i > first) ?? rest.at(-1) ?? -1 : Math.max(0, first)) }
  const fresh = useBring((s) => s.fresh)
  useEffect(() => {
    if (!fresh.length || !rows.some((r) => fresh.includes(r.key))) return
    const at = found.findIndex((r) => fresh.includes(r.key))
    // Looked for among others: everything is shown again, and this runs once more.
    if (at < 0) { setQ(''); setShelf('All'); setTag(''); return }
    // No further than needed, so that what the import had to say stays in view above.
    list.current?.children[at]?.scrollIntoView({ block: 'nearest' })
    useBring.setState({ fresh: [] })
  }, [fresh, rows, found])
  const back = useBring((s) => s.back)
  useEffect(() => {
    const at = back ? found.findIndex((r) => r.key === back) : -1
    if (at < 0) return
    list.current?.children[at]?.querySelector<HTMLElement>('.rec-line')?.focus()
    useBring.setState({ back: '' })
  }, [back, found])
  // With the last recording gone, the way to another one comes next.
  const nothing = q || tag || shelf === 'All' ? 'No sample fits all of this.' : shelf === 'Favourites' ? 'No favourites yet. Press the star beside a sample to keep it here.' : 'Every sample is used by a project or a sound.'
  const had = useRef(false)
  useEffect(() => {
    if (had.current && !rows.length && document.activeElement === document.body) document.querySelector<HTMLElement>('dialog[open] .no-recs button')?.focus()
    had.current = rows.length > 0
  }, [rows])
  if (blocked) return <div className="warning said glass" role="alert"><p>{blocked}</p></div>
  if (!known) return <p role="status">Reading your samples</p>
  const byMic = <button type="button" className="by-mic" aria-label="Record with the microphone" onClick={() => setMic(true)}><Microphone size={18} /><span>Record</span></button>
  // On a small screen the ways in lie under the thumb, until something is chosen and what can be done with it takes their place.
  const low = narrow && !picked.length, ways = <div className={low ? 'rec-ways low' : 'rec-ways'} role="group" aria-label="Add samples">{byMic}<ImportAudio primary={!picked.length} /></div>
  if (mic) return <><Target /><MicPage onBack={() => { setMic(false); landOn({ detail: 0 }, 'dialog[open] .by-mic') }} onKept={(r, use) => {
    if (use !== 'no') { playWith([r], 'keyboard', focus); notify('info', `Instrument ${letter(focus)} plays ${r.name}, over the whole keyboard.`) } else say(`${r.name} is in your samples`)
    useBring.setState({ chosen: [r.key], fresh: [r.key] })
    changed()
    setMic(false)
  }} /></>
  return <>
    <Target />
    <Report /><Missing all={gone} />
    {known.older > 0 && <div className="said glass"><p>{count(known.older, 'sample')} you imported before version 2.3 {known.older === 1 ? 'is' : 'are'} not in this list yet. Projects play {known.older === 1 ? 'it' : 'them'} all the same.</p><button type="button" onClick={() => void bringOlder()}>Add {known.older === 1 ? 'it' : 'them'} to the list</button></div>}
    {!rows.length ? <div className="no-recs">
      {/* An empty tape: the line is at rest, and waits. */}
      <div className="drop-here glass"><h3>No samples yet</h3><p>{coarse ? 'Import audio, or record something.' : 'Drop audio here, or anywhere on the page.'}</p></div>
      <div className="no-recs-do"><p>It reads {READS}. Everything stays on this device.</p>{byMic}<ImportAudio primary /></div>
      <ul className="then"><li><b>One recording</b> plays over the whole keyboard, at the pitch of each key.</li><li><b>Several at once</b> lie on the pads as a kit, one on each.</li><li><b>A loop</b> can be cut into slices, each on a key of its own.</li></ul>
    </div> : <>
      <div className="rec-top">
        <div className="find glass">
          <MagnifyingGlass size={18} />
          <input type="search" autoComplete="off" aria-label="Search samples" placeholder="Name or word" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className={found.length ? 'count' : 'count none'}><span role="status">{found.length ? count(found.length, 'sample') : nothing}</span>{narrowed && <button type="button" title={found.length ? 'Show all' : undefined} onClick={(e) => { all(); landOn(e, 'dialog[open] .rec-top [type="search"]') }}>{found.length ? <><X size={16} /><span className="sr">Show all</span></> : 'Show all'}</button>}</div>
        </div>
        {!low && ways}
      </div>
      <div className="rec-shelves">
        <div className="seg" role="group" aria-label="Collection">{(['All', 'Favourites', 'Unused'] as const).map((s) => <button key={s} type="button" aria-pressed={s === shelf} title={s === 'Favourites' ? s : undefined} onClick={() => setShelf(s)}>{s === 'Favourites' ? <><Star size={18} /><span>{s}</span></> : s}</button>)}</div>
        {found.length > 1 && found.some((r) => !chosen.includes(r.key)) && <button type="button" className="word-key rec-all" onClick={(e) => { useBring.setState({ chosen: [...picked.map((r) => r.key), ...found.filter((r) => !chosen.includes(r.key)).map((r) => r.key)] }); landOn(e, 'dialog[open] .picked .primary') }}>Choose all</button>}
        <span className="rec-order">{tags.length > 0 && <select aria-label="Word" value={tags.includes(tag) ? tag : ''} onChange={(e) => setTag(e.target.value)}><option value="">Any word</option>{tags.map((t) => <option key={t}>{t}</option>)}</select>}
          <select aria-label="Order" value={order} onChange={(e) => setOrder(e.target.value as Order)}><option value="newest">Newest first</option><option value="name">By name</option><option value="longest">Longest first</option></select></span>
      </div>
      <ul className="lines recs" ref={list} tabIndex={-1} aria-label="Samples">{found.map((r, i) => <Row key={r.key} r={r} at={chosen.indexOf(r.key) + 1} on={mine.has(r.key)} by={usedBy([r.key], known.by, open)} beside={() => list.current?.children[i + 1 < found.length ? i + 1 : i - 1]?.querySelector<HTMLElement>('.rec-line')} />)}</ul>
      <details className="rec-foot"><summary>Space and volume</summary>
        <p>{count(rows.length, 'sample')} {rows.length === 1 ? 'takes' : 'take'} {size(rows.reduce((n, r) => n + r.size, 0))}.{Number.isFinite(known.free) ? ` This browser has room for about ${size(known.free)} more.` : ''} Everything stays on this device. Clearing site data removes it, so export the projects you want to keep: their files bring their recordings along.</p>
        <Slide label="Volume of listening" value={loud} min={0.1} max={1} step={0.05} text={`${Math.round(loud * 100)}%`} onChange={(v) => setUi({ previewLevel: v })} />
      </details>
      {low && ways}
    </>}
    {picked.length > 0 && <Chosen picked={picked} none={none} leave={leave} />}
  </>
}
/** What can be done with the chosen recordings. Nothing is put into an instrument before this is pressed. */
function Chosen({ picked, none, leave }: { picked: Recording[]; none: () => void; /** This bar goes away: gives the focus to the first of them in the list, or beside it when they are `gone`. */ leave: (gone: boolean) => void }) {
  const focus = useStore((s) => s.focus), part = useStore((s) => s.project.parts[s.focus]), one = picked.length === 1, room = Math.min(MAX_ZONES, 128 - FIRST_KEY), used = Math.min(room, picked.length)
  const was = instead(part), playing = playedBy(part).size > 0, same = playing && (one ? part.sampling?.zones.length === 1 && part.sampling.zones[0].key === picked[0].key : part.sampling?.zones.map((z) => z.key).join() === picked.slice(0, room).map((r) => r.key).join())
  const put = () => {
    if (same) return
    playWith(picked, one ? 'keyboard' : 'kit', focus)
    notify('info', one ? `Instrument ${letter(focus)} plays ${picked[0].name}, over the whole keyboard.` : `Instrument ${letter(focus)} has a kit of ${used} samples, from ${noteName(FIRST_KEY)} up.`)
  }
  const [words, setWords] = useState<string | null>(null), adds = (words ?? '').split(',').map((t) => t.trim()).filter(Boolean)
  const tag = async () => {
    if (!adds.length) return
    try { for (const r of picked) await change(r.key, { tags: [...r.tags, ...adds] }) } catch (e) { return notify('error', reason(e)) }
    say(`${listed(adds)} added to ${count(picked.length, 'sample')}`)
    setWords(null)
    changed()
  }
  const most = picked.length > room ? `first ${room} of ${picked.length}` : ''
  const brief = [most, same ? `${one ? 'plays' : 'play'} in ${letter(focus)}` : was ? `replaces ${was}` : one ? 'over the whole keyboard' : `a key each from ${noteName(FIRST_KEY)} up`].filter(Boolean).join(', ')
  return <section className={one ? 'picked one' : 'picked'} aria-label="Chosen samples">
    <p><b>{one ? picked[0].name : `${picked.length} chosen`}</b> <span className="full">{same ? `Instrument ${letter(focus)} plays ${most ? `the ${most}` : one ? 'it' : 'them'}.` : <>{one ? `Plays over the whole keyboard, and as it was recorded on ${noteName(picked[0].marks?.root ?? 60)}.${picked[0].marks?.loop ? ' It goes round in the loop its file came with.' : ''}` : `Each gets a key of its own from ${noteName(FIRST_KEY)} up, in the order you chose them.`}{picked.length > room ? ` There are keys for the first ${room}.` : ''}{was ? ` It takes the place of ${was}; Undo brings that back.` : ''}</>}</span><span className="brief">{brief}</span></p>
    <div className="picked-signs">
      {!one && <><button type="button" className="icon" aria-label="Save the chosen samples as files" title="All of them as WAV files, in one ZIP" onClick={() => void giveRecordings(picked)}><DownloadSimple size={20} /></button>
        <button type="button" className="icon" aria-label="Add words to the chosen samples" title="Add words to find them by" aria-expanded={words !== null} onClick={() => setWords(words === null ? '' : null)}><Tag size={20} /></button></>}
      <button type="button" className="icon bin" aria-label="Delete the chosen samples" title="Delete" onClick={(e) => { const keys = !e.detail; void remove(picked).then((gone) => { if (gone && keys) leave(true) }) }}><Trash size={20} /></button>
      <button type="button" className="icon" aria-label="Choose none" title="Choose none" onClick={(e) => { if (!e.detail) leave(false); none() }}><X size={20} /></button>
    </div>
    <div className="picked-do">
      {one && <button type="button" className="word-key" aria-label={`Edit and cut ${picked[0].name}`} title={same ? 'Start, end, loop and slices' : `Plays it in instrument ${letter(focus)}, and opens the editor`} onClick={() => { put(); editRecording(picked[0].key, () => useBring.setState({ back: picked[0].key })) }}><PencilSimple size={18} /><span>Edit and cut</span></button>}
      <button type="button" className="primary" aria-disabled={same || undefined} onClick={put}>{one ? `Play it in instrument ${letter(focus)}` : `Make a kit in instrument ${letter(focus)}`}</button>
    </div>
    {!one && words !== null && <form className="tag-all" onSubmit={(e) => { e.preventDefault(); void tag() }}><Field label={`Words to add to all ${picked.length}`}>{(x) => <input id={x} value={words} maxLength={300} autoComplete="off" placeholder="rain, field" ref={(el) => { if (el && document.activeElement?.closest('.picked-signs')) el.focus() }} onChange={(e) => setWords(e.target.value)} />}</Field><button type="submit" disabled={!adds.length}>Add</button></form>}
  </section>
}
