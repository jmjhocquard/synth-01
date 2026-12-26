import { memo } from 'react'

const COLUMNS = 96
/** A recording drawn small from what the list knows of it. No sound is loaded for it. */
export const Wave = memo(function Wave({ shape }: { shape: Int8Array }) {
  const n = shape.length / 2
  let top = '', under = ''
  for (let k = 0; k < COLUMNS; k++) {
    let lo = 0, hi = 0
    for (let i = Math.floor((k * n) / COLUMNS); i < ((k + 1) * n) / COLUMNS; i++) { lo = Math.min(lo, shape[i * 2]); hi = Math.max(hi, shape[i * 2 + 1]) }
    // Never thinner than a line, so that a quiet place still reads as sound going on.
    top += `L${k} ${(-Math.max(3, hi)).toFixed(0)}L${k + 1} ${(-Math.max(3, hi)).toFixed(0)}`
    under = `L${k + 1} ${Math.max(3, -lo).toFixed(0)}L${k} ${Math.max(3, -lo).toFixed(0)}${under}`
  }
  return <svg className="wave-pic" viewBox={`0 -134 ${COLUMNS} 268`} preserveAspectRatio="none" aria-hidden="true"><path d={`M0 0${top}${under}Z`} /></svg>
})
