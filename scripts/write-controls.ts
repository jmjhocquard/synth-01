/** Writes docs/CONTROLS.md: every control and jack, with its part in the 3D model, its range and what it does. `node scripts/write-controls.ts` */
import { writeFileSync } from 'node:fs'
import { MODULES } from '../src/spec/instrument.ts'
import { formatValue } from '../src/spec/values.ts'

const row = (...x: string[]) => `| ${x.map((c) => c.replaceAll('|', '/')).join(' | ')} |`
export const controls = () => `# Controls

Made from \`src/spec/instrument.ts\` by \`scripts/write-controls.ts\`. The sound engine, the 3D instrument, the flat drawing, Shape, automation and MIDI all read the same list, so a control has one value everywhere.
In the 3D model a control is the node \`ctl:<id>\`, with its shaft at the given place in millimetres from the lower-left corner of the panel. Double-press or Delete brings back the default.

${MODULES.map((m) => `## ${m.name}
${m.help}

${row('Id', 'Name', 'Kind', 'Range', 'Default', 'x, y', 'What it does')}
|---|---|---|---|---|---|---|
${m.params.map((p) => row(`\`${p.id}\``, p.name, { knob: 'knob', knobL: 'large knob', selector: 'selector', fader: 'fader', switch: 'switch', button: 'button' }[p.kind], p.options ? p.options.join(', ') : `${formatValue(p, p.min)} to ${formatValue(p, p.max)}`, formatValue(p, p.def), `${+p.x.toFixed(1)}, ${+p.y.toFixed(1)}`, p.help)).join('\n')}
${m.inputs.length + m.outputs.length ? `\n${[...m.inputs.map((j) => `- In \`${j.id}\`: ${j.type}${j.normal ? `, wired from \`${j.normal}\` until a cable is plugged in` : ''}`), ...m.outputs.map((j) => `- Out \`${j.id}\`: ${j.type}`)].join('\n')}\n` : ''}`).join('\n')}`
if (process.argv[1]?.endsWith('write-controls.ts')) { writeFileSync(new URL('../docs/CONTROLS.md', import.meta.url), controls()); console.log('docs/CONTROLS.md') }
