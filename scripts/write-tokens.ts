/** Writes the colours of the finishes and of the signals into src/ui/styles/finish.css, from src/spec/finish.ts. `tests/unit/skins.test.ts` fails when somebody forgets to run it. */
import { writeFileSync } from 'node:fs'
import { FINISHES, SIGNALS, type Finish } from '../src/spec/finish.ts'

const NAMES: [keyof Finish, string][] = [['shell', 'shell'], ['onShell', 'on-shell'], ['plate', 'plate-0'], ['raised', 'raised-0'], ['recess', 'recess-0'], ['graphite', 'graphite'], ['ink', 'ink-0'], ['ink2', 'ink-2-0'], ['onDark', 'on-dark']]
const signals = (s: Record<string, unknown>, end: string) => Object.entries(s).filter(([, v]) => typeof v === 'string').map(([k, v]) => `--${k}${end}: ${v};`).join(' ')
export const finishCss = () => [
  '/* Written by scripts/write-tokens.ts from src/spec/finish.ts. Do not edit by hand. */',
  '@layer tokens {',
  `  :root { ${signals(SIGNALS, '-0')} ${signals(SIGNALS.onDark, '-lit')} }`,
  ...Object.entries(FINISHES).map(([id, f]: [string, Finish]) => `  ${id === 'signal' ? ':root, ' : ''}[data-skin='${id}'] { color-scheme: ${f.dark ? 'dark' : 'light'}; ${NAMES.map(([k, n]) => `--${n}: ${f[k]};`).join(' ')} }`),
  '}', '',
].join('\n')
if (process.argv[1]?.endsWith('write-tokens.ts')) writeFileSync(new URL('../src/ui/styles/finish.css', import.meta.url), finishCss())
