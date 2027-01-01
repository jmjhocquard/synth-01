/**
 * The five finishes, for the page and for the 3D instrument alike. `styles/tokens.css` repeats them for the browser and
 * `tests/unit/skins.test.ts` holds both together. The ids are stored with a person's settings and stay as they are.
 */
export interface Finish {
  name: string
  dark: boolean
  /** Case and the ground of the page; plates; what stands proud of a plate; what lies in it. */
  shell: string; plate: string; raised: string; recess: string
  /** The dark plates: effects, output, patch bay, dark keys. */
  graphite: string
  /** Lettering on the light plates, and its quieter form. On the dark plates it is `onDark`. */
  ink: string; ink2: string; onDark: string
  /** Lettering on the shell itself. */
  onShell: string
}
export const FINISHES = {
  signal: { name: 'Aluminium', dark: false, shell: '#cfd1ce', plate: '#e2e3e0', raised: '#eeefec', recess: '#b4b7b3', graphite: '#2a2c2d', ink: '#17191a', ink2: '#4a4e4d', onDark: '#eceeea', onShell: '#17191a' },
  ivory: { name: 'Bone', dark: false, shell: '#d6d0c2', plate: '#e9e4d8', raised: '#f4f0e7', recess: '#bdb6a6', graphite: '#33302b', ink: '#1b1813', ink2: '#514c41', onDark: '#f0ebdf', onShell: '#1b1813' },
  graphite: { name: 'Graphite', dark: true, shell: '#1d1f20', plate: '#2b2e30', raised: '#393d3f', recess: '#141516', graphite: '#111213', ink: '#eceeea', ink2: '#b4b9b6', onDark: '#eceeea', onShell: '#eceeea' },
  olive: { name: 'Field', dark: false, shell: '#858b6b', plate: '#dcddca', raised: '#ebecdd', recess: '#b6b89f', graphite: '#2b2e22', ink: '#16180f', ink2: '#454936', onDark: '#eeeddd', onShell: '#16180f' },
  cobalt: { name: 'Cobalt', dark: false, shell: '#24345c', plate: '#e0e4ea', raised: '#eff2f6', recess: '#b3bbc8', graphite: '#151f39', ink: '#0e1424', ink2: '#3c465c', onDark: '#eaeef8', onShell: '#eaeef8' },
} as const satisfies Record<string, Finish>

/** What a colour means is the same in every finish. `onDark` is the lighter form for glass and dark plates. */
export const SIGNALS = {
  yellow: '#f6b800', red: '#dd2e1b', blue: '#2e62d9', green: '#167a4e',
  onDark: { yellow: '#f6b800', red: '#ff6a55', blue: '#7fa6ff', green: '#62d29a' },
} as const
