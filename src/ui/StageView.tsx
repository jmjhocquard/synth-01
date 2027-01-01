import { LATE } from '../late.ts'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { type Form, setForm, useForm } from '../three/form.ts'
import type { Pose } from '../three/stage.ts'
import { MODULES, inputById, moduleById, mustParam, outputById } from '../spec/instrument.ts'
import { formatValue } from '../spec/values.ts'
import { notify, useStore } from '../state/store.ts'
import { FlatPanel } from './FlatPanel.tsx'
import { Pop, portName, useSynced } from './parts.tsx'
import { landOn, setUi, useNarrow, usePlate, useUi, view } from './ui.ts'
import { ArrowLeft, ArrowUDownLeft, CaretLeft, CaretRight, CornersOut, Minus, Plus } from './signs.tsx'

/** Loads Three.js and the model after the page is usable, and falls back to the drawing if either fails. */
function Three() {
  const box = useRef<HTMLDivElement>(null), attempt = useUi((u) => u.tries)
  const stage = useUi((u) => u.stage)
  const mode = useStore((s) => s.mode), diagram = useUi((u) => u.diagram), inside = useUi((u) => u.inside), look = useUi((u) => u.look), on = useUi((u) => u.stageOn), narrow = useNarrow(), wide = usePlate()
  const patching = mode === 'patch' && !diagram, plate = wide && mode === 'perform'
  const pose: Pose = narrow && !look && !patching ? 'studio' : narrow && patching ? 'patch' : !narrow && !on ? 'studio' : inside ? 'inside' : patching ? 'patch' : narrow && mode !== 'perform' ? 'studio' : plate ? 'plate' : 'instrument'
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
      {!plate && <No3D />}
      <FlatPanel />
    </div>
  )
  return <>
    <div ref={box} className="stage-gl" />
    {stage === 'loading' && <div className={`poster arriving ${pose === 'plate' ? 'square' : pose === 'patch' ? 'square bay' : ''}`}><i aria-hidden="true" />{pose !== 'plate' && <Arriving />}</div>}
    {stage === 'ready' && !plate && <Camera />}
  </>
}
/** Never over the picture, which already shows the names of its controls: in PLAY it stands where VIEW will stand, in a window where the keys of the camera will. */
function Arriving() {
  const progress = useUi((u) => u.progress)
  return <p className="arriving-note"><span role="status">Loading the 3D instrument</span>{progress ? `, ${Math.round(progress * 100)}%` : ''}</p>
}
/** Why there is a drawing in place of the 3D. In PLAY it stands in the line of the sound's name, so that the drawing has the height. */
function No3D() {
  const error = useUi((u) => u.stageError), tries = useUi((u) => u.tries)
  return <p className="flat-note"><span>This drawing works like the 3D instrument. {error}</span>
    <button type="button" className="word-key" onClick={() => setUi({ tries: tries + 1 })}>Try 3D again</button></p>
}
/** Where to look from, and what stands at the front. In PLAY it opens from one key beside the name of the sound. */
function Camera() {
  const mode = useStore((s) => s.mode), diagram = useUi((u) => u.diagram), patching = mode === 'patch' && !diagram, inside = useUi((u) => u.inside), narrow = useNarrow(), form = useForm()
  return <div className="cam lens" role="group" aria-label="Camera">
    <span className="lens-words">
      {/* Always shows its own name: after a drag the camera is at no named place. */}
      <select aria-label="Look at" value="" onChange={(e) => { view.stage?.lookAt(e.target.value); if (e.target.value === 'back') notify('info', 'The sockets on the back belong to the design. Your device plays the sound, and MIDI is connected in Settings.') }}>
        <option value="" disabled hidden>Look at</option>
        <option value="whole">Whole instrument</option><option value="panel">Panel</option><option value="keys">{form === 'pads' ? 'Pads' : 'Keys'}</option><option value="above">From above</option><option value="front">Front</option><option value="side">Side</option><option value="back">Back</option>
        <optgroup label="Modules">{MODULES.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</optgroup>
      </select>
      {!patching && <select className="lens-form" aria-label="Front of the instrument" title="What stands at the front of the instrument" value={form} onChange={(e) => setForm(e.target.value as Form)}><option value="keys">Keys</option><option value="pads">Pads</option></select>}
      {!(narrow && patching) && <button type="button" className="word-key" aria-pressed={inside} onClick={() => setUi({ inside: !inside })}>Look inside</button>}
    </span>
    <span className="lens-signs">
      <button type="button" className="icon" aria-label="Turn left" title="Turn left" onClick={() => view.stage?.nudge(-0.25, 0, 1)}><CaretLeft size={20} /></button>
      <button type="button" className="icon" aria-label="See the other side" title="See the other side" onClick={() => view.stage?.turnAround()}><ArrowUDownLeft size={20} /></button>
      <button type="button" className="icon" aria-label="Turn right" title="Turn right" onClick={() => view.stage?.nudge(0.25, 0, 1)}><CaretRight size={20} /></button>
    </span>
    <span className="lens-signs">
      <button type="button" className="icon" aria-label="Zoom out" title="Zoom out" onClick={() => view.stage?.nudge(0, 0, 1.25)}><Minus size={20} /></button>
      <button type="button" className="icon" aria-label="Zoom in" title="Zoom in" onClick={() => view.stage?.nudge(0, 0, 0.8)}><Plus size={20} /></button>
      <button type="button" className="icon" aria-label="Reset the camera" title="Reset the camera" onClick={() => view.stage?.resetView()}><CornersOut size={20} /></button>
    </span>
  </div>
}
export function View() {
  const stage = useUi((u) => (u.flat ? '' : u.stage))
  return stage === 'ready' ? <Pop label="View" text="View"><Camera /></Pop> : stage === 'failed' ? <No3D /> : stage === 'loading' ? <Arriving /> : null
}
/** Shows the whole instrument again, from wherever the camera went. It stays as long as there is a way back to go. */
function WayBack() {
  const near = useUi((u) => (u.stage === 'ready' && !u.flat && !u.inside ? u.near : '')), patching = useStore((s) => s.mode === 'patch'), narrow = useNarrow(), plate = usePlate() && !patching
  if (!near) return null
  return <div className="homeward"><button type="button" className="word-key" title="Escape" onClick={(e) => { view.stage?.resetView(); landOn(e, '.cam select', '.who .pop-key') }}><ArrowLeft size={18} /> {plate ? 'Back to the panel' : patching && narrow ? 'Whole panel' : 'Whole instrument'}</button><span>{near}</span></div>
}
/** Names whatever is under the pointer, so nothing on the panel has to be guessed. */
function Readout() {
  const h = useStore((s) => s.hover), pending = useStore((s) => s.pending)
  const v = useStore((s) => (s.hover?.kind === 'param' ? s.project.parts[s.focus].params[s.hover.id] : 0)), synced = useSynced(h?.id ?? '')
  let text = ''
  if (h?.kind === 'param') { const p = mustParam(h.id); text = `${moduleById.get(p.module)!.name}, ${p.name}: ${formatValue(p, v, synced)}` }
  else if (h?.kind === 'port') { const [dir, id] = h.id.split(':'); text = `${portName((dir === 'in' ? inputById : outputById).get(id)!.name)} ${dir === 'in' ? '(input)' : '(output)'}` }
  if (pending) text = `Cable from ${portName(outputById.get(pending)!.name)}. ${text || 'Choose an input.'}`
  return text ? <p className="readout naming" aria-hidden="true">{text}</p> : null
}
/** Where there is room the instrument is built once and then only moved from place to place: building it takes a graphics card long enough to be noticed. */
const home = document.createElement('div')
home.style.display = 'contents'
export function StageHome() {
  const asked = useUi((u) => u.stageAsked), narrow = useNarrow()
  return asked && !narrow ? createPortal(<StageView />, home) : null
}
/** The place of the instrument on a page. */
export function StageSlot() {
  const box = useRef<HTMLDivElement>(null), narrow = useNarrow()
  useLayoutEffect(() => {
    if (narrow) return
    box.current!.append(home)
    setUi({ stageAsked: true })
    return () => home.remove()
  }, [narrow])
  return <div className="scene" ref={box}>{narrow && <StageView />}</div>
}
export function StageView() {
  const flat = useUi((u) => u.flat), narrow = useNarrow()
  return (
    <section className="stage on-plate" aria-label="Instrument">
      {flat ? <div className="flat-wrap">{narrow && <p className="flat-note">Slide the drawing sideways to see the rest of it.</p>}<FlatPanel /></div> : <Three />}
      <WayBack />
      <Readout />
    </section>
  )
}
