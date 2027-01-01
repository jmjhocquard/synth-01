import { useEffect, useRef, useState } from 'react'
import type { Zone } from '../../sampling/zone.ts'
import { type Recording, allRecordings } from '../../state/recordings.ts'
import { useStore } from '../../state/store.ts'
import { AUDIO, type Into, bring, dropInto, hear, hearId } from '../samples/import.ts'
import { Wave } from '../samples/Wave.tsx'
import { CaretLeft, FileAudio, Microphone, Play, Stop } from '../signs.tsx'
import { useCoarse } from '../ui.ts'
import { Again } from './Again.tsx'
import { clock } from './view.ts'

/**
 * Where another recording comes from: a file, the microphone, or this device. A file that is chosen or dropped here goes straight into the editor.
 * `swap` is the zone whose recording it may take the place of.
 */
export function Pick({ swap, onUse, onFiles, onMic, onBack }: { swap?: Zone; onUse(r: Recording, instead: boolean): void; onFiles: Into; onMic(): void; onBack?(): void }) {
  const [all, setAll] = useState<Recording[] | null>(null), [failed, setFailed] = useState(false), file = useRef<HTMLInputElement>(null), playing = useStore((s) => s.previewing), coarse = useCoarse()
  useEffect(() => { let on = true; allRecordings().then((r) => { if (on) setAll(r) }, () => { if (on) { setAll([]); setFailed(true) } }); return () => { on = false } }, [])
  const into = useRef(onFiles)
  into.current = onFiles
  useEffect(() => dropInto((r) => into.current(r)), [])
  const does = onBack ? 'Add' : 'Use'
  return <div className="ed-pick">
    <div className="ed-pick-top">{onBack && <button type="button" className="word-key" onClick={onBack}><CaretLeft size={16} />Back</button>}<Again /></div>
    {failed && <p className="warning said glass" role="alert">The recordings on this device could not be read. Load the page again.</p>}
    {!all?.length && <div className="drop-here glass"><h3>No recording yet</h3><p>{coarse ? 'Import a file, or record something.' : 'Drop audio here, import a file, or record something.'}</p></div>}
    {!!all?.length && <><h3>On this device</h3><ul className="lines ed-recs">{all.map((r) => { const heard = playing === hearId(r.key); return <li key={r.key}>
      <button type="button" className={heard ? 'icon hear on' : 'icon hear'} aria-pressed={heard} aria-label={heard ? `Stop ${r.name}` : `Hear ${r.name}`} title={heard ? 'Stop' : 'Hear it as it is'} onClick={() => void hear(r)}>{heard ? <Stop size={16} weight="fill" /> : <Play size={16} weight="fill" />}</button>
      <button type="button" className="line" aria-label={`${does} ${r.name}`} onClick={() => onUse(r, false)}><Wave shape={r.shape} /><span><b>{r.name}</b><small>{clock(r.frames / r.rate, 1)}</small></span><i>{does}</i></button>
      {swap && swap.key !== r.key && <button type="button" className="word-key" aria-label={`Use instead: ${r.name} in place of ${swap.name}`} title={`In place of ${swap.name}`} onClick={() => onUse(r, true)}><span className="ed-wide">Use </span>instead</button>}
    </li> })}</ul></>}
    <div className="ed-act">
      <button type="button" className="word-key" aria-label="Record with the microphone" onClick={onMic}><Microphone size={18} />Record</button>
      <button type="button" className="primary" aria-label="Import a file" onClick={() => file.current?.click()}><FileAudio size={18} />Import a file</button>
      <input ref={file} type="file" hidden multiple accept={AUDIO} aria-label="Audio files" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; void bring(f, (r) => into.current(r)) }} />
    </div>
  </div>
}
