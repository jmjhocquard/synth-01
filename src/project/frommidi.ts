import { presetById } from '../content/presets.ts'
import { MAX_PARTS, METERS, type MeterId } from '../dsp/score.ts'
import type { MidiSong, MidiTrack } from '../music/midifile.ts'
import { MAX_NOTES, MAX_PATTERNS, type Project, emptyPattern, newPart, newProject } from './schema.ts'

/** The longest pattern, in sixteenths. */
const LONGEST = 64
/** A sound that suits where a track plays: channel 10 is drums in every MIDI file. */
const soundFor = (t: MidiTrack, taken: readonly string[]) => {
  const mean = t.notes.reduce((n, x) => n + x.pitch, 0) / t.notes.length
  const list = t.channel === 9 ? ['kit'] : mean < 50 ? ['cellar', 'corner', 'longneck', 'elastic'] : mean > 72 ? ['lantern', 'kalimba', 'bottleflute', 'icicles'] : ['stage', 'felt', 'nightbus', 'windows']
  // With more tracks than sounds of a kind, one is used again, the least used first.
  const uses = (x: string) => taken.filter((y) => y === x).length
  return presetById.get([...list].sort((a, b) => uses(a) - uses(b))[0])!
}
/**
 * A new project that plays a MIDI file: its eight busiest tracks become the instruments, cut into patterns of as many whole
 * bars as fit, four in 4/4, and put in order as scenes. `left` says in words what did not fit.
 */
export function fromMidi(song: MidiSong, name: string): { project: Project; left: string } {
  const p = newProject(name.replace(/\.midi?$/i, '').slice(0, 80) || 'Untitled'), left: string[] = []
  p.tempo = Math.round(Math.max(40, Math.min(240, song.tempo)) * 10) / 10
  if (Math.abs(p.tempo - song.tempo) > 0.1) left.push(`its tempo of ${Math.round(song.tempo)} BPM`)
  if (song.meter && song.meter in METERS) { if (song.meter !== '4/4') p.meter = song.meter as MeterId } else if (song.meter) left.push(`its time signature, ${song.meter}`)
  const bar = METERS[p.meter ?? '4/4'].bar, bars = Math.floor(LONGEST / bar), PAGE = bars * bar
  const keep = new Set([...song.tracks].sort((a, b) => b.notes.length - a.notes.length).slice(0, MAX_PARTS)), tracks = song.tracks.filter((t) => keep.has(t))
  if (song.tracks.length > MAX_PARTS) left.push(`${song.tracks.length - MAX_PARTS} of ${song.tracks.length} tracks`)
  const last = Math.max(...tracks.flatMap((t) => t.notes.map((n) => n.start))), pages = Math.min(MAX_PATTERNS, Math.floor(last / PAGE) + 1)
  if (last >= pages * PAGE) left.push(`everything after bar ${pages * bars}`)
  // A short file loops at its own length, in whole bars.
  const length = pages === 1 ? Math.min(PAGE, (Math.floor(last / bar) + 1) * bar) : PAGE, taken: string[] = []
  let dropped = 0
  // For each instrument, the pattern that holds each page; -1 where it rests.
  const at: number[][] = []
  p.parts = tracks.map((t, i) => {
    const s = soundFor(t, taken), made = Array.from({ length: pages }, (_, k) => {
      const all = t.notes.filter((n) => n.start >= k * PAGE && n.start < k * PAGE + length)
      dropped += Math.max(0, all.length - MAX_NOTES)
      // A drum part plays the twelve hits of the kit, whichever octave they were written in.
      return { ...emptyPattern(length), notes: all.slice(0, MAX_NOTES).map((n, id) => ({ ...n, id: id + 1, start: Math.round((n.start - k * PAGE) * 1e4) / 1e4, length: Math.min(PAGE, n.length), pitch: t.channel === 9 ? 60 + (n.pitch % 12) : n.pitch })) }
    }), played = made.filter((q) => q.notes.length)
    taken.push(s.id)
    at.push(made.map((q) => played.indexOf(q)))
    return { ...newPart(i, s.name), ...(t.name && t.name !== s.name ? { label: t.name } : {}), params: { ...s.params }, cables: s.cables.map((c) => ({ ...c })), level: 0.7, patterns: played.length ? played : [emptyPattern(length)] }
  })
  if (dropped) left.push(`${dropped} notes`)
  const cut = tracks.reduce((n, t) => n + t.notes.filter((x) => x.length > PAGE).length, 0)
  if (cut) left.push(`the end of ${cut === 1 ? 'a note' : `${cut} notes`} longer than ${bars} bars`)
  left.push(...(song.passed ?? []))
  if (pages > 1) {
    p.mode = 'song'
    p.scenes = Array.from({ length: pages }, (_, k) => ({ steps: k === pages - 1 ? Math.min(PAGE, (Math.floor((last - k * PAGE) / bar) + 1) * bar) : PAGE, patterns: at.map((x) => x[k]) }))
  }
  return { project: p, left: left.join(', ') }
}
