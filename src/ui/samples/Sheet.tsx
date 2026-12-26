import { X } from '@phosphor-icons/react/dist/csr/X'
import { type ReactNode, useEffect, useId, useRef } from 'react'
import { Notices } from '../notices.tsx'

/** A window of its own above whatever is open, the library included, which stays open below it. The shared Dialog would close that. */
export function Sheet({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId()
  useEffect(() => {
    const d = ref.current!, back = document.activeElement as HTMLElement | null
    if (!d.open) d.showModal()
    return () => { d.close(); back?.focus?.({ preventScroll: true }) }
  }, [])
  return <dialog ref={ref} className={wide ? 'dialog sheet wide' : 'dialog sheet'} aria-labelledby={id} onCancel={(e) => { e.stopPropagation(); if (e.target !== ref.current) return; e.preventDefault(); onClose() }}>
    <div className="dialog-in"><div className="dialog-top"><h2 id={id}>{title}</h2><button type="button" className="icon" onClick={onClose} aria-label="Cancel"><X size={20} /></button></div>{children}</div>
    <Notices />
  </dialog>
}
