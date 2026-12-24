/** Writes the instrument spec as JSON for the Blender build. Run with `pnpm spec`. */
import { writeFileSync } from 'node:fs'
import { BODY, DECK, MODULES } from '../src/spec/instrument.ts'

const out = new URL('../blender/instrument.json', import.meta.url)
writeFileSync(out, `${JSON.stringify({ body: BODY, deck: DECK, modules: MODULES }, null, 1)}\n`)
const n = (f: (m: (typeof MODULES)[number]) => number) => MODULES.reduce((s, m) => s + f(m), 0)
console.log(`${MODULES.length} modules, ${n((m) => m.params.length)} controls, ${n((m) => m.inputs.length)} inputs, ${n((m) => m.outputs.length)} outputs`)
