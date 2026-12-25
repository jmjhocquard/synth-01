/** Names of the twelve hits in the drum sample, by pitch class. */
export const DRUMS: Record<number, string> = { 0: 'Kick', 1: 'Rim', 2: 'Snare', 3: 'Clap', 4: 'Low tom', 5: 'Mid tom', 6: 'Closed hat', 7: 'High tom', 8: 'Shaker', 9: 'Crash', 10: 'Open hat', 11: 'Bell' }
/** Whether a sound plays the drum sample, where each key is another drum. */
export const isKit = (p: { params: Record<string, number> }) => p.params['mixer.sampler'] > 0 && p.params['sampler.sample'] === 4
