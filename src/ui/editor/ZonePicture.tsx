import { PencilSimple } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { useEffect, useState } from 'react'
import { USER_SAMPLE } from '../../dsp/samples.ts'
import { type Recording, SHAPE, recordings } from '../../state/recordings.ts'
import { useStore } from '../../state/store.ts'
import { openDialog } from '../ui.ts'

/** The small picture of a recording, from what is known of it without loading its sound: all of it, or what lies between two places from 0 to 100. */
export function shapePath(shape: Int8Array, from = 0, to = 100): string {
  let d = ''
  for (let k = 0; k < SHAPE; k++) { const x = ((k + 0.5) / SHAPE) * 100; if (x >= from && x <= to) d += `M${x.toFixed(2)} ${(20 - (shape[k * 2 + 1] / 127) * 18 - 0.3).toFixed(1)}V${(20 - (shape[k * 2] / 127) * 18 + 0.3).toFixed(1)}` }
  return d
}
/** What the Sampler and the Grains play of a recording, and the way into the editor. Nothing is loaded or changed by looking at it. */
export function ZonePicture({ grains }: { grains?: boolean }) {
  const s = useStore((q) => q.project.parts[q.focus].sampling), old = useStore((q) => q.project.parts[q.focus].sampleKey && q.project.parts[q.focus].sampleName), user = useStore((q) => q.project.parts[q.focus].params['sampler.sample'] === USER_SAMPLE), pos = useStore((q) => q.project.parts[q.focus].params['grains.position'])
  const z = s?.zones[0], [r, setR] = useState<Recording | null>(null), key = z?.key
  useEffect(() => {
    if (!key) return setR(null)
    let on = true
    recordings.list.get(key).then((x) => { if (on) setR(x ?? null) }, () => { if (on) setR(null) })
    return () => { on = false }
  }, [key])
  const a = z && r ? (z.from / r.frames) * 100 : 0, b = z && r ? (z.to / r.frames) * 100 : 0, more = (s?.zones.length ?? 0) - 1
  return <div className="ed-zone-pic">
    {z && r && <div className="graph"><svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path className="g-line dim" d={shapePath(r.shape)} /><path className="g-line" d={shapePath(r.shape, a, b)} />{grains && <path className="g-line at" d={`M${a + (b - a) * pos} 0V40`} />}</svg></div>}
    <button type="button" className="small" onClick={() => openDialog('sampling')}><PencilSimple size={16} />{z ? 'Edit the recording' : old ? `Edit ${old}` : 'Use your own recording'}</button>
    {z && <small>{!user ? 'Rests while a built-in sample is chosen' : more > 0 ? `${z.name} and ${more} more` : z.name}</small>}
  </div>
}
