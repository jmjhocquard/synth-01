/** Writes the instrument spec as JSON for the Blender build. Run with `pnpm spec`. */
import { writeFileSync } from 'node:fs'
import { ARROWS, BAY, BODY, BRACKET, CAP_MOD, DECK, INPUTS, MODULES, OUTPUTS, SEAM, STAGES, traces, WAYS } from '../src/spec/instrument.ts'
import { FINISH } from '../src/three/skins.ts'

export const spec = () => `${JSON.stringify({ body: BODY, seam: SEAM, bay: { ...BAY, traces: traces(INPUTS, OUTPUTS) }, deck: DECK, capMod: [...CAP_MOD], ways: WAYS, arrows: ARROWS, stages: STAGES, bracket: BRACKET, modules: MODULES, finish: FINISH.signal }, null, 1)}\n`
if (process.argv[1]?.endsWith('export-spec.ts')) {
  writeFileSync(new URL('../blender/instrument.json', import.meta.url), spec())
  const n = (f: (m: (typeof MODULES)[number]) => number) => MODULES.reduce((s, m) => s + f(m), 0)
  console.log(`${MODULES.length} modules, ${n((m) => m.params.length)} controls, ${n((m) => m.inputs.length)} inputs, ${n((m) => m.outputs.length)} outputs`)
}
