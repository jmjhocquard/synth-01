export const CABLE_COLORS = ['#d9632b', '#7d9a78', '#33363a', '#d8a63a', '#5d7f95', '#b9b2a2'] as const
/** What a new cable may get. Charcoal is there to be chosen: beside black panels it is hard to see. */
export const NEW_COLORS = [0, 1, 3, 4, 5] as const
/** On the dark diagram, where charcoal would vanish. */
export const wireColor = (c: number) => (c % 6 === 2 ? '#82888e' : CABLE_COLORS[c % 6])
export const CABLE_NAMES = ['Orange', 'Sage', 'Charcoal', 'Ochre', 'Blue', 'Stone'] as const
