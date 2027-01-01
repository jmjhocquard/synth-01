import { useEffect, useMemo, useRef, useState } from 'react'
import { USER_SAMPLE } from '../../dsp/samples.ts'
import { addCut, cutAt, dropCut, equalParts, moveCut } from '../../sampling/slices.ts'
import { WAYS, type WayId, goWay, swap, wayOf, whyNot, withMore } from '../../sampling/ways.ts'
import { LEAST, MAX_ZONES, type Sampling, type Zone } from '../../sampling/zone.ts'
import { noteName } from '../../music/theory.ts'
import { stopPreview } from '../../state/engine.ts'
import type { Recording } from '../../state/recordings.ts'
import { playWith, zonesToEdit } from '../../state/sampling.ts'
import { letterOf, notify, placeOf, say, seat, setParam, state, useStore } from '../../state/store.ts'
import { Dialog } from '../parts.tsx'
import { openDialog, useNarrow } from '../ui.ts'
import { asked } from '../samples/editing.ts'
import { marksFor, mine as instrument, only, put, recut, wake, withZone, wouldStray } from './act.ts'
import { Again } from './Again.tsx'
import { ChangePanel } from './Change.tsx'
import { type At, KeyMap, LoopPanel, SoundPanel, ZoneList } from './panels.tsx'
import { forget, useSound } from './sound.ts'
import { MicPage, hasTake } from './MicPage.tsx'
import { Pick } from './Pick.tsx'
import { PLAN, type Plan, SlicePanel } from './Slices.tsx'
import { type Cuts, type Go, type Handle, Wave } from './Wave.tsx'

type Tab = 'keys' | 'sound' | 'loop' | 'slices' | 'change'
const TABS: readonly (readonly [Tab, string])[] = [['sound', 'Sound'], ['loop', 'Loop'], ['slices', 'Slices'], ['keys', 'Zones'], ['change', 'Change']]

/** The recordings an instrument plays, opened from the Sampler in Shape. */
export function SamplingDialog() {
  const narrow = useNarrow(), [slot] = useState(() => seat()), at = useStore((s) => placeOf(slot, s.project)), loads = useStore((s) => s.loads), [first] = useState(loads), p = useStore((s) => s.project.parts[at])
  const [draft, setDraft] = useState<Sampling | null | undefined>(undefined), [trouble, setTrouble] = useState(''), own = p?.sampling, old = p?.sampleKey, s = own ?? draft
  // An instrument with audio from before 2.3 gets its zone here, and the project only once something is changed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the audio file is what matters, not each change of the zones
  useEffect(() => {
    if (own) return
    let on = true
    setDraft(undefined)
    zonesToEdit(placeOf(slot)).then((d) => { if (on) setDraft(d) }, (e: unknown) => { if (on) { setDraft(null); setTrouble(e instanceof Error ? e.message : 'The recording could not be read.') } })
    return () => { on = false }
  }, [!own, old, slot])
  useEffect(() => () => { if (state().previewing?.startsWith('edit:')) stopPreview(); forget() }, [])
  const [id, setId] = useState(() => own?.zones.find((q) => q.key === asked())?.id ?? 0), [page, setPage] = useState<'edit' | 'pick' | 'mic'>(() => (hasTake() ? 'mic' : 'edit')), chosen = s?.zones.find((q) => q.id === id) ?? s?.zones[0]
  /** Puts a recording into the instrument: as its first, beside the others, or in place of the chosen one. */
  const bring = (r: Recording, instead: boolean) => {
    if (!s || !chosen) { put(slot, only(r)); return setId(0) }
    if (instead) return void put(slot, { ...s, zones: s.zones.map((q) => (q.id === chosen.id ? swap(q, r) : q)) })
    const more = withMore(s, r)
    if (!more) return notify('info', 'An instrument holds 128 zones. Remove one first.')
    put(slot, more.to)
    setId(more.id)
    if (s.zones.length === 1 && wayOf(more.to) === 'kit') notify('info', `Each recording has a key of its own now: ${more.to.zones.map((q) => noteName(q.lo)).join(' and ')}. Undo brings the single sound back.`)
  }
  /** Files chosen here go straight into the instrument: one over the keys, several as a kit, and beside what is there already. */
  const now = useRef(s), here = useRef(true)
  now.current = s
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])
  const take = (added: Recording[]) => {
    const to = placeOf(slot), has = now.current
    if (!here.current || to < 0 || !instrument(slot)) return false
    if (!has && added.length > 1) { playWith(added, 'kit', to); setId(0) }
    else {
      let next = has ?? only(added[0]), last = has ? id : 0
      for (const r of has ? added : added.slice(1)) { const more = withMore(next, r); if (!more) { notify('info', 'An instrument holds 128 zones. The rest is in the library.'); break } next = more.to; last = more.id }
      put(slot, next)
      setId(last)
    }
    say(`${added.length === 1 ? added[0].name : `${added.length} recordings`} imported. Instrument ${letterOf(to)} plays ${added.length === 1 ? 'it' : 'them'}.`)
    setPage('edit')
    return true
  }
  const gone = at < 0 || loads !== first
  useEffect(() => { if (gone) openDialog(null) }, [gone])
  if (gone || !p) return null
  return <Dialog title={`Samples of ${narrow ? '' : 'instrument '}${letterOf(at)}`} wide>
    <div className="ed">
      {trouble && <p className="warning said glass" role="alert">{trouble}</p>}
      {s === undefined ? <p role="status">Loading</p>
        : page === 'mic' ? <MicPage inZone={chosen?.name} onBack={() => setPage(s ? 'edit' : 'pick')} onKept={(r, use) => { if (use === 'no') say(`${r.name} is kept in the library`); else bring(r, use === 'swap'); setPage(s || use !== 'no' ? 'edit' : 'pick') }} />
          : !s || page === 'pick' ? <Pick swap={chosen} onFiles={take} onUse={(r, instead) => { bring(r, instead); setPage('edit') }} onMic={() => setPage('mic')} onBack={s ? () => setPage('edit') : undefined} />
            : <Edit slot={slot} s={s} id={chosen!.id} setId={setId} onAdd={() => setPage('pick')} />}
    </div>
  </Dialog>
}

function Edit({ slot, s, id, setId, onAdd }: { slot: number; s: Sampling; id: number; setId(id: number): void; onAdd(): void }) {
  const narrow = useNarrow(), z = s.zones.find((q) => q.id === id) ?? s.zones[0], { x, failed } = useSound(z.key)
  const [tab, setTab] = useState<Tab>('sound'), [sel, setSel] = useState<[number, number] | null>(null), [cursor, setCursor] = useState(0), [why, setWhy] = useState('')
  const [plan, setPlan] = useState<Plan>(PLAN), [proposed, setProposed] = useState<readonly number[]>([]), [ask, setAsk] = useState<Question | null>(null)
  const way = wayOf(s), focused = useStore((q) => q.focus === placeOf(slot, q.project)), here = tab
  // A place in one recording means nothing in another.
  const key = useRef(z.key)
  useEffect(() => { if (key.current !== z.key) { key.current = z.key; setSel(null); setCursor(0) } }, [z.key])
  const frames = x?.peaks.frames ?? 0, mine = useMemo(() => s.zones.filter((q) => q.key === z.key), [s, z.key])
  const choose = (n: number) => { setId(n); setSel(null) }
  const at: At = { slot, s, z, x, choose, sel, setSel, cursor }

  /** Every movement of a handle counts from the zones as they were when it began, so that what it pushes aside comes back. */
  const base = useRef(s)
  const drag = (go: Go, change: (q: Zone) => Partial<Zone>) => { if (go === 'first') base.current = s; const q = base.current.zones.find((a) => a.id === z.id); if (q) put(slot, withZone(base.current, z.id, change(q)), go) }
  /** In Slices the markers are what is moved, and Start and End make room for them. */
  const cutting = here === 'slices' && way === 'slices', handles: Handle[] = []
  const nth = mine.indexOf(z), shift = (n: number, f: number, go: Go) => { if (go === 'first') base.current = s; put(slot, { ...base.current, zones: moveCut(base.current.zones, n, f) }, go) }
  // The chosen marker is a handle as well, for the keyboard and a finger.
  if (x && cutting && !plan.open) handles.push({ id: 'cut', name: `Marker ${nth + 1}`, flag: `${nth + 1}`, at: z.from, row: 'low', side: 1, snaps: true, move: (f, go) => shift(z.id, f, go) })
  const cuts: Cuts | undefined = cutting && !plan.open ? { list: mine.map((q, i) => ({ id: q.id, at: q.from, name: `${i + 1}` })), chosen: z.id, pick: setId, move: shift } : undefined
  /** Other slices, at once or after the player was told that written notes will play others. */
  const change = (to: Sampling, done: () => void = () => {}) => {
    const p = instrument(slot), n = p?.sampling ? wouldStray(p, to) : { notes: 0, patterns: 0 }, then = (along: boolean) => { recut(slot, to, along); setAsk(null); done() }
    if (n.notes) setAsk({ ...n, for: s, then, first: wayOf(s) !== 'slices' })
    else then(false)
  }
  const more = cutting ? addCut(s.zones, z.key, cursor) : null
  if (x) {
    const rate = x.rate, fade = (f: number) => Math.max(0, Math.min(10, (z.to - z.from) / rate, f / rate)), says = (v: number) => (v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(2)} s`)
    if (!cutting) handles.push(
      { id: 'from', name: 'Start', flag: 'Start', at: z.from, row: 'top', side: 1, snaps: true, move: (f, go) => drag(go, (q) => ({ from: Math.min(f, q.to - LEAST) })) },
      { id: 'to', name: 'End', flag: 'End', at: z.to, row: 'top', side: -1, snaps: true, move: (f, go) => drag(go, (q) => ({ to: Math.max(f, q.from + LEAST) })) },
    )
    if (here === 'sound') {
      // Played backward, a sound comes in at End and dies away at Start.
      const [l, r] = z.reverse ? (['fadeOut', 'fadeIn'] as const) : (['fadeIn', 'fadeOut'] as const), named = { fadeIn: 'Fade in', fadeOut: 'Fade out' }
      handles.push(
        { id: 'in', name: named[l], flag: named[l], at: Math.round(z.from + z[l] * rate), row: 'mid', side: 1, snaps: false, text: says(z[l]), move: (f, go) => drag(go, (q) => ({ [l]: fade(f - q.from) })) },
        { id: 'out', name: named[r], flag: named[r], at: Math.round(z.to - z[r] * rate), row: 'mid', side: -1, snaps: false, text: says(z[r]), move: (f, go) => drag(go, (q) => ({ [r]: fade(q.to - f) })) },
      )
    }
    if (here === 'loop' && z.loop) handles.push(
      { id: 'lfrom', name: 'Loop begins', flag: 'Loop', at: z.loop.from, row: 'low', side: 1, snaps: true, move: (f, go) => drag(go, (q) => ({ loop: { ...q.loop!, from: Math.max(q.from, Math.min(f, q.loop!.to - LEAST)) } })) },
      { id: 'lto', name: 'Loop ends', flag: 'Loop', at: z.loop.to, row: 'low', side: -1, snaps: true, move: (f, go) => drag(go, (q) => ({ loop: { ...q.loop!, to: Math.min(q.to, Math.max(f, q.loop!.from + LEAST)) } })) },
    )
  }
  /** Eight equal parts where no beginnings are found: a pad or a voice has none. */
  const byItself = (q: Zone) => { const m = x ? marksFor({ by: 'sound', sense: 0.5 }, x, q.from, q.to, 120) : []; return cutAt(m.length > 1 ? m : equalParts(q.from, q.to, 8), q.to, q) }
  const go = (to: WayId) => {
    const no = whyNot(s, to)
    setWhy(no)
    if (no) return
    const next = goWay(s, to, z.id, byItself)
    put(slot, next)
    if (!next.zones.some((q) => q.id === z.id)) choose(next.zones[0].id)
    if (to === 'loop' || to === 'keys' || to === 'shot') setTab(to === 'loop' ? 'loop' : 'sound')
    say(WAYS.find((w) => w.id === to)!.says)
  }
  const panels: Record<Tab, () => React.ReactNode> = {
    keys: () => <ZoneList {...at} onAdd={onAdd} />, sound: () => <SoundPanel {...at} />, loop: () => <LoopPanel {...at} />,
    slices: () => <SlicePanel {...at} plan={plan} setPlan={setPlan} setProposed={setProposed} change={change} />, change: () => <ChangePanel {...at} />,
  }
  const says = why || (WAYS.find((w) => w.id === way)?.says ?? 'Every zone plays the keys you gave it.')
  const tools = <nav className="seg ed-tabs" aria-label="Settings">{TABS.map(([t, name]) => <button key={t} type="button" aria-pressed={t === here} onClick={() => setTab(t)}>{name}</button>)}</nav>
  return <>
    <Rest slot={slot} s={s} />
    {/* One row of words for what to do; on a small screen it lies at the lower edge, under the thumb. */}
    <div className="ed-top">
      {!narrow && tools}
      <p className={why ? 'help why' : 'help'} role="status">{says}</p>
      <select aria-label="How it plays" title="How it plays" value={way ?? ''} disabled={!x} onChange={(e) => go(e.target.value as WayId)}>{!way && <option value="">Your own arrangement</option>}{WAYS.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
      <Again />
    </div>
    {x ? <Wave x={x} zones={mine} live={focused} chosen={z} handles={handles} cuts={cuts} proposed={proposed} showLoop={here === 'loop'} sel={sel} setSel={setSel} cursor={Math.min(cursor, frames)} setCursor={setCursor} what={s.zones.length > 1 ? `Hear ${z.name}` : 'Hear the stretch'}
      onPress={(f) => { const q = mine.find((a) => f >= a.from && f < a.to); if (q && q.id !== z.id) setId(q.id) }}>
      {sel && <button type="button" className="word-key" onClick={() => { put(slot, withZone(s, z.id, { from: sel[0], to: sel[1] })); setSel(null) }}>Play only this</button>}
      {cutting && !plan.open && !sel && <><button type="button" className="word-key" disabled={!more} title={more ? 'Cuts at the dotted line in the picture' : s.zones.length >= MAX_ZONES ? 'There can be no more than 128 slices' : 'Press a place inside a slice first'} onClick={() => { if (more) change({ ...s, zones: more }) }}>Add marker</button>
        <button type="button" className="word-key" disabled={s.zones.length < 2} title="The slice joins the one before it" onClick={() => { const i = s.zones.findIndex((q) => q.id === z.id), left = dropCut(s.zones, z.id); change({ ...s, zones: left }, () => setId(left[Math.max(0, i - 1)].id)) }}>Delete marker {nth + 1}</button></>}
    </Wave>
      : <div className="ed-wave-none glass" role="status">{x === undefined ? 'Loading the recording' : failed ? 'This recording could not be read. Load the page again, or use another one.' : `${z.name} is not on this device. Open the project file it came with, or use another recording.`}</div>}
    {ask && ask.for === s && <Ask {...ask} cancel={() => setAsk(null)} />}
    <div className="ed-body">
      {(here === 'keys' || (!narrow && s.zones.length > 1)) && <KeyMap {...at} />}
      <div className="ed-panel" key={here}>{panels[here]()}</div>
    </div>
    {narrow && tools}
  </>
}
/** Notes that would play another slice, and what to do with them. `for` is the arrangement it was asked about: when that changed, the question is over. */
interface Question { notes: number; patterns: number; for: Sampling; /** Cut for the first time: no note was written for a slice yet. */ first: boolean; then(along: boolean): void }
function Ask({ notes, patterns, first, then, cancel }: Question & { cancel(): void }) {
  const box = useRef<HTMLDivElement>(null), n = notes === 1 ? 'One written note' : `${notes} written notes`
  useEffect(() => { const back = document.activeElement as HTMLElement | null; box.current?.querySelector('button')?.focus({ preventScroll: true }); box.current?.scrollIntoView({ block: 'nearest' }); return () => { if (back?.isConnected) back.focus({ preventScroll: true }) } }, [])
  return <div className="said glass ed-ask" ref={box} role="alertdialog" aria-label="Notes would play other slices" aria-describedby="ed-ask" onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel() } }}>
    <p id="ed-ask">{first ? <><b>This instrument has notes already.</b> {n}{patterns > 1 ? ` in ${patterns} patterns` : ''} will play {notes === 1 ? 'the slice on its key' : 'slices, each the one on its key'}.</> : <><b>Some slices get other keys by this.</b> {n}{patterns > 1 ? ` in ${patterns} patterns` : ''} would then play another slice.</>}</p>
    <div className="ed-act">{first ? <button type="button" className="primary" onClick={() => then(false)}>Cut it</button> : <><button type="button" className="primary" onClick={() => then(true)}>Move the notes along</button><button type="button" onClick={() => then(false)}>Leave the notes</button></>}<button type="button" onClick={cancel}>Cancel</button></div>
  </div>
}
/** Why the instrument would not play these recordings now, and one button that changes it. */
function Rest({ slot, s }: { slot: number; s: Sampling }) {
  const at = useStore((q) => placeOf(slot, q.project)), v = useStore((q) => q.project.parts[at]?.params), kept = useStore((q) => !!q.project.parts[at]?.sampling)
  if (!v) return null
  if (kept && v['sampler.sample'] !== USER_SAMPLE) return <div className="said glass ed-rest"><p>The instrument plays a built-in sample now, and these recordings rest.</p><button type="button" onClick={() => wake(slot, s)}>Play the recordings</button></div>
  if (v['sampler.sample'] === USER_SAMPLE && !(v['mixer.sampler'] > 0) && !(v['mixer.grains'] > 0)) return <div className="said glass ed-rest"><p>The Sampler is turned down in the Mixer, so these recordings are not heard.</p><button type="button" onClick={() => setParam('mixer.sampler', 0.75, at)}>Turn it up</button></div>
  return null
}
