import { BANKS } from '../content/catalog.ts'
import { quickFor } from '../project/schema.ts'
import { inputById, moduleById, mustParam } from '../spec/instrument.ts'
import { formatValue } from '../spec/values.ts'
import { Glyph } from './Glyph.tsx'
import type { Entry } from './library.ts'
import { portName } from './parts.tsx'

const HANDS: Record<string, string> = { 'control.mod': 'Mod wheel', 'control.velocity': 'Velocity' }
const list = (words: readonly string[]) => words.join(', ')
/** Parts of a sound that may be mixed, with the word a player knows them by. */
const SOURCES = { a: 'oscillator A', b: 'oscillator B', sub: 'sub oscillator', noise: 'noise', sampler: 'sampler', grains: 'grains' } as const
const EFFECTS = ['drive', 'phaser', 'chorus', 'delay', 'reverb'] as const
/** What is in the mix, the loudest first, and what it runs through. */
export function madeOf(params: Readonly<Record<string, number>>): { sources: string[]; effects: string[] } {
  const loud = (k: string) => params[`mixer.${k}`] ?? 0
  return { sources: Object.entries(SOURCES).filter(([k]) => loud(k) > 0).sort(([a], [b]) => loud(b) - loud(a)).map(([k, name]) => `${name} ${Math.round(loud(k) * 100)}%`), effects: EFFECTS.filter((e) => params[`${e}.on`] > 0.5) }
}
/** Everything known about a sound, for whoever asks: what it is for, how it is made, and what is worth moving. */
export function SoundInfo({ e }: { e: Entry }) {
  const bank = BANKS.find((b) => b.id === e.card?.bank), knobs = quickFor(e).map(mustParam), { sources, effects } = madeOf(e.params)
  const hands = e.cables.filter((c) => HANDS[c.from]).map((c) => `${HANDS[c.from]} moves ${portName(inputById.get(c.to)!.name).replace(',', '').toLowerCase().replace(/\b(cv|lfo|vca|fm|am)\b/g, (w) => w.toUpperCase())}`)
  const facts: [string, string][] = [
    ['Family', e.category === 'Yours' ? 'None' : e.category], ['Kind', (e.card?.kind ?? '').replace(/^./, (c) => c.toUpperCase())], ['Bank', bank?.name ?? ''], ['Good for', list(e.card?.genres ?? [])], ['Character', list(e.card?.character ?? [])], ['Words', e.own ? list(e.tags) : ''],
    ['Made with', list(e.made) || 'The filter alone'], ['In the mix', list(sources).replace(/^./, (c) => c.toUpperCase()) || 'Only what its cables bring'], ['Effects', effects.map((x) => moduleById.get(x)!.name).join(', ') || 'None'], ['Plays', e.voices], ['Hands', hands.join('. ')],
    ['Made by', e.own ? `You, ${new Date(e.own.updated).toLocaleDateString()}` : 'SYNTH-01'],
  ]
  return <div className="about-sound">
    <p><Glyph name={e.category} size={22} />{e.about}</p>
    <div className="about-knobs"><b>The four knobs to turn first</b><ul className="glass">{knobs.map((k) => <li key={k.id}><span>{moduleById.get(k.module)!.name}, {k.name}</span><b>{formatValue(k, e.params[k.id] ?? k.def)}</b><small>{k.help}</small></li>)}</ul></div>
    <dl>{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  </div>
}
