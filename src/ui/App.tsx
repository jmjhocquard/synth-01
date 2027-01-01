import { type ReactNode, useEffect, useRef } from 'react'
import { setState, useStore } from '../state/store.ts'
import { Adjust, Reading } from './Adjust.tsx'
import { Ask } from './Ask.tsx'
import { Browser } from './Browser.tsx'
import { Dialogs } from './dialogs.tsx'
import { LessonBar } from './Explore.tsx'
import { Edge, Head, Lines, Machine, Places, Tools, Who } from './Frame.tsx'
import { FullKeys } from './FullKeys.tsx'
import { Inside } from './Inside.tsx'
import { Quick } from './Live.tsx'
import { Mixer } from './Mixer.tsx'
import { Notices } from './notices.tsx'
import { Tips } from './Tips.tsx'
import { Diagram, PatchHead, PatchList } from './Patch.tsx'
import { Glass } from './Perform.tsx'
import { Notes, Song, useSequence } from './Sequence.tsx'
import { SoundGate } from './Sound.tsx'
import { Stage } from './Stage.tsx'
import { Matter } from './Matter.tsx'
import { StageHome, StageSlot, StageView } from './StageView.tsx'
import { Workspace } from './Workspace.tsx'
import { isStage, usePlace } from './line.ts'
import { AssignBar } from './midi/Learn.tsx'
import { Bringing } from './samples/Bringing.tsx'
import { X } from './signs.tsx'
import { landOn, setUi, useNarrow, usePlate, useUi } from './ui.ts'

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
/** The list of sounds, or the instrument opened up, beside whatever place is open. */
function Shelf() {
  const sounds = useUi((u) => u.sounds), inside = useUi((u) => u.inside), bench = usePlace() === 'studio'
  // The bench shows the explanations in the panel of the sounds.
  return inside ? bench ? null : <div className="by-side"><Inside /></div> : sounds ? <aside className="by-side side" aria-label="Sounds"><button type="button" className="icon side-shut" aria-label="Close sounds" title="Close sounds" onClick={(e) => { setUi({ sounds: false }); landOn(e, '.sound-name') }}><X size={18} /></button><Browser /></aside> : null
}
function Place() {
  const at = usePlace(), narrow = useNarrow(), plate = usePlate(), diagram = useUi((u) => u.diagram), look = useUi((u) => u.look)
  useSequence()
  // The bench needs room. A window that gets too small for it goes on at the instrument.
  useEffect(() => { if (narrow && at === 'studio') setState({ mode: 'perform' }) }, [narrow, at])
  // In the studio the panels know themselves whether it is in sight.
  useEffect(() => { if (at !== 'studio') setUi({ stageOn: !narrow && ((at === 'play' && (plate || look)) || (at === 'cables' && !diagram)) }) }, [narrow, plate, look, at, diagram])
  if (at === 'play') return <div className={plate ? 'play-place plated' : 'play-place'}>{plate && <StageSlot />}<div className="play-hands"><Glass /><Quick /></div></div>
  if (isStage(at)) return <Stage />
  if (at === 'cables') return <div className="cables-place">{narrow && <PatchHead />}{diagram ? <Diagram /> : <StageSlot />}<PatchList /></div>
  if (at === 'notes') return <Notes />
  if (at === 'mix') return <div className="sequence filled"><Mixer /></div>
  if (at === 'song') return <div className="sequence"><Song /></div>
  return <Workspace />
}
export function App() {
  const at = usePlace(), ready = useStore((s) => s.loads > 0), dialog = useUi((u) => u.dialog), allKeys = useUi((u) => u.allKeys), narrow = useNarrow(), plate = usePlate(), look = useUi((u) => u.look), inside = useUi((u) => u.inside), over = look && (narrow || (at === 'play' && !plate)) && ready
  return <>
    <Matter />
    <a className="skip" href="#main">Skip to the instrument</a>
    <div className="case" data-at={at}>
      <Head /><Lines /><Tools />
      <SoundGate /><div className="work-side"><Who /><LessonBar /><AssignBar />
        <main id="main" className={`main place-${at}`} tabIndex={-1}>{ready ? <Place /> : <p className="wait" role="status">Opening your last project</p>}</main>
        {!narrow && <Shelf />}</div>
      <Machine /><Places /><Edge />
    </div>
    <StageHome />
    {over && <Over>{narrow ? <StageView /> : <StageSlot />}{inside && <Inside />}</Over>}
    {!dialog && !over && <Notices />}
    <Dialogs /><Tips />
    <Bringing />
    <Ask />
    {allKeys && <FullKeys />}
    {!over && <><Adjust /><Reading /></>}
  </>
}
