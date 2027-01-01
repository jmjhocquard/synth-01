/**
 * The knob of the studio, drawn with the same parts and measures as `src/ui/Knob.tsx` and dressed by the same sheet (`controls.css`). The
 * page has no React, so the drawing is made here, once while the page is built and again when it turns.
 */
const SWEEP = 300
const at = (n: number, r: number) => { const a = ((n - 0.5) * SWEEP * Math.PI) / 180; return [32 + r * Math.sin(a), 32 - r * Math.cos(a)] as const }
export function arc(b: number, r = 26.2) {
  const [x0, y0] = at(0, r), [x1, y1] = at(b, r)
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${b * SWEEP > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`
}
export const turned = (n: number) => `rotate(${((n - 0.5) * SWEEP).toFixed(2)} 32 32)`
const SCALE = Array.from({ length: 11 }, (_, i) => { const [a, b] = at(i / 10, 28.4), [c, d] = at(i / 10, i % 10 ? 30.4 : 32.6); return `M${a.toFixed(2)} ${b.toFixed(2)}L${c.toFixed(2)} ${d.toFixed(2)}` }).join('')
const KNURL = Array.from({ length: 40 }, (_, i) => { const a = (i * Math.PI) / 20, s = Math.sin(a), c = Math.cos(a); return `M${(17 * s).toFixed(2)} ${(17 * c).toFixed(2)}L${(20.2 * s).toFixed(2)} ${(20.2 * c).toFixed(2)}` }).join('')
const HEX = Array.from({ length: 6 }, (_, i) => { const a = (i * Math.PI) / 3; return `${i ? 'L' : 'M'}${(32 + 24.4 * Math.sin(a)).toFixed(2)} ${(32 - 24.4 * Math.cos(a)).toFixed(2)}` }).join('') + 'Z'

/** `mod`: with the blue collar of six sides, for how much one thing moves another. */
export const face = (n: number, mod = false) => `<svg viewBox="0 0 64 64" aria-hidden="true"><path class="dial-scale" d="${SCALE}"/><path class="dial-fill" d="${arc(n)}"/><circle class="dial-cast" cx="33" cy="35" r="25"/>${mod ? `<path class="dial-hex" d="${HEX}"/>` : ''}<circle class="dial-cap" cx="32" cy="32" r="20.6"/><g class="dial-knurl-at" transform="translate(32 32)"><path class="dial-knurl" d="${KNURL}"/></g><circle class="dial-top" cx="32" cy="32" r="15.6"/><path class="dial-lit" d="M20.6 23.6A14.9 14.9 0 0 1 43.4 23.6"/><circle class="dial-rim" cx="32" cy="32" r="15.6"/><g class="dial-turn" transform="${turned(n)}"><path class="dial-mark out" d="M32 11.6V16.6"/><path class="dial-mark" d="M32 17V27"/></g></svg>`
