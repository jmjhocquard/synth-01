import { LATE } from '../late.ts'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft } from '@phosphor-icons/react/dist/csr/ArrowLeft'
import { ArrowsClockwise } from '@phosphor-icons/react/dist/csr/ArrowsClockwise'
import { ArrowUDownLeft } from '@phosphor-icons/react/dist/csr/ArrowUDownLeft'
import { CaretLeft } from '@phosphor-icons/react/dist/csr/CaretLeft'
import { CaretRight } from '@phosphor-icons/react/dist/csr/CaretRight'
import { MagnifyingGlassMinus } from '@phosphor-icons/react/dist/csr/MagnifyingGlassMinus'
import { MagnifyingGlassPlus } from '@phosphor-icons/react/dist/csr/MagnifyingGlassPlus'
import type { Pose } from '../three/stage.ts'
import { Stack } from '@phosphor-icons/react/dist/csr/Stack'
import { MODULES, inputById, moduleById, mustParam, outputById } from '../spec/instrument.ts'
import { formatValue } from '../spec/values.ts'
import { notify, useStore } from '../state/store.ts'
import { FlatPanel } from './FlatPanel.tsx'
import { Keys } from './Keys.tsx'
import { portName, useSynced } from './parts.tsx'
import { landOn, setUi, useNarrow, useUi, view } from './ui.ts'

/** Loads Three.js and the model after the page is usable, and falls back to the drawing if either fails. */
function Three() {
  const box = useRef<HTMLDivElement>(null), [attempt, setAttempt] = useState(0)
  const stage = useUi((u) => u.stage), error = useUi((u) => u.stageError), progress = useUi((u) => u.progress)
  const mode = useStore((s) => s.mode), diagram = useUi((u) => u.diagram), inside = useUi((u) => u.inside), look = useUi((u) => u.look), on = useUi((u) => u.stageOn), narrow = useNarrow()
  const patching = mode === 'patch' && !diagram
  const pose: Pose = narrow && !look && !patching ? 'studio' : narrow && patching ? 'patch' : !narrow && !on ? 'studio' : inside ? 'inside' : patching ? 'patch' : narrow && mode !== 'perform' ? 'studio' : 'instrument'
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` is what "Try 3D again" changes
  useEffect(() => {
    let gone = false
    setUi({ stage: 'loading', stageError: '', progress: 0 })
    const failed = (why: string) => {
      if (gone) return
      view.stage?.dispose()
      view.stage = null
      setUi({ stage: 'failed', stageError: why })
    }
    import('../three/stage.ts').catch(() => { throw new Error(LATE) }).then(async ({ Stage, openDrawing }) => {
      const drawing = await openDrawing()
      if (gone || !box.current) return drawing.context.getExtension('WEBGL_lose_context')?.loseContext()
      const s = new Stage(box.current, drawing, { ready: () => setUi({ stage: 'ready' }), failed, progress: (f) => setUi({ progress: f }) })
      s.setMode(now.current)
      view.stage = s
    }).catch((e: unknown) => failed(e instanceof Error ? e.message : 'This browser could not start WebGL.'))
    return () => { gone = true; view.stage?.dispose(); view.stage = null }
  }, [attempt])
  const now = useRef(pose)
  now.current = pose
  useEffect(() => { view.stage?.setMode(pose) }, [pose])
  if (stage === 'failed') return (
    <div className="flat-wrap">
      <p className="flat-note">The 3D instrument is not available. {error} This drawing works the same way.
        <button type="button" onClick={() => setAttempt((n) => n + 1)}>Try 3D again</button></p>
      <FlatPanel /><Keys />
    </div>
  )
  return <>
    <div ref={box} className="stage-gl" />
    {stage === 'loading' && <div className="poster"><img src="models/poster.webp" alt="" /><p><span role="status">Loading the 3D instrument</span>{progress ? `, ${Math.round(progress * 100)}%` : ''}</p></div>}
    {stage === 'ready' && <div className="cam" role="group" aria-label="Camera">
      {/* Always shows its own name: after a drag the camera is at no named place. */}
      <select aria-label="Look at" value="" onChange={(e) => { view.stage?.lookAt(e.target.value); if (e.target.value === 'back') notify('info', 'The sockets on the back belong to the design. Your device plays the sound, and MIDI is connected in Settings.') }}>
        <option value="" disabled hidden>Look at</option>
        <option value="whole">Whole instrument</option><option value="panel">Panel</option><option value="keys">Keys</option><option value="above">From above</option><option value="front">Front</option><option value="side">Side</option><option value="back">Back</option>
        <optgroup label="Modules">{MODULES.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</optgroup>
      </select>
      <button type="button" className="icon" aria-label="Turn left" title="Turn left" onClick={() => view.stage?.nudge(-0.25, 0, 1)}><CaretLeft size={18} /></button>
      <button type="button" className="icon" aria-label="Turn right" title="Turn right" onClick={() => view.stage?.nudge(0.25, 0, 1)}><CaretRight size={18} /></button>
      <button type="button" className="icon" aria-label="Zoom in" title="Zoom in" onClick={() => view.stage?.nudge(0, 0, 0.8)}><MagnifyingGlassPlus size={18} /></button>
      <button type="button" className="icon" aria-label="Zoom out" title="Zoom out" onClick={() => view.stage?.nudge(0, 0, 1.25)}><MagnifyingGlassMinus size={18} /></button>
      <button type="button" className="icon" aria-label="See the other side" title="See the other side" onClick={() => view.stage?.turnAround()}><ArrowUDownLeft size={18} /></button>
      <button type="button" className="icon" aria-label="Reset the camera" title="Reset the camera" onClick={() => view.stage?.resetView()}><ArrowsClockwise size={18} /></button>
      {!(narrow && patching) && <button type="button" aria-pressed={inside} onClick={() => setUi({ inside: !inside })}><Stack size={18} /> Look inside</button>}
    </div>}
  </>
}
/** Shows the whole instrument again, from wherever the camera went. It stays as long as there is a way back to go. */
function WayBack() {
  const near = useUi((u) => (u.stage === 'ready' && !u.flat && !u.inside ? u.near : '')), patching = useStore((s) => s.mode === 'patch'), narrow = useNarrow()
  if (!near) return null
  return <div className="way-back"><button type="button" title="Escape" onClick={(e) => { view.stage?.resetView(); landOn(e, '.cam select') }}><ArrowLeft size={18} /> {patching && narrow ? 'Whole panel' : 'Whole instrument'}</button><span>{near}</span></div>
}
/** Names whatever is under the pointer, so nothing on the panel has to be guessed. */
function Readout() {
  const h = useStore((s) => s.hover), pending = useStore((s) => s.pending)
  const v = useStore((s) => (s.hover?.kind === 'param' ? s.project.parts[s.focus].params[s.hover.id] : 0)), synced = useSynced(h?.id ?? '')
  let text = ''
  if (h?.kind === 'param') { const p = mustParam(h.id); text = `${moduleById.get(p.module)!.name}, ${p.name}: ${formatValue(p, v, synced)}` }
  else if (h?.kind === 'port') { const [dir, id] = h.id.split(':'); text = `${portName((dir === 'in' ? inputById : outputById).get(id)!.name)} ${dir === 'in' ? '(input)' : '(output)'}` }
  if (pending) text = `Cable from ${portName(outputById.get(pending)!.name)}. ${text || 'Choose an input.'}`
  return text ? <p className="readout" aria-hidden="true">{text}</p> : null
}
export function StageView() {
  const flat = useUi((u) => u.flat), narrow = useNarrow()
  return (
    <section className="stage" aria-label="Instrument">
      {flat ? <div className="flat-wrap">{narrow && <p className="flat-note">Slide the drawing sideways to see the rest of it.</p>}<FlatPanel /><Keys /></div> : <Three />}
      <WayBack />
      <Readout />
    </section>
  )
}
