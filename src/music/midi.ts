import { hash01 } from '../dsp/math.ts'
import { METERS, type Note, type PartScore, type Pattern, type Score, type Scene, placed, slotOf, strikeGap, swung } from '../dsp/score.ts'

const PPQ = 480
const STEP = PPQ / 4
const varLen = (n: number): number[] => {
  const out = [n & 127]
  for (let v = n >>> 7; v > 0; v >>>= 7) out.unshift((v & 127) | 128)
  return out
}
const str = (s: string) => [...new TextEncoder().encode(s)]
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const chunk = (tag: string, body: number[]) => [...str(tag), ...u32(body.length), ...body]

interface Ev { at: number; order: number; data: number[] }
const track = (name: string, evs: Ev[], end: number) => {
  const body = [0, 0xff, 3, ...varLen(str(name).length), ...str(name)]
  let last = 0
  for (const e of evs.sort((a, b) => a.at - b.at || a.order - b.order)) { body.push(...varLen(e.at - last), ...e.data); last = e.at }
  body.push(...varLen(Math.max(0, end - last)), 0xff, 0x2f, 0)
  return chunk('MTrk', body)
}

/** Type 1 Standard MIDI File: a tempo track and one track per instrument, swing written into the timing. */
export function toMidi(s: Omit<Score, 'parts'> & { name: string; parts: (PartScore & { name: string; label?: string })[] }): Uint8Array<ArrayBuffer> {
  const longest = Math.max(1, ...s.parts.map((p) => p.patterns[p.active]?.length ?? 0))
  const song = s.mode === 'song' && s.scenes.length > 0
  const scenes: Scene[] = song ? s.scenes : [{ steps: longest, patterns: s.parts.map((p) => p.active) }]
  const end = Math.round(scenes.reduce((n, x) => n + x.steps, 0) * STEP)
  const us = Math.round(60000000 / s.tempo), [top, under] = (s.meter ?? '4/4').split('/').map(Number)
  // Files are limited to a size any sequencer opens; no project made in the app comes near it.
  let left = 200000
  const chunks = [track(s.name, [
    { at: 0, order: 0, data: [0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255] },
    { at: 0, order: 1, data: [0xff, 0x58, 4, top, Math.log2(under), METERS[s.meter ?? '4/4'].beat * 6, 8] },
  ], end)]
  const solo = s.parts.some((p) => p.solo)
  s.parts.forEach((p, ch) => {
    if (p.mute || (solo && !p.solo)) return
    // The same choices and note ends as in the engine (Rack.sequence and Rack.fire), so the file plays what is heard.
    const played: { on: number; off: number; pitch: number; vel: number }[] = [], ringing = new Map<number, { on: number; off: number }>()
    let origin = 0
    scenes.forEach((sc, k) => {
      const idx = sc.patterns[ch], pat: Pattern | undefined = p.patterns[idx], hits: { at: number; until: number; n: Note }[] = []
      if (pat) for (let loop = 0; loop * pat.length < sc.steps; loop++) for (const n of pat.notes) {
        if (n.start >= pat.length) continue
        if (n.probability < 1 && hash01(s.seed, slotOf(s, ch) * 64 + idx, n.id, loop + (song ? k : -1) * 1024) >= n.probability) continue
        const times = n.repeat ?? 1, gap = strikeGap(n)
        for (let hit = 0; hit < times; hit++) {
          const start = n.start + hit * gap, at = loop * pat.length + placed(start, pat.length, s.swing)
          if (start >= pat.length || at >= sc.steps) break
          if (--left < 0) throw new Error('This song has more than 200,000 notes, which is too many for a MIDI file.')
          hits.push({ at, until: at + swung(Math.min(start + n.length / times, start + pat.length), s.swing) - swung(start, s.swing), n })
        }
      }
      for (const { at, until, n } of hits.sort((x, y) => x.at - y.at)) {
        const on = Math.min(end - 1, Math.round((origin + at) * STEP)), off = Math.min(end, Math.max(on + 1, Math.round((origin + until) * STEP) - 1))
        // Struck again before its end, a note stops first.
        const before = ringing.get(n.pitch)
        if (before && before.off > on) before.off = on
        const note = { on, off, pitch: n.pitch, vel: Math.max(1, Math.round(Math.min(1, n.accent ? n.velocity * 1.2 + 0.2 : n.velocity) * 127)) }
        ringing.set(n.pitch, note)
        played.push(note)
      }
      origin += sc.steps
    })
    const evs: Ev[] = played.filter((x) => x.off > x.on).flatMap((x) => [{ at: x.on, order: 1, data: [0x90 | ch, x.pitch, x.vel] }, { at: x.off, order: 0, data: [0x80 | ch, x.pitch, 0] }])
    if (evs.length) chunks.push(track(p.label || p.name, evs, end))
  })
  return new Uint8Array([...chunk('MThd', [0, 1, 0, chunks.length, PPQ >> 8, PPQ & 255]), ...chunks.flat()])
}

export interface MidiMessage {
  type: 'on' | 'off' | 'cc' | 'bend' | 'start' | 'continue' | 'stop' | 'clock' | 'pressure' | 'program'
  channel: number
  a: number
  b: number
}
/** Reads one channel or transport message. Unknown and system-exclusive data returns null. */
export function parseMidi(d: ArrayLike<number>): MidiMessage | null {
  const s = d[0], a = d[1] ?? 0, b = d[2] ?? 0
  if (s === undefined || s < 0x80) return null
  if (s === 0xf8) return { type: 'clock', channel: 0, a: 0, b: 0 }
  if (s === 0xfa) return { type: 'start', channel: 0, a: 0, b: 0 }
  if (s === 0xfb) return { type: 'continue', channel: 0, a: 0, b: 0 }
  if (s === 0xfc) return { type: 'stop', channel: 0, a: 0, b: 0 }
  const channel = s & 15
  switch (s & 0xf0) {
    case 0x90: return { type: b > 0 ? 'on' : 'off', channel, a, b: b / 127 }
    case 0x80: return { type: 'off', channel, a, b: b / 127 }
    case 0xb0: return { type: 'cc', channel, a, b: b / 127 }
    // Pressure on one key is taken like pressure on all of them: the engine has no modulation per note.
    case 0xa0: return { type: 'pressure', channel, a: 0, b: b / 127 }
    case 0xd0: return { type: 'pressure', channel, a: 0, b: a / 127 }
    case 0xc0: return { type: 'program', channel, a, b: 0 }
    case 0xe0: {
      const v = ((b << 7) | a) - 8192
      return { type: 'bend', channel, a: 0, b: v < 0 ? v / 8192 : v / 8191 }
    }
    default: return null
  }
}
