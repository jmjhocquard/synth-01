import type * as React from 'react'

/** A line of a scale: where it stands from 0 to 100, what is printed at it, and where the print stands if not at the line. */
export type Mark = [at: number, print?: string, where?: number]
/** What is drawn, with its print: the name of what is shown, its range, and lines at round values of the scale it really has. What has no room for the print keeps the lines. */
export function Ruled({ name, range, x = [], y = [], zero, flow, point, children }: { name: string; range?: string; x?: Mark[]; /** Down the picture, 0 to 40. */ y?: Mark[]; /** The line of rest. */ zero?: number; flow?: React.ReactNode; point?: React.ReactNode; children: React.ReactNode }) {
  const across = x.map(([v]) => `M${v} 0V40`).join(''), down = y.filter(([v]) => v !== zero).map(([v]) => `M0 ${v}H100`).join('')
  return <div className="g-in">
    <p className="g-head" aria-hidden="true"><b>{name}</b>{range && <span>{range}</span>}</p>
    {y.some((m) => m[1]) && <p className="g-y" aria-hidden="true">{y.map(([v, t]) => t && <i key={v} style={{ top: `${v * 2.5}%` }}>{t}</i>)}</p>}
    <div className="plot"><svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">{across + down && <path className="g-grid" d={across + down} />}{zero !== undefined && <path className="g-zero" d={`M0 ${zero}H100`} />}{children}</svg>{point}</div>
    {x.some((m) => m[1]) && <p className="g-x" aria-hidden="true">{x.map(([v, t, w]) => t && <i key={v} className={w !== undefined || (v > 4 && v < 96) ? 'mid' : undefined} style={{ left: `${w ?? v}%` }}>{t}</i>)}</p>}
    {flow}
  </div>
}
