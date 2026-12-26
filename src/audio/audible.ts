import { LETTERS, type PartScore, type Pattern, type Score } from '../dsp/score.ts'
import type { Which } from './render.ts'
import { USER_SAMPLE } from '../dsp/samples.ts'
import { moduleById, outputById } from '../spec/instrument.ts'

/** Quieter than this at its loudest point, an export is silence: -80 dB. */
export const SILENT = 1e-4

const INPUT: Record<string, string> = { master: 'in', reverb: 'in', delay: 'in', chorus: 'in', phaser: 'in', drive: 'in', vca: 'in', filter: 'in' }
const CHANNELS = ['a', 'b', 'sub', 'noise', 'sampler', 'grains'] as const
/** Follows the sound from the output back to something that makes one. Returns what is in the way, or null when a way is open. */
function blocked(p: PartScore, used: readonly Pattern[], hasSample: boolean): string | null {
  const v = p.params
  // A level at zero is no obstacle when automation raises it.
  const up = (id: string) => v[id] > 0 || used.some((q) => q.lanes.some((l) => l.param === id && l.values.slice(0, q.length).some((x) => x !== null && x > 0)))
  if (!up('master.volume')) return 'its output volume is at zero'
  if (!up('vca.level')) return 'its amplifier level is at zero'
  const seen = new Set<string>()
  const source = (input: string): string | null => {
    const c = p.cables.find((x) => x.to === input), [id, key] = input.split('.')
    if (c && c.amount === 0) return 'a cable in its sound path is turned down to zero'
    const from = c?.from ?? moduleById.get(id)!.inputs.find((x) => x.key === key)?.normal
    return from ? walk(outputById.get(from)!.module) : 'nothing is connected to its output'
  }
  const walk = (m: string): string | null => {
    if (seen.has(m)) return 'its sound path runs in a circle'
    seen.add(m)
    // Near full resonance the filter whistles by itself, and automation may take it there. The finished file is measured anyway.
    if (m === 'filter' && (v['filter.res'] >= 0.9 || used.some((q) => q.lanes.some((l) => l.param === 'filter.res')))) return null
    if (INPUT[m]) return source(`${m}.${INPUT[m]}`)
    if (m === 'mixer') {
      const open = CHANNELS.filter((k) => up(`mixer.${k}`))
      if (!open.length) return 'every channel of its mixer is down'
      const why = open.map((k) => { const was = [...seen], w = source(`mixer.${k}`); if (w) { seen.clear(); for (const x of was) seen.add(x) } return w })
      return why.some((w) => w === null) ? null : why[0]
    }
    if (m === 'sampler' || m === 'grains') return hasSample ? null : 'it plays an audio file that is not stored here'
    return null
  }
  return walk('master')
}
/**
 * Why an export would be silent, in words for the player, or an empty list when something should be heard. It reads the project
 * only; the finished file is measured as well, since a patch can also be silent for reasons nobody can read off its settings.
 * `solo` names the instruments exported, by place, or is -1 for the mix.
 */
export function whySilent(s: Score, solo: Which, stored: (part: number) => boolean = () => true): string[] {
  if (s.volume <= 0) return ['The song volume is at zero.']
  const some = s.parts.some((p) => p.solo), mix = solo === -1, song = s.mode === 'song', out: string[] = []
  if (song && !s.scenes.length) return ['The song has no scenes.']
  for (const [i, p] of s.parts.entries()) {
    if (!mix && i !== solo && !(solo as readonly number[]).includes?.(i)) continue
    const used = song ? [...new Set(s.scenes.map((x) => x.patterns[i]))] : [p.active]
    const played = used.flatMap((k) => p.patterns[k] ?? []), notes = played.flatMap((q) => q.notes.filter((n) => n.start < q.length))
    const why = !notes.length ? 'it has no notes in what is played'
      : notes.every((n) => n.probability <= 0) ? 'the chance of all its notes is zero'
        : mix && p.mute ? 'it is muted' : mix && some && !p.solo ? 'another instrument is on solo'
          : p.level <= 0 ? 'its level in the mixer is at zero' : blocked(p, played, p.params['sampler.sample'] !== USER_SAMPLE || stored(i))
    if (!why) return []
    out.push(`Instrument ${LETTERS[i]}: ${why}.`)
  }
  return out
}
