import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { DEMOS } from '../../src/content/demos.ts'
import { LESSONS } from '../../src/content/lessons.ts'
import { PHRASES, RHYTHMS } from '../../src/content/phrasebook.ts'
import { PRESETS } from '../../src/content/presets.ts'
import { MAX_VOICES } from '../../src/dsp/math.ts'
import { INPUTS, MODULES, OUTPUTS, PARAMS } from '../../src/spec/instrument.ts'

it('the page about the instrument counts what is there', () => {
  const page = readFileSync('about.html', 'utf8')
  for (const said of [`${MODULES.length} modules`, `${PARAMS.length} controls`, `${INPUTS.length + OUTPUTS.length} jacks`, `one of ${PRESETS.length} sounds`, `${PRESETS.length} sounds, ${DEMOS.length} songs, ${PHRASES.length} phrases, ${RHYTHMS.length} rhythms`, `${LESSONS.length} lessons`, `${MAX_VOICES} for each instrument`]) expect(page).toContain(said)
})
