import { FullKeys } from './FullKeys.tsx'
import { type ReactNode, useEffect, useRef } from 'react'
import { setState, useStore } from '../state/store.ts'
import { Adjust, Reading } from './Adjust.tsx'
import { Ask } from './Ask.tsx'
import { Browser } from './Browser.tsx'
import { Dialogs } from './dialogs.tsx'
import { LessonBar } from './Explore.tsx'
import { Dock, Header, Rail } from './Header.tsx'
import { Inside } from './Inside.tsx'
import { Notices } from './notices.tsx'
import { Diagram, PatchHead, PatchList } from './Patch.tsx'
import { Quick } from './Live.tsx'
import { Deck, Screen } from './Perform.tsx'
import { Sequence } from './Sequence.tsx'
import { Shape } from './Shape.tsx'
import { SoundGate } from './Sound.tsx'
import { StageView } from './StageView.tsx'
import { Slot, Transport } from './Transport.tsx'
import { Workspace } from './Workspace.tsx'
import { Bringing } from './samples/Bringing.tsx'
import { AssignBar } from './midi/Learn.tsx'
import { setUi, useCoarse, useLow, useNarrow, useUi, useUpright } from './ui.ts'
import { X } from './signs.tsx'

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
/** The 3D instrument of a small screen: it opens over the page when asked for. */
function Scene() {
  const patch = useStore((s) => s.mode === 'patch'), diagram = useUi((u) => u.diagram), look = useUi((u) => u.look), inside = useUi((u) => u.inside)
  if (patch && !diagram) return <div className="scene"><StageView /></div>
  return look ? <Over><StageView />{inside && <Inside />}</Over> : null
}
function Views() {
  const mode = useStore((s) => s.mode), diagram = useUi((u) => u.diagram), narrow = useNarrow(), low = useLow(), coarse = useCoarse(), upright = useUpright()
  // Studio needs room. A window that gets too small for it goes on with the first view.
  useEffect(() => { if (narrow && mode === 'studio') setState({ mode: 'perform' }) }, [narrow, mode])
  if (!narrow) return <><Workspace />{mode !== 'sequence' && <Deck keys={coarse || mode !== 'perform'} />}</>
  return <>
    {mode === 'patch' && <PatchHead />}
    <Scene />
    {mode === 'perform' && <><div className="strip"><Screen /><Quick /></div>{upright && <aside className="shelf" aria-label="Sounds"><Browser /></aside>}{!low && <Slot />}</>}
    {mode === 'shape' && <Shape />}
    {mode === 'patch' && <>{diagram && <Diagram />}<PatchList /></>}
    {mode === 'sequence' && <><Transport /><Sequence /></>}
    {mode !== 'sequence' && <Deck keys />}
  </>
}
export function App() {
  const mode = useStore((s) => s.mode), ready = useStore((s) => s.loads > 0), dialog = useUi((u) => u.dialog), allKeys = useUi((u) => u.allKeys), narrow = useNarrow(), over = useUi((u) => u.look) && narrow && ready && !(mode === 'patch' && !useUi.getState().diagram)
  return <>
    <a className="skip" href="#main">Skip to the instrument</a>
    <Header />
    {!narrow && <Rail />}
    {!(narrow && ready && mode === 'perform') && <SoundGate />}
    <LessonBar />
    <AssignBar />
    <main id="main" className={`main m-${mode}${narrow ? '' : ' wide'}`} tabIndex={-1}>
      {ready ? <Views /> : <p className="wait" role="status">Opening your last project</p>}
    </main>
    <Dock />
    {!dialog && !over && <Notices />}
    <Dialogs />
    <Bringing />
    <Ask />
    {allKeys && <FullKeys />}
    {!over && <><Adjust /><Reading /></>}
  </>
}
