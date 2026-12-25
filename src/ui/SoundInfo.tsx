import { BANKS } from '../content/catalog.ts'
import { quickFor } from '../project/schema.ts'
import { inputById, mustParam } from '../spec/instrument.ts'
import { Glyph } from './Glyph.tsx'
import type { Entry } from './library.ts'
import { portName } from './parts.tsx'

const HANDS: Record<string, string> = { 'control.mod': 'Mod wheel', 'control.velocity': 'Velocity' }
const list = (words: readonly string[]) => words.join(', ')
/** Everything known about a sound, for whoever asks: what it is for, how it is made, and what is worth moving. */
export function SoundInfo({ e }: { e: Entry }) {
  const bank = BANKS.find((b) => b.id === e.card?.bank), knobs = quickFor(e).map((id) => mustParam(id).name)
  const hands = e.cables.filter((c) => HANDS[c.from]).map((c) => `${HANDS[c.from]} moves ${portName(inputById.get(c.to)!.name).replace(',', '').toLowerCase().replace(/\b(cv|lfo|vca|fm|am)\b/g, (w) => w.toUpperCase())}`)
  const facts: [string, string][] = [
    ['Family', e.category === 'Yours' ? 'None' : e.category], ['Kind', (e.card?.kind ?? '').replace(/^./, (c) => c.toUpperCase())], ['Bank', bank?.name ?? ''], ['Good for', list(e.card?.genres ?? [])], ['Character', list(e.card?.character ?? [])], ['Words', e.own ? list(e.tags) : ''],
    ['Made with', list(e.made) || 'The filter alone'], ['Plays', e.voices], ['Under the knobs', list(knobs)], ['Hands', hands.join('. ')],
    ['Made by', e.own ? `You, ${new Date(e.own.updated).toLocaleDateString()}` : 'SYNTH-01'],
  ]
  return <div className="about-sound">
    <p><Glyph name={e.category} size={22} />{e.about}</p>
    <dl>{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  </div>
}
