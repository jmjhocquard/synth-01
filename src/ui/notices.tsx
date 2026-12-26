import { X } from '@phosphor-icons/react/dist/csr/X'
import { useEffect, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { power } from '../state/engine.ts'
import { dismiss, useStore } from '../state/store.ts'
import { tape } from './jobs.ts'
import { useAudio } from './Sound.tsx'
import { landOn, openDialog, useUi } from './ui.ts'

function Taping() {
  const [s, setS] = useState(0)
  useEffect(() => { const t = setInterval(() => setS(Math.floor(host.tapeSeconds)), 250); return () => clearInterval(t) }, [])
  return <div className="notice taping"><p>Recording what you hear, <span aria-hidden="true">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span></p><button type="button" onClick={(e) => { void tape(); landOn(e, '.notice:not(.taping) button', '#tape', 'dialog[open] .dialog-top button', '#main') }}>Stop and save</button></div>
}
/** When something was last said. */
let saidAt = Number.NEGATIVE_INFINITY
useStore.subscribe((s) => s.announce, () => { saidAt = performance.now() })
/** A live region only speaks when it changes, so one that has just appeared starts empty, and then says only what is new. */
function Announcer() {
  const announce = useStore((s) => s.announce), [ready, setReady] = useState(false), old = useRef(performance.now() - saidAt > 1000 ? announce : null)
  useEffect(() => { const t = setTimeout(() => setReady(true), 60); return () => clearTimeout(t) }, [])
  return <div className="sr" role="status" aria-live="polite">{ready && announce !== old.current ? announce : ''}</div>
}
/** Messages and spoken announcements. An open dialog shows its own copy, because nothing outside a modal can be seen or read. */
export function Notices() {
  const list = useStore((s) => s.notices), taping = useUi((u) => u.taping)
  const audio = useAudio()
  return <>
    <Announcer />
    <div className="notices">
      {taping && <Taping />}
      {(audio === 'suspended' || audio === 'interrupted') && <div className="notice"><p>{audio === 'suspended' ? 'The browser paused the sound.' : 'Something else took over the sound.'}</p><button type="button" onClick={() => void power()}>Turn on sound</button></div>}
      {(audio === 'error' || audio === 'unsupported') && <div className="notice err" role="alert"><p>{host.error}</p>{audio === 'error' && <button type="button" onClick={() => void power()}>Try again</button>}<button type="button" onClick={() => openDialog('sound')}>Details</button></div>}
      {list.map((n) => <div key={n.id} className={`notice ${n.kind === 'error' ? 'err' : ''}`} role={n.kind === 'error' ? 'alert' : 'status'}><p>{n.text}</p><button type="button" className="icon" aria-label="Dismiss" onClick={(e) => { dismiss(n.id); landOn(e, '.notices button', 'dialog[open] .dialog-top button', '#main') }}><X size={16} /></button></div>)}
    </div>
  </>
}
