/** Everything the page counts comes from the instrument itself, so it can never say more or less than is there. */
import { DEMOS } from '../../src/content/demos.ts'
import { LESSONS } from '../../src/content/lessons.ts'
import { PHRASES, RHYTHMS } from '../../src/content/phrasebook.ts'
import { PRESETS } from '../../src/content/presets.ts'
import { MAX_VOICES } from '../../src/dsp/math.ts'
import { MAX_PARTS } from '../../src/dsp/score.ts'
import { MAX_PATTERNS } from '../../src/project/schema.ts'
import { INPUTS, MODULES, OUTPUTS, PARAMS, moduleById, paramById } from '../../src/spec/instrument.ts'

export const FACTS = {
  modules: MODULES.length, controls: PARAMS.length, jacks: INPUTS.length + OUTPUTS.length, wired: INPUTS.filter((i) => i.normal).length,
  sounds: PRESETS.length, songs: DEMOS.length, phrases: PHRASES.length, rhythms: RHYTHMS.length, lessons: LESSONS.length, voices: MAX_VOICES,
  filters: paramById.get('filter.mode')?.options?.length ?? 0,
}
/** How much there can be of it. */
export const LIMITS = { instruments: MAX_PARTS, patterns: MAX_PATTERNS }
/** The name of a module as it is printed on its plate. */
export const plate = (id: string) => moduleById.get(id)!.title
const GITHUB = 'https://github.com/jmjhocquard/synth-01'
export const LINKS = {
  github: GITHUB, guide: `${GITHUB}/blob/main/docs/USER_GUIDE.md`, changes: `${GITHUB}/blob/main/CHANGELOG.md`, problem: `${GITHUB}/issues`, licence: `${GITHUB}/blob/main/LICENSE`,
  page: 'https://jmjhocquard.github.io/synth-01/',
}
