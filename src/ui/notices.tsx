import { X } from '@phosphor-icons/react/dist/csr/X'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { host } from '../audio/host.ts'
import { power } from '../state/engine.ts'
import { dismiss, useStore } from '../state/store.ts'
import { tape } from './jobs.ts'
import { useUi } from './ui.ts'

function Taping() {
  const [s, setS] = useState(0)
  useEffect(() => { const t = setInterval(() => setS(Math.floor(host.tapeSeconds)), 250); return () => clearInterval(t) }, [])
  return <div className="notice"><p>Recording what you hear, <span aria-hidden="true">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span></p><button type="button" onClick={() => void tape()}>Stop and save</button></div>
}
/** Messages and spoken announcements. An open dialog shows its own copy, because nothing outside a modal can be seen or read. */
export function Notices() {
  const list = useStore((s) => s.notices), announce = useStore((s) => s.announce), taping = useUi((u) => u.taping)
  const audio = useSyncExternalStore(host.watch, () => host.state)
  return <>
    <div className="sr" role="status" aria-live="polite">{announce}</div>
    <div className="notices">
      {taping && <Taping />}
      {audio === 'suspended' && <div className="notice"><p>The browser paused the sound.</p><button type="button" onClick={() => void power()}>Resume</button></div>}
      {(audio === 'error' || audio === 'unsupported') && <div className="notice err" role="alert"><p>{host.error}</p></div>}
      {list.map((n) => <div key={n.id} className={`notice ${n.kind === 'error' ? 'err' : ''}`} role={n.kind === 'error' ? 'alert' : 'status'}><p>{n.text}</p><button type="button" className="icon" aria-label="Dismiss" onClick={() => dismiss(n.id)}><X size={16} /></button></div>)}
    </div>
  </>
}
