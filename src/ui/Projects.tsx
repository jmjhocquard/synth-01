import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { DEMOS, DEMO_LICENCE, songFacts, starter } from '../content/demos.ts'
import { TEMPLATES } from '../content/templates.ts'
import { sizeText } from '../audio/plan.ts'
import { A4, type Project, parseProject } from '../project/schema.ts'
import { FileProblem } from '../files/problem.ts'
import { backupFile } from '../state/backup.ts'
import { listed } from '../state/bundle.ts'
import { type ProjectRow, type Version, bringBack, db, deleteProject, duplicateProject, freeName, openStored, versionsOf } from '../state/db.ts'
import { download, saveCopy, saveNow } from '../state/engine.ts'
import { edit, endGesture, notify, openProject, say, state, useStore } from '../state/store.ts'
import { ProjectPicture, SongPicture } from './Drawing.tsx'
import { refuse } from './library.ts'
import { away } from './Menu.tsx'
import { Act, Count, Field, Import } from './parts.tsx'
import { busy, openWith, reason, stopped } from './samples/import.ts'
import { openDialog, refocus } from './ui.ts'
import { ArrowCounterClockwise, ClockCounterClockwise, Copy, DownloadSimple, FilePlus, FolderOpen, Plus, Trash } from './signs.tsx'

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
/** Leaves the open project once it is safe, then closes the library. */
const leave = (go: () => void | Promise<void>) => away(async () => { await go(); openDialog(null) })
/** Opens a new project under a name of its own, so that two of them can be told apart, and closes the library. */
export const openNew = (build: () => Project, name?: string) => away(async () => {
  const p = build(), was = state().project, called = await freeName(name ?? p.name).catch(() => name ?? p.name), go = () => { openProject({ ...p, name: called }, null); openDialog(null) }
  // Somebody may have played on while the names were read.
  if (state().project === was) go(); else await away(go)
})
/** Projects deleted since the page was opened. */
const bin = new Map<string, ProjectRow>()
const brief = (p: Project) => { const notes = p.parts.reduce((n, x) => n + x.patterns.reduce((m, q) => m + q.notes.length, 0), 0); return `${p.tempo} BPM, ${notes ? `${notes} ${notes === 1 ? 'note' : 'notes'}` : 'no notes yet'}` }

/** The songs that come with the instrument. */
export function Songs() {
  const songs = useMemo(() => DEMOS.map((d) => { const project = d.build(); return { ...d, project, ...songFacts(project) } }), []), open = useStore((s) => s.project.name)
  return <>
    <ul className="songs">{songs.map((d) => <li key={d.id}>
      <button type="button" className="song" aria-pressed={d.name === open} onClick={() => void leave(() => openProject(d.build(), null))}><SongPicture project={d.project} /><b>{d.name}</b><small>{d.style}</small><span>{d.about}</span></button>
      <dl><div><dt>Tempo</dt><dd>{d.tempo} BPM</dd></div><div><dt>Key</dt><dd>{d.key}</dd></div><div><dt>Length</dt><dd>{clock(d.seconds)}</dd></div></dl>
      <p><b>Listen for</b> {d.listen}</p>
      <p><b>Try</b> {d.look}</p>
      {d.after && <p className="help">After {d.after}.</p>}
    </li>)}</ul>
    <p className="help">All songs were written or arranged for SYNTH-01 and may be used and changed under {DEMO_LICENCE}.</p>
  </>
}
/** The open project at a glance, large: which instrument plays when. */
const OpenPicture = () => <ProjectPicture project={useStore((s) => s.project)} />
/** The open project, and those kept on this device. */
export function Projects() {
  const [rows, setRows] = useState<ProjectRow[] | null>(null), id = useStore((s) => s.projectId), name = useStore((s) => s.project.name), notes = useStore((s) => s.project.notes), list = useRef<HTMLUListElement>(null)
  const [old, setOld] = useState<ReadonlyMap<string, Version[]>>(new Map()), [shown, setShown] = useState('')
  const refresh = async () => {
    try {
      const all = await db.projects.orderBy('updated').reverse().toArray(), before = new Map<string, Version[]>()
      for (const r of all) { const v = await versionsOf(r.id); if (v.length) before.set(r.id, v) }
      flushSync(() => { setRows(all); setOld(before) })
    } catch { refuse() }
  }
  const open = (v: Version, r: ProjectRow) => leave(() => {
    try { openProject({ ...parseProject(v.data), name: `${r.name.slice(0, 50)} (${when(v.at)})` }, null) } catch (e) { notify('error', e instanceof Error ? e.message : 'That version could not be opened.'); return }
    notify('info', 'The earlier version is open as a project of its own. The later one is as it was.')
  })
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once on open
  useEffect(() => { void (state().saved === 'clean' ? refresh() : saveNow().then(refresh)) }, [])
  const remove = async (r: ProjectRow, i: number) => {
    try { const d = await deleteProject(r.id, state().project); if (d) bin.set(r.id, d) } catch { return refuse() }
    await refresh()
    say(`${r.name} deleted. It can be brought back until you close this page.`)
    refocus(list.current, '.line, .back', i)
  }
  const back = async (d: ProjectRow, i: number) => {
    let called = ''
    try { called = await bringBack(d) } catch { return refuse() }
    bin.delete(d.id)
    await refresh()
    say(`${called} is back`)
    refocus(list.current, '.line, .back', i)
  }
  const all = [...(rows ?? []).map((r) => ({ r, d: undefined as ProjectRow | undefined })), ...[...bin.values()].filter((d) => !rows?.some((r) => r.id === d.id)).map((d) => ({ r: d, d }))].sort((a, b) => b.r.updated - a.r.updated)
  return <div className="desk">
    <section className="this-one" aria-label="The open project">
      <div className="open-glass glass"><OpenPicture /><input className="open-name" aria-label="Name" value={name} maxLength={80} placeholder="Untitled" onChange={(e) => edit('name', (p) => ({ ...p, name: e.target.value }))} onBlur={endGesture} /></div>
      <Field label="Notes">{(x) => <textarea id={x} rows={3} value={notes} maxLength={2000} placeholder="Whatever you want to remember about it" onChange={(e) => edit('notes', (p) => ({ ...p, notes: e.target.value }))} onBlur={endGesture} />}</Field>
      <Tuning />
      <Act icon={<Copy size={18} />} onClick={() => void saveCopy().then((ok) => (ok ? refresh() : undefined))}>Save a copy</Act>
    </section>
    <section className="stock" aria-label="Kept projects">
      <div className="acts">
        <Act icon={<FilePlus size={20} />} onClick={() => void openNew(starter)}>New project</Act>
        <Import label="Open a project or MIDI file" icon={<FolderOpen size={20} />} accept=".json,application/json,.zip,application/zip,.mid,.midi,audio/midi" onFile={(f) => void openWith(f).then(() => openDialog(null))} /></div>
      <h3>On this device</h3>
      {rows && all.length ? <ul className="lines kept-projects" ref={list} tabIndex={-1} aria-label="Projects on this device">{all.map(({ r, d }, i) => d ? <li key={r.id} className="gone"><span><b>{r.name || 'Untitled'}</b> deleted. It can come back until you close this page.</span><Act className="back" icon={<ArrowCounterClockwise size={18} />} aria-label={`Bring back ${r.name}`} onClick={() => void back(d, i)}>Bring it back</Act></li> : <li key={r.id} className={r.id === id ? 'on' : undefined}>
        <button type="button" className="line" aria-pressed={r.id === id} onClick={() => void leave(async () => {
          try { const p = await openStored(r.id); if (p) openProject(p, r.id) } catch (e) { notify('error', e instanceof Error ? e.message : 'That project could not be opened.') }
        })}><Glance row={r} /></button>
        <button type="button" className="icon" aria-label={`Duplicate ${r.name}`} title="Duplicate" onClick={() => void duplicateProject(r.id).then(async (n) => { await refresh(); if (n) say(`${n} added`) }, refuse)}><Copy size={18} /></button>
        {old.has(r.id) && <button type="button" className="icon" aria-label={`Earlier versions of ${r.name}`} title="Earlier versions" aria-expanded={shown === r.id} onClick={() => setShown(shown === r.id ? '' : r.id)}><ClockCounterClockwise size={18} /></button>}
        {r.id !== id && <button type="button" className="icon" aria-label={`Delete ${r.name}`} title="Delete" onClick={() => void remove(r, i)}><Trash size={18} /></button>}
        {shown === r.id && <ul className="earlier" aria-label={`Earlier versions of ${r.name}`}>{[...(old.get(r.id) ?? [])].reverse().map((v) => <li key={v.at}><span>{when(v.at)}<small>{about(v.data)}</small></span><button type="button" className="word-key" aria-label={`Open the version of ${when(v.at)}`} onClick={() => void open(v, r)}>Open</button></li>)}</ul>}
      </li>)}</ul> : <p className="none-kept" role="status">{rows ? 'Projects save themselves here as you work. New project, above, makes the first one.' : 'Reading your projects'}</p>}
      <div className="backup"><Act icon={<DownloadSimple size={20} />} onClick={() => void backup()}>Save a backup</Act><Room rows={rows} />
        <p className="help">Everything stays in this browser, and clearing site data removes it. A backup is one file with all projects, your own sounds and all samples. Open it here or on another device, as you open a project: it adds what is missing and replaces nothing.</p></div>
    </section>
  </div>
}
/** How much of this device the instrument takes for projects, sounds and recordings. */
function Room({ rows }: { rows: unknown }) {
  const [used, setUsed] = useState(0)
  // biome-ignore lint/correctness/useExhaustiveDependencies: what is kept changes with the list
  useEffect(() => { let here = true; void navigator.storage?.estimate?.().then((e) => { if (here) setUsed(e.usage ?? 0) }, () => {}); return () => { here = false } }, [rows])
  return used > 0 ? <p className="room">{sizeText(used)} used on this device</p> : null
}
/** What the project is tuned to. 440 is the same as saying nothing, so that a project nobody tuned stays as it was written. */
function Tuning() {
  const a4 = useStore((s) => s.project.a4 ?? 440)
  return <div className="tuned" title="The pitch of the A above middle C. Synthesizers and recordings follow it; drums and slices with a key of their own stay as they are."><Count row label="Tuning of A4, Hz" value={a4} min={A4[0]} max={A4[1]} step={0.1} onLeave={endGesture}
    onChange={(v) => edit('a4', ({ a4: _, ...p }) => (v === 440 ? p : { ...p, a4: Math.round(v * 10) / 10 }))} />
    {a4 !== 440 && <button type="button" className="word-key" title="Back to 440" onClick={() => { endGesture(); edit('', ({ a4: _, ...p }) => p) }}>440</button>}</div>
}
/** A day and a time, short. */
const when = (at: number) => new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const about = (data: Version['data']) => { try { return brief(parseProject(data)) } catch { return 'It cannot be read.' } }
async function backup() {
  if (state().saved !== 'clean' && !(await saveNow())) return
  const got = await busy('Saving a backup of everything', (w) => backupFile(w)).catch((e) => { if (!stopped(e)) notify('error', e instanceof FileProblem && e.why === 'large' ? 'All of it is more than fits into one file, which is 4 GB. Save large projects one by one with Export.' : reason(e)); return null })
  if (!got) return
  download(got.data, got.name, got.data.type)
  const n = (k: number, one: string) => `${k} ${one}${k === 1 ? '' : 's'}`
  notify(got.missing.length || got.damaged.length ? 'error' : 'info', `The backup holds ${n(got.projects, 'project')}, ${n(got.sounds, 'sound')} and ${n(got.recordings, 'sample')}.${got.missing.length ? ` It is without ${listed(got.missing)}, whose sound is not stored in this browser.` : ''}${got.damaged.length ? ` Damaged here and left out: ${listed(got.damaged)}.` : ''}`)
}
/** What is stored may be damaged or from another version, so it is read as carefully as a file. */
function Glance({ row }: { row: ProjectRow }) {
  const p = useMemo(() => { try { return parseProject(row.data) } catch { return null } }, [row])
  return <>{p ? <ProjectPicture project={p} /> : <span className="no-pic">?</span>}<b>{row.name || 'Untitled'}</b><small>{when(row.updated)}, {p ? brief(p) : 'it cannot be read'}</small></>
}
/** Ways to begin. All of them are silent. */
export function New() {
  return <>
    <ul className="songs begin">{TEMPLATES.map((t) => <li key={t.id}>
      <button type="button" className="song" onClick={() => void openNew(t.build, t.id === 'blank' ? undefined : t.name)}><b>{t.name}</b><Plus size={20} /><span>{t.about}</span></button>
      <ol className="seats">{t.ready.map((n, i) => <li key={n}><b aria-hidden="true">{String.fromCharCode(65 + i)}</b> {n}</li>)}</ol>
    </li>)}</ul>
    <p className="help">Nothing plays until you do. To begin with music that is there already, choose one of the Songs.</p>
  </>
}
