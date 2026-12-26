import type { Note } from '../dsp/score.ts'

export class MidiError extends Error {}
export interface MidiTrack { name: string; channel: number; notes: Omit<Note, 'id'>[] }
export interface MidiSong { tempo: number; tracks: MidiTrack[] }
/** Anything larger is not music for this instrument. */
const MOST = 40000

/** Reads a Standard MIDI File of type 0 or 1: notes per track and channel, in sixteenth steps, and the first tempo. */
export function readMidi(b: Uint8Array): MidiSong {
  let at = 0
  const need = (n: number) => { if (at + n > b.length) throw new MidiError('This MIDI file ends too early.') }
  const u8 = () => { need(1); return b[at++] }
  const u16 = () => (u8() << 8) | u8()
  const u32 = () => u16() * 65536 + u16()
  const text = (n: number) => { need(n); const s = new TextDecoder().decode(b.subarray(at, at + n)); at += n; return s }
  const vary = () => { let v = 0; for (let i = 0; i < 4; i++) { const x = u8(); v = v * 128 + (x & 127); if (x < 128) return v } throw new MidiError('This MIDI file is damaged.') }
  if (b.length < 14 || text(4) !== 'MThd') throw new MidiError('This is not a MIDI file.')
  const head = u32(), format = u16(), count = u16(), division = u16()
  if (format > 1) throw new MidiError('This kind of MIDI file holds separate songs. Save it as type 0 or 1.')
  if (division & 0x8000 || !division) throw new MidiError('This MIDI file counts in film frames instead of beats.')
  at = 8 + head
  const tracks: MidiTrack[] = []
  let tempo = 0, first = Infinity, total = 0
  for (let k = 0; k < count && at + 8 <= b.length; k++) {
    const tag = text(4), size = u32(), end = Math.min(b.length, at + size)
    if (tag !== 'MTrk') { at = end; k--; continue }
    const mine = new Map<number, MidiTrack>(), open = new Map<number, { done: number; all: { at: number; vel: number }[] }>()
    let tick = 0, running = 0, name = ''
    const close = (key: number, until: number) => {
      const list = open.get(key), o = list?.all[list.done]
      if (!list || !o) return
      if (++list.done === list.all.length) open.delete(key)
      const ch = key >> 7, start = (o.at * 4) / division
      if (!mine.has(ch)) mine.set(ch, { name: '', channel: ch, notes: [] })
      mine.get(ch)!.notes.push({ start, length: Math.max(0.05, ((until - o.at) * 4) / division), pitch: key & 127, velocity: Math.max(0.05, o.vel / 127), accent: false, probability: 1 })
    }
    while (at < end) {
      tick += vary()
      if (at >= end) break
      let s = b[at]
      if (s < 0x80) { if (!running) throw new MidiError('This MIDI file is damaged.'); s = running } else at++
      if (s === 0xff) {
        const kind = u8(), n = vary()
        need(n)
        if (kind === 0x51 && n === 3 && tick < first) { first = tick; tempo = 60000000 / Math.max(1, (b[at] << 16) | (b[at + 1] << 8) | b[at + 2]) }
        if (kind === 3 && !name) { name = text(n); continue }
        at += n
        if (kind === 0x2f) break
      } else if (s === 0xf0 || s === 0xf7) { const n = vary(); need(n); at += n } else if (s > 0xf0) throw new MidiError('This MIDI file is damaged.')
      else {
        running = s
        const kind = s & 0xf0, a = u8() & 127, v = kind === 0xc0 || kind === 0xd0 ? 0 : u8() & 127, key = ((s & 15) << 7) | a
        if (kind === 0x90 && v > 0) {
          // Counted as they begin: notes that never end would pile up unseen.
          if (++total > MOST) throw new MidiError('This MIDI file has too many notes.')
          const list = open.get(key) ?? { done: 0, all: [] }
          open.set(key, list)
          list.all.push({ at: tick, vel: v })
        } else if (kind === 0x80 || kind === 0x90) close(key, tick)
      }
    }
    for (const key of [...open.keys()]) while (open.has(key)) close(key, tick)
    at = end
    for (const t of mine.values()) tracks.push({ ...t, name: name.replace(/\p{Cc}/gu, '').trim().slice(0, 40), notes: t.notes.sort((x, y) => x.start - y.start || x.pitch - y.pitch) })
  }
  if (!tracks.length) throw new MidiError('There are no notes in this MIDI file.')
  return { tempo: tempo || 120, tracks }
}
