import { useId, useLayoutEffect, useRef } from 'react'
import { type Question, useAsk } from '../state/ask.ts'

/** The window for a question. It lies over any other, and Escape or a press beside it means no. */
function Box({ title, text, yes, answer }: Question & { answer: (yes: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId()
  // Cancel comes first, so the browser puts the focus there. It also gives it back to where it was when the window closes.
  // That takes a window still in the page, which it is no longer when an ordinary effect ends.
  useLayoutEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  return <dialog ref={ref} className="dialog ask" role="alertdialog" aria-labelledby={`${id}t`} aria-describedby={`${id}x`}
    onCancel={(e) => { e.preventDefault(); e.stopPropagation(); answer(false) }} onPointerDown={(e) => { if (e.target === ref.current) answer(false) }}>
    <div className="dialog-in"><h2 id={`${id}t`}>{title}</h2><p id={`${id}x`}>{text}</p>
      <div className="dialog-foot"><button type="button" className="word-key" onClick={() => answer(false)}>Cancel</button><button type="button" className="primary" onClick={() => answer(true)}>{yes}</button></div></div>
  </dialog>
}
export function Ask() {
  const open = useAsk((s) => s.open)
  return open && <Box key={open.title} {...open} />
}
