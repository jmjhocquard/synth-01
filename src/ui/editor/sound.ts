/** The sound of a recording, loaded for the editor with its picture. Kept while the editor is open, so that going from zone to zone loads nothing twice. */
import { useEffect, useState } from 'react'
import type { Peaks } from '../../sampling/peaks.ts'
import { peaksFor } from '../../sampling/work.ts'
import { recordings } from '../../state/recordings.ts'
import { mono, soundFor } from '../../state/sampling.ts'

export interface Loaded { key: string; name: string; data: Float32Array[]; /** One channel, as the engine plays it. */ mono: Float32Array; rate: number; peaks: Peaks }
/** Two at once: one recording and what was just made of it. More would fill the memory of a phone. */
const MOST = 2
const kept = new Map<string, Promise<Loaded | null>>()
export async function prepare(key: string, name: string, data: Float32Array[], rate: number): Promise<Loaded> {
  const one = mono(data)
  return { key, name, data, mono: one, rate, peaks: await peaksFor(one) }
}
async function load(key: string): Promise<Loaded | null> {
  const [s, r] = await Promise.all([soundFor(key), recordings.list.get(key)])
  return s?.data[0]?.length ? prepare(key, r?.name ?? 'Recording', s.data, s.rate) : null
}
export function soundOnce(key: string): Promise<Loaded | null> {
  let p = kept.get(key)
  if (!p) {
    p = load(key)
    p.then((x) => { if (!x) kept.delete(key) }, () => kept.delete(key))
  }
  kept.delete(key)
  kept.set(key, p)
  while (kept.size > MOST) kept.delete(kept.keys().next().value!)
  return p
}
export const forget = () => kept.clear()
/** Undefined while it loads, null when it is not on this device. `failed` says that it is there and could not be read. */
export function useSound(key: string | undefined): { x: Loaded | null | undefined; failed: boolean } {
  const [got, setGot] = useState<{ key: string; x: Loaded | null; failed: boolean } | null>(null)
  useEffect(() => {
    if (!key) return
    let on = true
    soundOnce(key).then((x) => { if (on) setGot({ key, x, failed: false }) }, () => { if (on) setGot({ key, x: null, failed: true }) })
    return () => { on = false }
  }, [key])
  return got && got.key === key ? got : { x: undefined, failed: false }
}
