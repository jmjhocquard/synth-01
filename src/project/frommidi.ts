import { presetById } from '../content/presets.ts'
import { PARTS } from '../dsp/score.ts'
import type { MidiSong, MidiTrack } from '../music/midifile.ts'
import { MAX_NOTES, MAX_PATTERNS, type Project, emptyPattern, newProject } from './schema.ts'

const PAGE = 64
/** A sound that suits where a track plays: channel 10 is drums in every MIDI file. */
const soundFor = (t: MidiTrack, taken: ReadonlySet<string>) => {
  const mean = t.notes.reduce((n, x) => n + x.pitch, 0) / t.notes.length
  const list = t.channel === 9 ? ['kit'] : mean < 50 ? ['cellar', 'corner', 'longneck', 'elastic'] : mean > 72 ? ['lantern', 'kalimba', 'bottleflute', 'icicles'] : ['stage', 'felt', 'nightbus', 'windows']
  return presetById.get(list.find((x) => !taken.has(x)) ?? list[0])!
}
/**
 * A new project that plays a MIDI file: its four busiest tracks become the parts, cut into patterns of four bars and put in
 * order as scenes. `left` says in words what did not fit.
 */
export function fromMidi(song: MidiSong, name: string): { project: Project; left: string } {
  const p = newProject(name.replace(/\.midi?$/i, '').slice(0, 80) || 'Untitled'), left: string[] = []
  p.tempo = Math.round(Math.max(40, Math.min(240, song.tempo)) * 10) / 10
  const keep = new Set([...song.tracks].sort((a, b) => b.notes.length - a.notes.length).slice(0, PARTS)), tracks = song.tracks.filter((t) => keep.has(t))
  if (song.tracks.length > PARTS) left.push(`${song.tracks.length - PARTS} of ${song.tracks.length} tracks`)
  const last = Math.max(...tracks.flatMap((t) => t.notes.map((n) => n.start))), pages = Math.min(MAX_PATTERNS, Math.floor(last / PAGE) + 1)
  if (last >= pages * PAGE) left.push(`everything after bar ${pages * 4}`)
  // A short file loops at its own length, in whole bars.
  const length = pages === 1 ? Math.min(PAGE, (Math.floor(last / 16) + 1) * 16) : PAGE, taken = new Set<string>()
  let dropped = 0
  tracks.forEach((t, i) => {
    const s = soundFor(t, taken)
    taken.add(s.id)
    Object.assign(p.parts[i], { name: s.name, params: { ...s.params }, cables: s.cables.map((c) => ({ ...c })), level: 0.7 })
    p.parts[i].patterns = Array.from({ length: pages }, (_, k) => {
      const all = t.notes.filter((n) => n.start >= k * PAGE && n.start < k * PAGE + length)
      dropped += Math.max(0, all.length - MAX_NOTES)
      // A drum part plays the twelve hits of the kit, whichever octave they were written in.
      return { ...emptyPattern(length), notes: all.slice(0, MAX_NOTES).map((n, id) => ({ ...n, id: id + 1, start: Math.round((n.start - k * PAGE) * 1e4) / 1e4, length: Math.min(PAGE, n.length), pitch: t.channel === 9 ? 60 + (n.pitch % 12) : n.pitch })) }
    })
  })
  if (dropped) left.push(`${dropped} notes`)
  if (pages > 1) {
    p.mode = 'song'
    p.scenes = Array.from({ length: pages }, (_, k) => ({ steps: k === pages - 1 ? Math.min(PAGE, (Math.floor((last - k * PAGE) / 16) + 1) * 16) : PAGE, patterns: p.parts.map((x) => (x.patterns[k]?.notes.length ? k : -1)) }))
  }
  return { project: p, left: left.join(', ') }
}
