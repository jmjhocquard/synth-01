import { INPUTS, inputById, outputById } from '../spec/instrument.ts'
import type { SignalType } from '../spec/types.ts'

export interface Cable {
  id: string
  /** Output port id. */
  from: string
  /** Input port id. */
  to: string
  /** Attenuverter on the cable, -1..1. */
  amount: number
  color: number
}

/** Which signals an input will take. Anything refused here would be silent, stuck or painful. */
const ACCEPTS: Record<SignalType, readonly SignalType[]> = {
  audio: ['audio', 'cv'],
  cv: ['cv', 'audio', 'pitch', 'gate'],
  pitch: ['pitch', 'cv'],
  gate: ['gate', 'cv'],
}
const NAMES: Record<SignalType, string> = { audio: 'audio', cv: 'control voltage', pitch: 'pitch', gate: 'gate' }

export type Verdict = { ok: true; feedback: boolean } | { ok: false; reason: string }

/** Module-level edges: cables, plus every internal connection a cable has not replaced. */
export function moduleEdges(cables: readonly Cable[]): Map<string, Set<string>> {
  const g = new Map<string, Set<string>>()
  const add = (a: string, b: string) => {
    const s = g.get(a) ?? new Set<string>()
    s.add(b)
    g.set(a, s)
  }
  const patched = new Set(cables.map((c) => c.to))
  for (const c of cables) {
    const f = outputById.get(c.from), t = inputById.get(c.to)
    if (f && t) add(f.module, t.module)
  }
  for (const i of INPUTS) if (i.normal && !patched.has(i.id)) add(outputById.get(i.normal)!.module, i.module)
  return g
}

function reaches(g: Map<string, Set<string>>, from: string, to: string): boolean {
  const seen = new Set<string>([from]), stack = [from]
  while (stack.length) {
    const n = stack.pop()!
    if (n === to) return true
    for (const m of g.get(n) ?? []) if (!seen.has(m)) { seen.add(m); stack.push(m) }
  }
  return false
}

const EFFECTS = ['drive', 'phaser', 'chorus', 'delay', 'reverb']
/** Effects have one audio input each. Follows them upstream from `at`: true if `goal` comes up before anything else does. */
function sealed(cables: readonly Cable[], at: string, goal: string): boolean {
  for (let i = 0; i < EFFECTS.length && EFFECTS.includes(at); i++) {
    if (at === goal) return true
    const to = `${at}.in`
    at = outputById.get(cables.find((c) => c.to === to)?.from ?? inputById.get(to)!.normal!)!.module
  }
  return false
}
/** The newest cable in a loop that must not exist, looking at the whole patch, or null. */
function fault(cables: readonly Cable[]): { cable: Cable; reason: string } | null {
  const g = moduleEdges(cables)
  for (const c of cables.toReversed()) {
    const f = outputById.get(c.from)!, t = inputById.get(c.to)!
    // A looping gate has no level to limit, so it would latch or chatter.
    if (t.type === 'gate' && reaches(g, t.module, f.module)) return { cable: c, reason: 'A gate cannot feed back into its own source.' }
    // Effects that hear only each other would shut out the notes, and howl for ever.
    if (t.type === 'audio' && EFFECTS.includes(t.module) && sealed(cables, f.module, t.module)) return { cable: c, reason: 'These effects would hear only each other, and no note could get in.' }
  }
  return null
}

export function checkConnection(from: string, to: string, cables: readonly Cable[]): Verdict {
  const f = outputById.get(from), t = inputById.get(to)
  if (!f) return { ok: false, reason: 'Start from an output jack.' }
  if (!t) return { ok: false, reason: 'End on an input jack.' }
  if (!ACCEPTS[t.type].includes(f.type)) return { ok: false, reason: `${t.name} takes ${ACCEPTS[t.type].map((k) => NAMES[k]).join(' or ')}, not ${NAMES[f.type]}.` }
  const rest = cables.filter((c) => c.to !== to)
  const bad = fault([...rest, { id: '', from, to, amount: 1, color: 0 }])
  if (bad) return { ok: false, reason: bad.reason }
  return { ok: true, feedback: reaches(moduleEdges(rest), t.module, f.module) }
}

let n = 0
export const cableId = () => `c${Date.now().toString(36)}${(n++).toString(36)}`

/** Adds a cable. An input holds one plug, so the previous one is pulled. */
export function connect(cables: readonly Cable[], cable: Cable): Cable[] {
  const v = checkConnection(cable.from, cable.to, cables)
  if (!v.ok) throw new Error(v.reason)
  return [...cables.filter((c) => c.to !== cable.to), cable]
}

/**
 * Drops anything a patch should not contain: unknown ports, bad types, doubled inputs, forbidden loops. Loops are judged
 * on the whole patch, because one cable can replace the internal connection that would close a loop through another.
 */
export function cleanCables(cables: readonly Cable[]): Cable[] {
  let out: Cable[] = []
  for (const c of cables) {
    const f = outputById.get(c.from), t = inputById.get(c.to)
    if (f && t && ACCEPTS[t.type].includes(f.type)) out = [...out.filter((x) => x.to !== c.to), c]
  }
  for (let bad = fault(out); bad; bad = fault(out)) { const drop = bad.cable; out = out.filter((c) => c !== drop) }
  return out
}
