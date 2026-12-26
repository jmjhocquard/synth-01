import { Copy } from '@phosphor-icons/react/dist/csr/Copy'
import { Trash } from '@phosphor-icons/react/dist/csr/Trash'
import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { DEMOS, DEMO_LICENCE, songFacts, starter } from '../content/demos.ts'
import { TEMPLATES } from '../content/templates.ts'
import { type Project, parseProject } from '../project/schema.ts'
import { type ProjectRow, db, deleteProject, duplicateProject, openStored } from '../state/db.ts'
import { saveCopy, saveNow } from '../state/engine.ts'
import { edit, endGesture, notify, openProject, say, state, useStore } from '../state/store.ts'
import { ProjectPicture, SongPicture } from './Drawing.tsx'
import { refuse } from './library.ts'
import { away } from './Menu.tsx'
import { Field, Import } from './parts.tsx'
import { openWith } from './samples/import.ts'
import { openDialog, refocus } from './ui.ts'

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
/** Leaves the open project once it is safe, then closes the library. */
const leave = (go: () => void | Promise<void>) => away(async () => { await go(); openDialog(null) })
const brief = (p: Project) => { const notes = p.parts.reduce((n, x) => n + x.patterns.reduce((m, q) => m + q.notes.length, 0), 0); return `${p.tempo} BPM, ${notes ? `${notes} ${notes === 1 ? 'note' : 'notes'}` : 'no notes yet'}` }

/** The songs that come with the instrument. */
export function Songs() {
  const songs = useMemo(() => DEMOS.map((d) => { const project = d.build(); return { ...d, project, ...songFacts(project) } }), []), open = useStore((s) => s.project.name)
  return <>
    <ul className="songs works">{songs.map((d) => <li key={d.id}>
      <button type="button" className="card" aria-pressed={d.name === open} onClick={() => void leave(() => openProject(d.build(), null))}><b>{d.name}</b><small>{d.style}</small><SongPicture project={d.project} /><span>{d.about}</span></button>
      <dl><div><dt>Tempo</dt><dd>{d.tempo} BPM</dd></div><div><dt>Key</dt><dd>{d.key}</dd></div><div><dt>Length</dt><dd>{clock(d.seconds)}</dd></div></dl>
      <p><b>Listen for</b> {d.listen}</p>
      <p><b>Try</b> {d.look}</p>
      {d.after && <p className="help">After {d.after}.</p>}
    </li>)}</ul>
    <p className="help">All songs were written or arranged for SYNTH-01 and may be used and changed under {DEMO_LICENCE}.</p>
  </>
}
/** The open project, and those kept on this device. */
export function Projects() {
  const [rows, setRows] = useState<ProjectRow[] | null>(null), id = useStore((s) => s.projectId), name = useStore((s) => s.project.name), notes = useStore((s) => s.project.notes), list = useRef<HTMLUListElement>(null)
  const refresh = () => db.projects.orderBy('updated').reverse().toArray().then((all) => flushSync(() => setRows(all)), refuse)
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once on open
  useEffect(() => { void (state().saved === 'clean' ? refresh() : saveNow().then(refresh)) }, [])
  const remove = async (r: ProjectRow, i: number) => {
    if (!confirm(`Delete "${r.name}" from this device? This cannot be undone.`)) return
    try { await deleteProject(r.id, state().project) } catch { return refuse() }
    await refresh()
    say(`${r.name} deleted`)
    refocus(list.current, '.card', i)
  }
  return <>
    <div className="this-one">
      <Field label="Name">{(x) => <input id={x} value={name} maxLength={80} onChange={(e) => edit('name', (p) => ({ ...p, name: e.target.value }))} onBlur={endGesture} />}</Field>
      <Field label="Notes">{(x) => <textarea id={x} rows={2} value={notes} maxLength={2000} onChange={(e) => edit('notes', (p) => ({ ...p, notes: e.target.value }))} onBlur={endGesture} />}</Field>
    </div>
    <div className="row"><button type="button" onClick={() => void saveCopy().then((ok) => (ok ? refresh() : undefined))}>Save a copy</button>
      <button type="button" onClick={() => void leave(() => openProject(starter(), null))}>New project</button>
      <Import label="Open a project or MIDI file" accept=".json,application/json,.zip,application/zip,.mid,.midi,audio/midi" onFile={(f) => void openWith(f).then(() => openDialog(null))} /></div>
    <h3>On this device</h3>
    {rows?.length ? <ul className="list kept-projects" ref={list} tabIndex={-1} aria-label="Projects on this device">{rows.map((r, i) => <li key={r.id}>
      <button type="button" className={r.id === id ? 'card on' : 'card'} aria-pressed={r.id === id} onClick={() => void leave(async () => {
        try { const p = await openStored(r.id); if (p) openProject(p, r.id) } catch (e) { notify('error', e instanceof Error ? e.message : 'That project could not be opened.') }
      })}><b>{r.name || 'Untitled'}</b><span>{new Date(r.updated).toLocaleString()}</span><Glance row={r} /></button>
      <button type="button" className="icon" aria-label={`Duplicate ${r.name}`} title="Duplicate" onClick={() => void duplicateProject(r.id).then(async (n) => { await refresh(); if (n) say(`${n} added`) }, refuse)}><Copy size={18} /></button>
      {r.id !== id && <button type="button" className="icon" aria-label={`Delete ${r.name}`} title="Delete" onClick={() => void remove(r, i)}><Trash size={18} /></button>}
    </li>)}</ul> : rows && <p>Projects save themselves here as you work.</p>}
    <p className="help">Everything stays in this browser. Clearing site data removes it, so export anything you want to keep. The file of a project brings its recordings along.</p>
  </>
}
/** What is stored may be damaged or from another version, so it is read as carefully as a file. */
function Glance({ row }: { row: ProjectRow }) {
  const p = useMemo(() => { try { return parseProject(row.data) } catch { return null } }, [row])
  return p ? <><span>{brief(p)}</span><ProjectPicture project={p} /></> : <span>It cannot be read.</span>
}
/** Ways to begin. All of them are silent. */
export function New() {
  return <>
    <ul className="songs begin">{TEMPLATES.map((t) => <li key={t.id}>
      <button type="button" className="card" onClick={() => void leave(() => openProject(t.build(), null))}><b>{t.name}</b><span>{t.about}</span></button>
      <ol className="seats">{t.ready.map((n, i) => <li key={n}><b aria-hidden="true">{String.fromCharCode(65 + i)}</b> {n}</li>)}</ol>
    </li>)}</ul>
    <p className="help">Nothing plays until you do. To begin with music that is there already, choose one of the Songs.</p>
  </>
}
