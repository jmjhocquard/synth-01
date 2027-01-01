import { useEffect, useState } from 'react'
import { USER_SAMPLE, builtinSample } from '../../dsp/samples.ts'
import { type Recording, SHAPE, recordings, shapeOf } from '../../state/recordings.ts'
import { useStore } from '../../state/store.ts'
import { openDialog } from '../ui.ts'
import { type Mark, Ruled } from '../Ruled.tsx'
import { PencilSimple } from '../signs.tsx'

/** The small picture of a recording, from what is known of it without loading its sound: all of it, or what lies between two places from 0 to 100. */
export function shapePath(shape: Int8Array, from = 0, to = 100): string {
  let d = ''
  for (let k = 0; k < SHAPE; k++) { const x = ((k + 0.5) / SHAPE) * 100; if (x >= from && x <= to) d += `M${x.toFixed(2)} ${(20 - (shape[k * 2 + 1] / 127) * 18 - 0.3).toFixed(1)}V${(20 - (shape[k * 2] / 127) * 18 + 0.3).toFixed(1)}` }
  return d
}
/** The pictures of the sounds that come with the instrument, each worked out once. */
const own: (Int8Array | undefined)[] = []
/** Lines at round seconds of a sound, two to five of them. */
function seconds(long: number): Mark[] {
  const step = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300].find((s) => long / s <= 4) ?? 600, all: Mark[] = []
  for (let n = 0; n * step <= long * 0.995; n++) all.push([((n * step) / long) * 100, n ? `${Number((n * step).toFixed(2))} s` : '0'])
  return all
}
const length = (s: number) => (s < 10 ? `${s.toFixed(2)} s` : s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`)
/** What the Sampler and the Grains play, on glass, and the way into the editor: the picture itself is the key. Nothing is loaded into the instrument or changed by looking at it. */
export function ZonePicture({ grains }: { grains?: boolean }) {
  const s = useStore((q) => q.project.parts[q.focus].sampling), old = useStore((q) => q.project.parts[q.focus].sampleKey && q.project.parts[q.focus].sampleName), which = useStore((q) => q.project.parts[q.focus].params['sampler.sample']), pos = useStore((q) => q.project.parts[q.focus].params['grains.position'])
  const user = which === USER_SAMPLE, z = s?.zones[0], [r, setR] = useState<Recording | null>(null), [made, setMade] = useState<{ of: number; shape: Int8Array; long: number } | null>(null), key = z?.key
  useEffect(() => {
    if (!key) return setR(null)
    let on = true
    recordings.list.get(key).then((x) => { if (on) setR(x ?? null) }, () => { if (on) setR(null) })
    return () => { on = false }
  }, [key])
  // Worked out after the page stands: it takes longer than a frame the first time.
  useEffect(() => {
    if (user) return
    const t = setTimeout(() => { const d = builtinSample(which); if (d) setMade({ of: which, shape: (own[which] ??= shapeOf([d.data as Float32Array<ArrayBuffer>])), long: d.data.length / d.rate }) }, 60)
    return () => clearTimeout(t)
  }, [which, user])
  const shape = user ? (z && r ? r.shape : null) : made?.of === which ? made.shape : null, a = user && z && r ? (z.from / r.frames) * 100 : 0, b = user && z && r ? (z.to / r.frames) * 100 : 100, more = (s?.zones.length ?? 0) - 1, long = user ? (z && r ? r.frames / r.rate : 0) : made?.of === which ? made.long : 0
  return <div className="ed-zone-pic">
    <button type="button" className="small" onClick={() => openDialog('sampling')}>
      <span className="graph"><Ruled name={grains ? 'Grains' : 'Sample'} range={long ? length(long) : undefined} x={long ? seconds(long) : []} zero={20}>{shape && <><path className="g-line dim" d={shapePath(shape)} /><path className="g-line" d={shapePath(shape, a, b)} /></>}{grains && shape && <path className="g-line at" d={`M${a + (b - a) * pos} 0V40`} />}</Ruled></span>
      <span className="ed-zone-word"><PencilSimple size={16} />{z ? <span>Edit<span className="of-rec"> the recording</span></span> : old ? `Edit ${old}` : <span>Use your own<span className="of-rec"> recording</span></span>}</span>
    </button>
    {z && <small>{!user ? 'Rests while a built-in sample is chosen' : more > 0 ? `${z.name} and ${more} more` : z.name}</small>}
  </div>
}
