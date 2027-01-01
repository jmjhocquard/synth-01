import { SIGNALS } from '../spec/finish.ts'
import { outputById } from '../spec/instrument.ts'
import type { Cable } from './rules.ts'

/** Colours a cable can be given. */
export const CABLE_COLORS = ['#d9632b', '#7d9a78', '#33363a', '#d8a63a', '#5d7f95', '#b9b2a2'] as const
export const CABLE_NAMES = ['Orange', 'Sage', 'Charcoal', 'Ochre', 'Blue', 'Stone'] as const
/** In place of a colour of its own: the cable shows what runs in it, like its jacks. New cables do. Versions before 2.5 read this number as orange. */
export const BY_SIGNAL = 6
/** What is heard or moved, on the dark plates. */
export const SIGNAL_COLORS = { audio: SIGNALS.yellow, cv: SIGNALS.onDark.blue, pitch: SIGNALS.onDark.green, gate: '#eceeea' } as const
/** A cable as it lies on a dark plate, where charcoal would vanish. The same in the diagram, on the flat panel and in 3D. */
export const cableColor = (c: Pick<Cable, 'color' | 'from'>) => (c.color === BY_SIGNAL ? SIGNAL_COLORS[outputById.get(c.from)?.type ?? 'audio'] : c.color % 6 === 2 ? '#82888e' : CABLE_COLORS[c.color % 6])
