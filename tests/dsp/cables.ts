/** Every single cable the rules allow, one at a time: silent before a key is pressed, silent and without a voice after it is let go. Failed on 2.0.0. */
import { expect, it } from 'vitest'
import { checkConnection } from '../../src/patch/rules.ts'
import { INPUTS, OUTPUTS, inputById } from '../../src/spec/instrument.ts'
import { rig } from './rigs.ts'

const RATE = 16000, SHARDS = 12
const cables = OUTPUTS.flatMap((o) => INPUTS.map((i) => [o.id, i.id] as const)).filter(([a, b]) => checkConnection(a, b, []).ok)
/** Two files share the work, so that they run side by side. */
export const sweep = (half: 0 | 1) => {
  it('there are cables to try', () => { expect(cables.length).toBeGreaterThan(800) })
  it.each(Array.from({ length: SHARDS / 2 }, (_, i) => i * 2 + half))('group %i', (shard) => {
    const bad: string[] = []
    cables.forEach(([from, to], i) => {
      if (i % SHARDS !== shard) return
      const { module } = inputById.get(to)!
      const effect = ['drive', 'phaser', 'chorus', 'delay', 'reverb'].includes(module) ? { [`${module}.on`]: 1 } : {}
      const r = rig({ ...effect, 'delay.sync': 0, 'delay.time': 0.05, 'delay.feedback': 0.2, 'reverb.size': 0, 'env2.release': 0.1, 'lfo1.shape': 3, 'lfo1.rate': 8, 'lfo2.rate': 5 }, `${from}>${to}`, undefined, RATE)
      const loud = (s: number) => { let p = 0; for (let k = 0; k < (s * RATE) / 32; k++) { r.render(); for (const x of r.L) p = Math.max(p, Math.abs(x)) } return p }
      const before = loud(0.25)
      r.liveOn(0, 48, 0.8)
      loud(0.15)
      r.liveOff(0, 48)
      loud(2.8)
      const after = loud(0.25), voices = r.parts[0].voiceCount
      if (before > 1e-4 || after > 1e-4 || voices) bad.push(`${from}>${to} before ${before.toFixed(4)} after ${after.toFixed(4)} voices ${voices}`)
    })
    expect(bad).toEqual([])
  })
}
