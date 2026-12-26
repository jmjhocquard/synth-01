import { DownloadSimple } from '@phosphor-icons/react/dist/csr/DownloadSimple'
import { useEffect, useRef } from 'react'
import { notify } from '../../state/store.ts'
import { receive, useBring } from './import.ts'
import { LongFile } from './LongFile.tsx'
import { Sheet } from './Sheet.tsx'
import './samples.css'

const holds = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
/** Files can be dropped anywhere. The sign for it lies above everything, an open window too. */
function DropSign() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let timer = 0
    const hide = () => { clearTimeout(timer); if (ref.current?.matches(':popover-open')) ref.current.hidePopover() }
    const over = (e: DragEvent) => {
      if (!holds(e)) return
      e.preventDefault()
      const { work, long } = useBring.getState()
      if (work || long) { e.dataTransfer!.dropEffect = 'none'; return }
      e.dataTransfer!.dropEffect = 'copy'
      if (!ref.current!.matches(':popover-open')) ref.current!.showPopover()
      // Not every browser says when a file is carried out of the window again.
      clearTimeout(timer)
      timer = window.setTimeout(hide, 1200)
    }
    const out = (e: DragEvent) => { if (!e.relatedTarget) hide() }
    const drop = (e: DragEvent) => {
      if (!holds(e)) return
      e.preventDefault()
      hide()
      const folders = [...e.dataTransfer!.items].map((x) => !!x.webkitGetAsEntry?.()?.isDirectory), files = [...e.dataTransfer!.files]
      const plain = folders.length === files.length ? files.filter((_, i) => !folders[i]) : files
      if (plain.length < files.length) notify('info', 'Folders are not opened. Drop the files that are in them.')
      if (plain.length) void receive(plain)
    }
    addEventListener('dragenter', over); addEventListener('dragover', over); addEventListener('dragleave', out); addEventListener('drop', drop)
    return () => { clearTimeout(timer); removeEventListener('dragenter', over); removeEventListener('dragover', over); removeEventListener('dragleave', out); removeEventListener('drop', drop) }
  }, [])
  return <div ref={ref} popover="manual" className="drop-sign" aria-hidden="true"><div><DownloadSimple size={40} /><b>Drop to import</b><span>Audio goes into your samples. A project, a sound or a MIDI file opens.</span></div></div>
}
/** What is on its way in: how far it is, and the stretch of a long file that has to be chosen. */
export function Bringing() {
  const work = useBring((s) => s.work), long = useBring((s) => s.long)
  return <>
    <DropSign />
    {long ? <LongFile key={`${long.file.name} ${long.left}`} {...long} /> : work?.shown && <Sheet title={work.title} onClose={work.stop}>
      <p role="status">{work.text || 'This may take a moment.'}</p>
      <div className="row"><progress aria-label="Progress" {...(work.f === null ? {} : { value: work.f })} /><span className="long-share">{work.f === null ? '' : `${Math.round(work.f * 100)}%`}</span><button type="button" onClick={work.stop}>Cancel</button></div>
    </Sheet>}
  </>
}
