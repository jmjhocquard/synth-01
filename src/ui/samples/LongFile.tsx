import { MagnifyingGlassMinus } from '@phosphor-icons/react/dist/csr/MagnifyingGlassMinus'
import { MagnifyingGlassPlus } from '@phosphor-icons/react/dist/csr/MagnifyingGlassPlus'
import { Play } from '@phosphor-icons/react/dist/csr/Play'
import { Stop } from '@phosphor-icons/react/dist/csr/Stop'
import type * as React from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { drawFile, readStretch } from '../../files/files.ts'
import { longest } from '../../files/limits.ts'
import { nameOf } from '../../files/shape.ts'
import { hearRecording, power, stopPreview } from '../../state/engine.ts'
import { useStore } from '../../state/store.ts'
import { Field } from '../parts.tsx'
import { useCoarse, useUi } from '../ui.ts'
import { type Long, about, reason, stopped } from './import.ts'
import { Sheet } from './Sheet.tsx'
import { clock, place, time } from './words.ts'

const ID = 'long-file'
/** The shortest stretch that can be chosen, and the narrowest view, in seconds. */
const SHORT = 0.05, NEAR = 4
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))

/** A time that is typed. It takes effect when the field is left, and what is no time goes back to what it was. */
function Time({ label, value, onChange }: { label: string; value: number; onChange: (s: number) => void }) {
  const [text, setText] = useState<string | null>(null), keep = () => { const s = text === null ? null : place(text); setText(null); if (s !== null) onChange(s) }
  return <Field label={label}>{(id) => <input id={id} value={text ?? clock(value)} inputMode="text" autoComplete="off" aria-invalid={text !== null && place(text) === null ? true : undefined} onChange={(e) => setText(e.target.value)} onBlur={keep} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); keep() } }} />}</Field>
}
/** Choosing a stretch of a file that is too long to be taken in whole. The file is read piece by piece and never stands in memory. */
export function LongFile({ file, look, left, done }: Long) {
  const total = look.seconds, most = Math.min(total, longest(look)), [cut, setCut] = useState({ from: 0, to: Math.min(most, 30) }), [view, setView] = useState({ from: 0, to: total })
  const [read, setRead] = useState(0), [trouble, setTrouble] = useState(''), [reading, setReading] = useState<number | null>(null), playing = useStore((s) => s.previewing === ID), coarse = useCoarse()
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), peaks = useRef<{ data: Int8Array; of: number; to: number }>({ data: new Int8Array(0), of: 0, to: 0 }), skin = useUi((u) => u.skin)
  const sound = useRef<{ from: number; to: number; data: Float32Array[]; rate: number } | null>(null), asked = useRef<AbortController | null>(null), drag = useRef<{ kind: 'from' | 'to' | 'all' | 'view'; x: number; cut: typeof cut; view: typeof view; moved: boolean } | null>(null)

  const draw = useCallback(() => {
    const c = canvas.current, { data, of, to } = peaks.current
    if (!c?.clientWidth) return
    const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr), style = getComputedStyle(c), g = c.getContext('2d')!
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
    g.clearRect(0, 0, w, h)
    g.fillStyle = style.color
    for (let x = 0; x < w; x++) {
      const a = view.from + (x / w) * (view.to - view.from), b = view.from + ((x + 1) / w) * (view.to - view.from), i = Math.floor((a / total) * of), end = Math.max(i + 1, Math.ceil((b / total) * of))
      // What is not read yet is a thin line.
      if (!of || i >= to) { g.globalAlpha = 0.35; g.fillRect(x, h / 2 - dpr / 2, 1, dpr); continue }
      let lo = 0, hi = 0
      for (let k = i; k < Math.min(end, to); k++) { lo = Math.min(lo, data[k * 2]); hi = Math.max(hi, data[k * 2 + 1]) }
      const y = h / 2 - (hi / 127) * (h / 2 - dpr * 3), z = h / 2 - (lo / 127) * (h / 2 - dpr * 3)
      g.globalAlpha = 1
      g.fillRect(x, y - dpr / 2, 1, Math.max(dpr, z - y))
    }
  }, [view, total])
  // biome-ignore lint/correctness/useExhaustiveDependencies: another skin has other colours
  useEffect(() => { draw(); const r = new ResizeObserver(draw); r.observe(canvas.current!); return () => r.disconnect() }, [draw, read, skin])
  useEffect(() => {
    const c = new AbortController()
    let at = 0
    drawFile(file, look, clamp(Math.ceil(look.seconds * 20), 2000, 120000), (p) => {
      if (!peaks.current.of) peaks.current = { data: new Int8Array(p.of * 2), of: p.of, to: 0 }
      peaks.current.data.set(p.peaks, p.from * 2)
      peaks.current.to = p.from + p.peaks.length / 2
      const f = peaks.current.to / p.of
      if (f - at > 0.004 || f === 1) { at = f; setRead(f) }
    }, { signal: c.signal }).then((s) => { setRead(1); if (look.seconds - s > 0.5) setTrouble(`Only the first ${time(s)} of this file can be read. The rest is damaged.`) }, (e) => { if (!stopped(e)) setTrouble(`The picture ends here. ${reason(e)}`) })
    return () => { c.abort(); asked.current?.abort(); stopPreview() }
  }, [file, look])

  /** Moves one end or both. An end that is moved further than the stretch may be long takes the other one along. */
  const move = (kind: 'from' | 'to' | 'all', s: number, was = cut) => {
    let { from, to } = was
    if (kind === 'from') { from = clamp(s, 0, total - SHORT); to = clamp(to, from + SHORT, from + most) }
    else if (kind === 'to') { to = clamp(s, SHORT, total); from = clamp(from, Math.max(0, to - most), to - SHORT) }
    else { const n = to - from; from = clamp(s, 0, total - n); to = from + n }
    setCut({ from, to: Math.min(total, to) })
    return { from, to }
  }
  /** Brings a place into view that a key or a number has moved out of it. */
  const show = (s: number) => setView((v) => { const n = v.to - v.from; if (s >= v.from && s <= v.to) return v; const from = clamp(s - n / 2, 0, total - n); return { from, to: from + n } })
  const zoom = (by: number) => setView((v) => {
    const n = clamp((v.to - v.from) * by, Math.min(NEAR, total), total), mid = (cut.from + cut.to) / 2, from = clamp(mid - n / 2, 0, total - n)
    return { from, to: from + n }
  })
  const down = (e: React.PointerEvent) => {
    if (e.button) return
    const at = (e.target as HTMLElement).closest<HTMLElement>('[data-end]')?.dataset.end as 'from' | 'to' | 'all' | undefined
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { kind: at ?? 'view', x: e.clientX, cut, view, moved: false }
  }
  const slide = (e: React.PointerEvent) => {
    const d = drag.current, w = box.current!.clientWidth
    if (!d) return
    const by = ((e.clientX - d.x) / w) * (d.view.to - d.view.from)
    if (!d.moved && Math.abs(e.clientX - d.x) < 4) return
    d.moved = true
    if (d.kind === 'view') { const n = d.view.to - d.view.from, from = clamp(d.view.from - by, 0, total - n); setView({ from, to: from + n }) }
    else move(d.kind, (d.kind === 'to' ? d.cut.to : d.cut.from) + by, d.cut)
  }
  const up = (e: React.PointerEvent) => {
    const d = drag.current
    drag.current = null
    // A press beside the stretch brings the stretch there.
    if (d && !d.moved && d.kind === 'view') { const r = box.current!.getBoundingClientRect(); move('all', view.from + ((e.clientX - r.left) / r.width) * (view.to - view.from)) }
  }
  const keys = (kind: 'from' | 'to') => (e: React.KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key], s = e.key === 'Home' ? 0 : e.key === 'End' ? total : by === undefined ? null : cut[kind] + by * (e.shiftKey ? 0.05 : 1)
    if (s === null || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    show(move(kind, s)[kind])
  }
  const hear = async (end: boolean) => {
    if (playing) return stopPreview()
    // Now, while the press still counts for the browser.
    void power()
    asked.current?.abort()
    const c = asked.current = new AbortController(), { from, to } = cut
    try {
      if (sound.current?.from !== from || sound.current.to !== to) { sound.current = null; setReading(0); const s = await readStretch(file, look, from, to, { signal: c.signal, progress: setReading }); sound.current = { from, to, data: s.data, rate: s.rate } }
      if (c.signal.aborted) return
      const { data, rate } = sound.current!, n = data[0].length
      await hearRecording(ID, { data, rate }, { from: end ? Math.max(0, n - rate * 3) : 0, to: n, level: useUi.getState().previewLevel })
    } catch (e) { if (!stopped(e)) setTrouble(reason(e)) } finally { if (asked.current === c) setReading(null) }
  }
  const pos = (s: number) => `${((s - view.from) / (view.to - view.from)) * 100}%`, length = cut.to - cut.from, whole = view.to - view.from > total - 0.001
  const handle = (kind: 'from' | 'to', name: string) => <div role="slider" tabIndex={0} data-end={kind} className={`cut-grip ${kind}`} style={{ left: pos(cut[kind]) }} aria-label={name} aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(cut[kind] * 100) / 100} aria-valuetext={clock(cut[kind])} onKeyDown={keys(kind)} />
  return <Sheet title={`Choose a stretch of ${file.name}`} wide onClose={() => done('stop')}>
    <p>{nameOf(look.container)}, {about(file, look)}. A recording can be up to {time(longest(look))} long here, so choose what you need. The file itself stays as it is.</p>
    <div className="long-wave">
      <div ref={box} className="long-in" onPointerDown={down} onPointerMove={slide} onPointerUp={up} onPointerCancel={() => { drag.current = null }}>
        <canvas ref={canvas} />
        <div className="long-cut" data-end="all" style={{ left: pos(cut.from), width: `${(length / (view.to - view.from)) * 100}%` }} />
        {handle('from', 'Start of the stretch')}{handle('to', 'End of the stretch')}
      </div>
    </div>
    <div className="long-foot"><span>{clock(view.from)}</span><span role="status">{read < 1 && !trouble ? `Drawing the file, ${Math.floor(read * 10) * 10}%` : ''}</span><span>{clock(view.to)}</span></div>
    <div className="row long-tools">
      <button type="button" className="icon" aria-label="See more of the file" title="See more of the file" disabled={whole} onClick={() => zoom(4)}><MagnifyingGlassMinus size={20} /></button>
      <button type="button" className="icon" aria-label="See the stretch nearer" title="See the stretch nearer" disabled={view.to - view.from <= NEAR} onClick={() => zoom(0.25)}><MagnifyingGlassPlus size={20} /></button>
      <button type="button" aria-pressed={playing} onClick={() => void hear(false)}>{playing ? <Stop size={16} weight="fill" /> : <Play size={16} weight="fill" />}{playing ? 'Stop' : reading !== null ? `Reading, ${Math.round(reading * 100)}%` : 'Hear it'}</button>
      <button type="button" disabled={playing || length < 3} onClick={() => void hear(true)}>Hear its end</button>
    </div>
    <div className="long-times"><Time label="Start" value={cut.from} onChange={(s) => show(move('from', s).from)} /><Time label="End" value={cut.to} onChange={(s) => show(move('to', s).to)} /><p>Length <b>{time(length)}</b></p></div>
    {trouble && <p className="warning" role="alert">{trouble}</p>}
    <p className="help">{coarse ? 'Drag the two handles, or the stretch between them. Minutes and seconds can also be typed.' : 'Drag the two handles, or the stretch between them. The arrow keys move a handle by a second, with Shift by a twentieth.'}</p>
    <div className="row">
      <button type="button" className="primary" onClick={() => done(cut)}>Import this stretch</button>
      {left > 0 && <button type="button" onClick={() => done('skip')}>Skip this file</button>}
      <button type="button" onClick={() => done('stop')}>{left > 0 ? `Stop, and leave out ${left + 1} files` : 'Cancel'}</button>
    </div>
  </Sheet>
}
