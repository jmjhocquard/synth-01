/** The instrument's own pictograms: what a wave, a filter, an effect or a family of sounds does, drawn on one 24 by 24 grid with one line. */
const PATHS = {
  sine: 'M3 12c2.5-9 6.5-9 9 0s6.5 9 9 0', triangle: 'M3 12 7.5 5l9 14L21 12', saw: 'M3 18V6l9 12V6l9 12', pulse: 'M3 17V7h6v10h6V7h6v10', ramp: 'M3 18 12 6v12l9-12v12', square: 'M3 17V7h9v10h9V7', random: 'M3 14h4V8h4v9h4V5h3v8h3',
  low24: 'M3 8h9c3 0 3.5 2 5 11', low12: 'M3 8h8c4 0 6 3 10 9', band: 'M3 18c5 0 6-11 9-11s4 11 9 11', high: 'M21 8h-9c-3 0-3.5 2-5 11', notch: 'M3 8h5c2.5 0 3 10 4 10s1.5-10 4-10h5',
  once: 'M4 12h15M15 8l4 4-4 4', loop: 'M17 7H8a5 5 0 0 0 0 10h8a5 5 0 0 0 4.6-7M14 4l3 3-3 3', pingpong: 'M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4', reverse: 'M20 12H5M9 8l-4 4 4 4',
  oscA: 'M3 12c1.6-7 4.4-7 6 0s4.4 7 6 0V6l6 11', oscB: 'M3 19c2-5 4-5 6 0s4 5 6 0M6 13.5c2-5 4-5 6 0s4 5 6 0M9 8c2-5 4-5 6 0s4 5 6 0', noise: 'M3 11v2M6 8v8M9 5v14M12 10v5M15 4v15M18 9v7M21 11v3',
  sampler: 'M3 5h18v14H3zM6 12h1.5l1.5-3 2 6 2-5 1.5 2H18', grains: 'M5 9h.01M8 15h.01M10 6h.01M12 12h.01M15 17h.01M16 8h.01M20 13h.01M19 5h.01M4 18h.01', mixer: 'M6 4v16M12 4v16M18 4v16M4 14h4M10 8h4M16 12h4',
  filter: 'M3 9h7c3 0 3-4 4.5-4S17 10 20 19', env1: 'M3 19 7 5l4 6h6l4 8', env2: 'M3 19 7 5l4 6h6l4 8', vca: 'M5 4v16l15-8z', lfo1: 'M3 12c2.5-9 6.5-9 9 0s6.5 9 9 0', lfo2: 'M3 12c2.5-9 6.5-9 9 0s6.5 9 9 0', util: 'M8 4v8M4 8h8M13 17h7',
  control: 'M3 5h18v14H3zM9 5v14M15 5v14M7.5 5v8h3V5M13.5 5v8h3V5', arp: 'M3 18h4v-4h4v-4h4V6h6',
  drive: 'M3 18h3c5 0 6-12 11-12h4', phaser: 'M3 8c2 0 2 8 4.5 8S10 8 12 8s2 8 4.5 8S19 8 21 8', chorus: 'M3 10c2.5-6 6.5-6 9 0s6.5 6 9 0M3 15c2.5-6 6.5-6 9 0s6.5 6 9 0', delay: 'M4 19V5M10 19V9M15 19v-6M20 19v-3', reverb: 'M4 19V5c3 8 8 13 17 14z', master: 'M4 9v6h4l5 4V5L8 9zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11',
  Bass: 'M5 20c7-2 11-6 11-11a5 5 0 0 0-10 0c0 3 4 3 4 0M20 7h.01M20 12h.01', Lead: 'M14 17V4l5 4M14 17a3.5 3 0 1 1-7 0 3.5 3 0 0 1 7 0z', Pluck: 'M4 19V4c2 9 7 14 17 15', Pad: 'M3 19c5 0 5-13 9-13s4 13 9 13', Effect: 'M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3',
  Drums: 'M4 8c0-2 3.5-3.5 8-3.5S20 6 20 8s-3.5 3.5-8 3.5S4 10 4 8zM4 8v8c0 2 3.5 3.5 8 3.5s8-1.5 8-3.5V8',
} as const
type Name = keyof typeof PATHS
const SAME: Record<string, Name> = { Keys: 'control', Arp: 'arp', Texture: 'grains' }
export function Glyph({ name, size = 20 }: { name: string; size?: number }) {
  const d = PATHS[(SAME[name] ?? name) as Name]
  return d ? <svg className="glyph" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg> : null
}
/** Choices that are easier to see than to read, in the order of their options. */
export const PICTURES: Record<string, readonly Name[]> = {
  'oscA.wave': ['sine', 'triangle', 'saw', 'pulse'], 'lfo1.shape': ['sine', 'triangle', 'ramp', 'square', 'random'], 'lfo2.shape': ['sine', 'triangle', 'ramp', 'square', 'random'],
  'filter.mode': ['low24', 'low12', 'band', 'high', 'notch'], 'sampler.mode': ['once', 'loop', 'pingpong', 'reverse'],
}
/** A module's engraved name as it is written in a sentence: "OSCILLATOR A" becomes "Oscillator A". */
export const plain = (title: string) => title.replace(/[A-Z]{2,}/g, (w) => (w === 'LFO' || w === 'VCA' ? w : w[0] + w.slice(1).toLowerCase()))
