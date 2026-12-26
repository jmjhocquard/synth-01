import type { Cable } from '../patch/rules.ts'
import { INPUTS, MODULES, OUTPUTS, inputById, moduleById, mustParam, outputById } from '../spec/instrument.ts'

export interface Edge {
  /** Output index, or -1 when nothing arrives. */
  src: number
  amount: number
  /** Runs against processing order: one block late and soft-limited. */
  feedback: boolean
  patched: boolean
}
export interface Graph {
  /** Module indices in processing order. */
  order: number[]
  edges: Edge[]
  /** The patch does not fall silent by itself when a key is lifted: something reaches the effects past the amplifier, or holds it open. */
  open: boolean
  /** Effects feed each other in a circle, so what is left in them may grow again by itself. */
  loop: boolean
}

export const MODULE_INDEX = new Map(MODULES.map((m, i) => [m.id, i]))
export const MODULE_OF_OUTPUT = OUTPUTS.map((o) => MODULE_INDEX.get(o.module)!)
export const isVoice = MODULES.map((m) => m.domain === 'voice')
export const MODULE_OF_INPUT = INPUTS.map((o) => MODULE_INDEX.get(o.module)!)

/** Inputs that do nothing while this parameter is zero. Lets the kernel skip unheard modules. */
export const GATED_BY = new Int32Array(INPUTS.length).fill(-1)
for (const i of INPUTS) {
  const same: Record<string, string> = {
    'oscA.fm': 'oscA.fm', 'oscA.pwm': 'oscA.pwm', 'oscB.fm': 'oscB.fm', 'oscB.scan': 'oscB.scan',
    'filter.env': 'filter.env', 'util.a': 'util.a', 'util.b': 'util.b',
  }
  const p = i.module === 'mixer' ? i.id : same[i.id]
  if (p) GATED_BY[i.index] = mustParam(p).index
}

/**
 * Orders modules so signals arrive within the same block. Depth-first from the output:
 * an edge back to a module still being visited is a feedback edge and reads the last block.
 */
export function compile(cables: readonly Cable[]): Graph {
  const edges: Edge[] = INPUTS.map((i) => ({
    src: i.normal ? outputById.get(i.normal)!.index : -1, amount: 1, feedback: false, patched: false,
  }))
  for (const c of cables) {
    const to = INPUTS.find((i) => i.id === c.to), from = outputById.get(c.from)
    if (to && from) edges[to.index] = { src: from.index, amount: c.amount, feedback: false, patched: true }
  }
  const state = new Uint8Array(MODULES.length)
  const order: number[] = []
  const visit = (m: number) => {
    state[m] = 1
    for (const i of MODULES[m].inputs) {
      const e = edges[i.index]
      if (e.src < 0) continue
      const s = MODULE_OF_OUTPUT[e.src]
      if (state[s] === 1) e.feedback = true
      else if (state[s] === 0) visit(s)
    }
    state[m] = 2
    order.push(m)
  }
  visit(MODULE_INDEX.get('master')!)
  for (let m = 0; m < MODULES.length; m++) if (state[m] === 0) visit(m)
  return { order, edges, open: isOpen(edges), loop: edges.some((e, i) => e.feedback && !isVoice[MODULE_OF_OUTPUT[e.src]] && !isVoice[MODULE_OF_INPUT[i]]) }
}
/** A voice closes by itself when all it sends out comes from the amplifier, opened by an envelope that follows the key. */
function isOpen(edges: readonly Edge[]) {
  const from = (input: string) => { const { src } = edges[inputById.get(input)!.index]; return src < 0 ? '' : OUTPUTS[src].id }
  const env = from('vca.cv').replace('.out', '')
  return !['env1', 'env2'].includes(env) || from(`${env}.gate`) !== 'control.gate' ||
    INPUTS.some((i) => i.type === 'audio' && moduleById.get(i.module)!.domain === 'global' && edges[i.index].src >= 0 && isVoice[MODULE_OF_OUTPUT[edges[i.index].src]] && from(i.id) !== 'vca.out')
}
