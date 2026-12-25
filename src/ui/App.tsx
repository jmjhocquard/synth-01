import { X } from '@phosphor-icons/react/dist/csr/X'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useStore } from '../state/store.ts'
import { Adjust, Reading } from './Adjust.tsx'
import { Dialogs } from './dialogs.tsx'
import { LessonBar } from './Explore.tsx'
import { Dock, Header } from './Header.tsx'
import { Inside } from './Inside.tsx'
import { Notices } from './notices.tsx'
import { Diagram, PatchHead, PatchList } from './Patch.tsx'
import { Browser } from './Browser.tsx'
import { Quick } from './Live.tsx'
import { Deck, Screen } from './Perform.tsx'
import { Sequence } from './Sequence.tsx'
import { Shape } from './Shape.tsx'
import { SoundGate } from './Sound.tsx'
import { StageView } from './StageView.tsx'
import { Slot, Transport } from './Transport.tsx'
import { setUi, useCoarse, useLow, useNarrow, useUi } from './ui.ts'

/** A small screen gives itself over to the 3D instrument. A native modal, so the page behind it is out of reach meanwhile. */
function Over({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), flat = useUi((u) => u.flat), shut = () => setUi({ look: false, inside: false })
  useEffect(() => {
    const d = ref.current!, back = document.activeElement as HTMLElement | null
    if (!d.open) d.showModal()
    return () => { d.close(); back?.focus?.() }
  }, [])
  return <dialog ref={ref} className="scene over" aria-label="3D instrument" onCancel={(e) => { e.preventDefault(); shut() }}>
    <button type="button" className="shut" onClick={shut}><X size={20} /> {flat ? 'Close' : 'Close 3D'}</button>{children}<Notices /><Adjust /><Reading />
  </dialog>
}
/** The 3D instrument. On a large screen it stays loaded between views; on a small one it opens over the page when asked for. */
function Scene() {
  const mode = useStore((s) => s.mode), diagram = useUi((u) => u.diagram), look = useUi((u) => u.look), inside = useUi((u) => u.inside), narrow = useNarrow()
  const seen = mode === 'perform' || (mode === 'patch' && !diagram), [ever, setEver] = useState(seen)
  useEffect(() => { if (seen) setEver(true) }, [seen])
  const patching = mode === 'patch' && !diagram
  if (narrow && patching) return <div className="scene"><StageView /></div>
  if (narrow) return look ? <Over><StageView />{inside && <Inside />}</Over> : null
  return ever ? <div className="scene" hidden={!seen}><StageView /></div> : null
}
function Views() {
  const mode = useStore((s) => s.mode), diagram = useUi((u) => u.diagram), inside = useUi((u) => u.inside), narrow = useNarrow(), low = useLow(), coarse = useCoarse()
  return <>
    {narrow && mode === 'patch' && <PatchHead />}
    <Scene />
    {mode === 'perform' && <><div className="strip"><Screen /><Quick /></div>{!narrow && (inside ? <Inside /> : <aside className="side" aria-label="Sounds"><Browser /></aside>)}{narrow && !low && <Slot />}</>}
    {mode === 'shape' && <Shape />}
    {mode === 'patch' && <>{diagram && <Diagram />}<PatchList /></>}
    {mode === 'sequence' && <>{narrow && <Transport />}<Sequence /></>}
    {mode !== 'sequence' && <Deck keys={narrow || coarse || mode !== 'perform'} />}
  </>
}
export function App() {
  const mode = useStore((s) => s.mode), ready = useStore((s) => s.loads > 0), dialog = useUi((u) => u.dialog), narrow = useNarrow(), over = useUi((u) => u.look) && narrow && ready && !(mode === 'patch' && !useUi.getState().diagram)
  return <>
    <a className="skip" href="#main">Skip to the instrument</a>
    <Header />
    {!(narrow && ready && mode === 'perform') && <SoundGate />}
    <LessonBar />
    <main id="main" className={`main m-${mode}`} tabIndex={-1}>
      {ready ? <Views /> : <p className="wait" role="status">Opening your last project</p>}
    </main>
    <Dock />
    {!dialog && !over && <Notices />}
    <Dialogs />
    {!over && <><Adjust /><Reading /></>}
  </>
}
