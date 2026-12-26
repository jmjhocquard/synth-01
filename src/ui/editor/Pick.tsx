import { Microphone } from '@phosphor-icons/react/dist/csr/Microphone'
import { useEffect, useState } from 'react'
import { type Recording, allRecordings } from '../../state/recordings.ts'
import { goPlace, PLACES, type Place } from '../Places.tsx'
import type { Zone } from '../../sampling/zone.ts'
import { Again } from './Again.tsx'
import { shapePath } from './ZonePicture.tsx'
import { clock } from './view.ts'

/** The place of the library for recordings, where files are imported, once the library has one. */
const IMPORT = 'samples' in PLACES ? ('samples' as Place) : null
/** Where another recording comes from: this device, a file, or the microphone. `swap` is the zone whose recording it may take the place of. */
export function Pick({ swap, onUse, onMic, onBack }: { swap?: Zone; onUse(r: Recording, instead: boolean): void; onMic(): void; onBack?(): void }) {
  const [all, setAll] = useState<Recording[] | null>(null), [failed, setFailed] = useState(false)
  useEffect(() => { let on = true; allRecordings().then((r) => { if (on) setAll(r) }, () => { if (on) { setAll([]); setFailed(true) } }); return () => { on = false } }, [])
  return <div className="ed-pick">
    <div className="ed-pick-top">
      {onBack ? <button type="button" onClick={onBack}>Back</button> : <p>This instrument plays no recording of your own yet. {all?.length ? 'Choose one, or record a new one.' : 'Import or record one to begin.'}</p>}
      <Again />
    </div>
    <div className="row">
      {IMPORT && <button type="button" className={all?.length ? '' : 'primary'} onClick={() => goPlace(IMPORT)}>Import a file</button>}
      <button type="button" className={all?.length || IMPORT ? '' : 'primary'} onClick={onMic}><Microphone size={18} />Record with the microphone</button>
    </div>
    {failed && <p className="warning" role="alert">The recordings on this device could not be read. Load the page again.</p>}
    {!!all?.length && <><h3>On this device</h3><ul className="ed-recs">{all.map((r) => <li key={r.key}>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path d={shapePath(r.shape)} /></svg>
      <span><b>{r.name}</b><small>{clock(r.frames / r.rate, 1)}</small></span>
      <button type="button" aria-label={`${onBack ? 'Add' : 'Use'} ${r.name}`} onClick={() => onUse(r, false)}>{onBack ? 'Add' : 'Use'}</button>
      {swap && swap.key !== r.key && <button type="button" aria-label={`Use instead: ${r.name} in place of ${swap.name}`} title={`In place of ${swap.name}`} onClick={() => onUse(r, true)}>Use instead</button>}
    </li>)}</ul></>}
  </div>
}
