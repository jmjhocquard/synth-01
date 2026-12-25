import { X } from '@phosphor-icons/react/dist/csr/X'
import { useEffect, useState } from 'react'
import { useStore } from '../state/store.ts'
import { Dialogs } from './dialogs.tsx'
import { Dock, Header, Transport } from './Header.tsx'
import { Inside } from './Inside.tsx'
import { Notices } from './notices.tsx'
import { Diagram, PatchList } from './Patch.tsx'
import { Browser, Deck, Quick, Screen } from './Perform.tsx'
import { Sequence } from './Sequence.tsx'
import { Shape } from './Shape.tsx'
import { SoundGate } from './Sound.tsx'
import { StageView } from './StageView.tsx'
import { setUi, useNarrow, useUi } from './ui.ts'

/** The 3D instrument. On a large screen it stays loaded between views; on a small one it opens over the page when asked for. */
function Scene() {
  const mode = useStore((s) => s.mode), diagram = useUi((u) => u.diagram), look = useUi((u) => u.look), inside = useUi((u) => u.inside), narrow = useNarrow()
  const seen = mode === 'perform' || (mode === 'patch' && !diagram), [ever, setEver] = useState(seen)
  useEffect(() => { if (seen) setEver(true) }, [seen])
  const patching = mode === 'patch' && !diagram
  if (narrow) return look || patching ? <div className={patching ? 'scene' : 'scene over'}><StageView />{!patching && <button type="button" className="shut" onClick={() => setUi({ look: false, inside: false })}><X size={20} /> Close 3D</button>}{inside && !patching && <Inside />}</div> : null
  return ever ? <div className="scene" hidden={!seen}><StageView /></div> : null
}
function Views() {
  const mode = useStore((s) => s.mode), diagram = useUi((u) => u.diagram), inside = useUi((u) => u.inside), narrow = useNarrow()
  return <>
    <Scene />
    {mode === 'perform' && <><div className="strip"><Screen /><Quick /></div>{!narrow && (inside ? <Inside /> : <aside className="side" aria-label="Sounds"><Browser /></aside>)}{narrow && <Transport />}</>}
    {mode === 'shape' && <Shape />}
    {mode === 'patch' && <>{diagram && <Diagram />}<PatchList /></>}
    {mode === 'sequence' && <>{narrow && <Transport />}<Sequence /></>}
    {mode !== 'sequence' && <Deck keys={narrow || mode !== 'perform'} />}
  </>
}
export function App() {
  const mode = useStore((s) => s.mode), ready = useStore((s) => s.loads > 0), dialog = useUi((u) => u.dialog)
  return <>
    <a className="skip" href="#main">Skip to the instrument</a>
    <Header />
    <SoundGate />
    <main id="main" className={`main m-${mode}`} tabIndex={-1}>
      {ready ? <Views /> : <p className="wait" role="status">Opening your last project</p>}
    </main>
    <Dock />
    {!dialog && <Notices />}
    <Dialogs />
  </>
}
