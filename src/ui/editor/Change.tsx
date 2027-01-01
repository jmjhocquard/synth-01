import { useEffect, useRef, useState } from 'react'
import { cutOut, faded, normalised, peakOf, reversed } from '../../sampling/change.ts'
import { guessSteps } from '../../sampling/slices.ts'
import { FASTEST, LONGEST_STRETCH, SLOWEST } from '../../sampling/stretch.ts'
import { stretch } from '../../sampling/work.ts'
import { LEAST } from '../../sampling/zone.ts'
import { stopPreview } from '../../state/engine.ts'
import { roomLeft } from '../../state/sampling.ts'
import { notify, say, state, useStore } from '../../state/store.ts'
import { Field } from '../parts.tsx'
import { remake, used } from './act.ts'
import { type At, Turned } from './panels.tsx'
import { inBars } from './Slices.tsx'

/** Lengths to stretch to, in sixteenths. */
const LENGTHS = [1, 2, 4, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 256]
const spoken = (n: number) => (n === 1 ? 'A quarter of a beat' : n === 2 ? 'Half a beat' : inBars(n)), round = (v: number) => Math.round(v * 10) / 10
/** Changes that make a new recording. The first one stays in the library, and Undo brings it back into the instrument. */
export function ChangePanel({ slot, s, z, x, sel, setSel }: At) {
  const tempo = useStore((q) => q.project.tempo), [percent, setPercent] = useState(100), [busy, setBusy] = useState<{ what: string; f: number } | null>(null), stop = useRef<AbortController | null>(null), alive = useRef(true)
  // What is being worked out ends with the editor: nothing changes later that nobody is looking at.
  useEffect(() => { alive.current = true; return () => { alive.current = false; stop.current?.abort() } }, [])
  // biome-ignore lint/correctness/useExhaustiveDependencies: length and work belong to one recording, and end when another is chosen
  useEffect(() => { setPercent(100); return () => stop.current?.abort() }, [z.key])
  if (!x) return null
  const same = s.zones.filter((q) => q.key === z.key), [from, to] = used(s.zones, z.key), seconds = (to - from) / x.rate, all = new Set(same.map((q) => q.id)), several = same.length > 1
  // Switched off only in looks while something is worked out, so that the focus stays on what was pressed. `run` lets nothing in.
  const wait = !!busy || undefined
  const run = async (what: string, name: string, ids: ReadonlySet<number>, make: Parameters<typeof remake>[5]) => {
    if (busy) return
    if (state().previewing?.startsWith('edit:')) stopPreview()
    setBusy({ what, f: 0 })
    try {
      if (await remake(slot, s, x, ids, `${x.name.slice(0, 60)}, ${name}`, make)) { say(`${what}: done. The first recording stays in the library.`); if (alive.current) { setSel(null); setPercent(100) } }
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') say('Stopped. Nothing was changed.')
      else notify('error', e instanceof RangeError ? 'There is not enough memory for that. Choose a shorter stretch.' : (e as Error)?.message || 'That did not work.')
    } finally { stop.current = null; if (alive.current) setBusy(null) }
  }
  const [a, b] = sel ?? [z.from, z.to], whole = a === 0 && b === x.peaks.frames, ratio = (n: number) => (n * 15) / tempo / seconds, far = seconds > LONGEST_STRETCH, stretching = busy?.what === 'Stretch'
  const slow = () => {
    const c = new AbortController()
    stop.current = c
    void run('Stretch', `${round(percent)}%`, all, async () => {
      if (((to - from) * percent) / 100 > (await roomLeft(undefined, [z.key]))) throw new Error('Stretched, this would be too long for this device beside the other recordings of the project. Choose a shorter stretch.')
      return stretch(x.data, x.rate, from, to, percent / 100, (f) => { if (alive.current) setBusy({ what: 'Stretch', f }) }, c.signal)
    })
  }
  const full = () => (busy ? undefined : peakOf(x.data, from, to) < 1e-4 ? notify('info', 'There is only silence in this stretch, so there is nothing to make louder.') : void run('Full level', 'full level', all, () => normalised(x.data, from, to)!))
  const fits = LENGTHS.filter((n) => ratio(n) >= FASTEST && ratio(n) <= SLOWEST), guess = guessSteps(seconds, tempo), noFade = several ? 'Only for a recording that a single zone plays' : z.fadeIn || z.fadeOut ? '' : 'Set the fades under Sound first'
  return <div className="ed-cols">
    <div className="ed-make">
      <h3>A new recording</h3>
      <div className="ed-does">
        <button type="button" className="word-key" aria-disabled={wait} disabled={whole || b - a < LEAST} title={whole ? 'All of the recording plays already' : undefined} onClick={() => void run('Cut out', 'cut', new Set([z.id]), () => cutOut(x.data, a, b))}>{sel ? 'Cut out the selection' : 'Cut out the stretch'}</button>
        <button type="button" className="word-key" aria-disabled={wait} onClick={full}>Bring to full level</button>
        <button type="button" className="word-key" aria-disabled={wait} onClick={() => void run('Reverse', 'reversed', all, () => reversed(x.data, from, to))}>Reverse</button>
        <button type="button" className="word-key" aria-disabled={wait} disabled={!!noFade} title={noFade || undefined} onClick={() => void run('Fades', 'faded', all, () => faded(x.data, from, to, (z.reverse ? z.fadeOut : z.fadeIn) * x.rate, (z.reverse ? z.fadeIn : z.fadeOut) * x.rate))}>Write the fades into it</button>
      </div>
      <p className="help">It plays here in place of the first, which stays in the library.{several ? ` All ${same.length} zones of this recording go along, except when you cut one out.` : ''}</p>
    </div>
    <div className="ed-part">
      <h3>Longer or shorter, at the same pitch</h3>
      <div className="ed-long">
        <Turned label="Length" value={percent} min={FASTEST * 100} max={SLOWEST * 100} step={1} def={100} text={`${round(percent)}%, ${((seconds * percent) / 100).toFixed(2)} s`} onChange={setPercent} />
        <div><Field label={`To last, at ${tempo} beats a minute`}>{(id) => <select id={id} value={fits.find((n) => Math.abs(ratio(n) * 100 - percent) < 0.01) ?? ''} onChange={(e) => setPercent(e.target.value ? ratio(Number(e.target.value)) * 100 : 100)}><option value="">As the knob says</option>{fits.map((n) => <option key={n} value={n}>{spoken(n)}{n === guess ? ', the nearest' : ''}</option>)}</select>}</Field>
          <p className="help">{far ? `Only up to ${LONGEST_STRETCH / 60} minutes can be stretched. Move Start and End closer together first.` : 'Best for drums, chords and single tones. A fast vibrato gets flatter, and soft beginnings blur a little.'}</p></div>
      </div>
      {/* One button for both, so that the focus stays where it is. */}
      <div className="ed-act">{stretching && <><progress value={busy.f} aria-label="Stretching" /><span>{Math.round(busy.f * 100)}%</span></>}<button type="button" className={stretching ? '' : 'primary'} aria-disabled={!!busy && !stretching || undefined} disabled={!busy && (Math.abs(percent - 100) < 0.01 || far)} onClick={() => (stretching ? stop.current?.abort() : busy ? undefined : slow())}>{stretching ? 'Cancel' : 'Stretch it'}</button></div>
    </div>
  </div>
}
