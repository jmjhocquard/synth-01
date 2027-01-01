import { describe, expect, it } from 'vitest'
import { BAR, DEFAULTS, type Layout, PANELS, PANEL_IDS, type PanelId, type Side, VERSION, VIEW_IDS, beside, close, dock, float, fold, isOpen, isShown, land, latch, maximise, mend, nudge, panelsOf, pull, readKept, readLayout, show, solve } from '../../src/workspace/layout.ts'

const sum = (all: { size: number }[]) => all.reduce((s, x) => s + x.size, 0)
/** What must hold whatever was done. */
function sound(l: Layout) {
  const all = panelsOf(l)
  expect(new Set(all).size, 'no panel twice').toBe(all.length)
  expect(all.length).toBeGreaterThan(0)
  if (l.columns.length) expect(sum(l.columns)).toBeCloseTo(1); else expect(l.floats.length).toBeGreaterThan(0)
  for (const c of l.columns) { expect(sum(c.cells)).toBeCloseTo(1); expect(c.cells.some((x) => !x.folded)).toBe(true); for (const x of c.cells) expect(x.tabs[x.at]).toBeTruthy() }
  if (l.max) expect(all).toContain(l.max)
}
/** Everything inside the page, nothing over anything else, and every panel at least as large as it needs. */
function fits(l: Layout, W: number, H: number) {
  const { cells, floats, layout } = solve(l, W, H)
  expect(panelsOf(layout).sort()).toEqual(panelsOf(l).sort())
  for (const { rect: r } of [...cells, ...floats]) { expect(r.x).toBeGreaterThanOrEqual(-0.01); expect(r.y).toBeGreaterThanOrEqual(-0.01); expect(r.x + r.w).toBeLessThanOrEqual(W + 0.01); expect(r.y + r.h).toBeLessThanOrEqual(H + 0.01) }
  for (const [i, a] of cells.entries()) for (const b of cells.slice(i + 1)) expect(a.rect.x + a.rect.w <= b.rect.x + 0.01 || b.rect.x + b.rect.w <= a.rect.x + 0.01 || a.rect.y + a.rect.h <= b.rect.y + 0.01 || b.rect.y + b.rect.h <= a.rect.y + 0.01).toBe(true)
  for (const { cell, rect } of cells) if (!cell.folded && W >= 640 && H >= 320) for (const t of cell.tabs) { expect(rect.w, t).toBeGreaterThanOrEqual(PANELS[t].w - 0.01); expect(rect.h, t).toBeGreaterThanOrEqual(PANELS[t].h + BAR - 0.01) }
}

describe('a layout of panels', () => {
  it.each(VIEW_IDS)('%s: the default is in order, and fits every window', (v) => {
    sound(DEFAULTS[v])
    expect(mend(DEFAULTS[v])).toEqual(DEFAULTS[v])
    for (const [w, h] of [[901, 500], [1024, 560], [1180, 620], [1440, 640], [1920, 820], [2560, 1200]]) fits(DEFAULTS[v], w, h)
  })
  it('stays in order and on the page through a thousand moves at random', () => {
    let seed = 7
    const any = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n }, one = () => PANEL_IDS[any(PANEL_IDS.length)]
    let l: Layout = DEFAULTS.studio
    for (let i = 0; i < 1000; i++) {
      const p = one(), q = one()
      l = [() => close(l, p), () => dock(l, p, q, (['left', 'right', 'above', 'below', 'tab'] as Side[])[any(5)]), () => show(l, p), () => nudge(l, p, (['left', 'right', 'up', 'down'] as const)[any(4)]), () => float(l, p, { x: any(20) / 10, y: any(9) / 10 }), () => land(l, p), () => fold(l, p, any(2) === 0), () => maximise(l, any(2) ? p : null), () => pull(l, solve(l, 1000, 600), { c: any(3), ...(any(2) ? { r: any(3) } : {}) }, any(900) - 450)][any(9)]()
      sound(l)
      if (i % 25 === 0) { fits(l, 1440, 700); expect(readLayout(JSON.parse(JSON.stringify(l)))).toEqual(mend(l)) }
    }
  })
  it('a closed panel can always be opened again, in front', () => {
    for (const v of VIEW_IDS) for (const p of PANEL_IDS) { const l = show(close(DEFAULTS[v], p), p); expect(isOpen(l, p)).toBe(true); expect(isShown(l, p), `${p} in ${v}`).toBe(true) }
  })
  it('a key adds a panel to every view at the place of its kind, and takes it away again', () => {
    for (const v of VIEW_IDS) for (const p of ['sounds', 'roll', 'mixer'] as const) {
      const first = DEFAULTS[v], on = latch(isShown(first, p) ? close(first, p) : first, p, first)
      sound(on)
      fits(on, 1344, 780)
      expect(isShown(on, p), `${p} in ${v}`).toBe(true)
      const c = on.columns.findIndex((x) => x.cells.some((y) => y.tabs.includes(p)))
      if (p === 'sounds') expect(c, v).toBe(on.columns.length - 1); else expect(on.columns[c].cells.at(-1)!.tabs, v).toContain(p)
      const off = latch(on, p, first)
      sound(off)
      expect(isShown(off, p), `${p} away from ${v}`).toBe(false)
    }
    // Notes and mixer share one place, and what the view began with is only put behind its neighbour.
    const both = beside(beside(DEFAULTS.shape, 'roll'), 'mixer')
    expect(both.columns[0].cells[1].tabs).toEqual(['roll', 'mixer'])
    expect(isOpen(latch(DEFAULTS.sequence, 'roll', DEFAULTS.sequence), 'roll')).toBe(true)
  })
  it('the last panel cannot be closed', () => {
    let l = DEFAULTS.studio
    for (const p of PANEL_IDS) l = close(l, p)
    expect(panelsOf(l)).toHaveLength(1)
  })
  it('moves without dragging, and stops at the edges', () => {
    const at = (l: Layout, p: PanelId) => l.columns.map((c) => c.cells.map((x) => x.tabs)).findIndex((c) => c.some((x) => x.includes(p)))
    let l = nudge(DEFAULTS.perform, 'sounds', 'left')
    expect(at(l, 'sounds')).toBe(0)
    l = nudge(l, 'sounds', 'left')
    expect(l.columns[0].cells[0].tabs).toEqual(['sounds'])
    expect(nudge(l, 'sounds', 'left')).toBe(l)
    l = nudge(DEFAULTS.perform, 'screen', 'up')
    expect(l.columns[0].cells.map((x) => x.tabs[0])).toEqual(['screen', 'stage'])
  })
  const wide = (l: Layout, W = 1440, H = 700) => solve(l, W, H).cells.filter((x) => x.r === 0).map((x) => Math.round(x.rect.w))
  it('a line moves by what the hand moved, stops at the least size of a panel, and turns back at once', () => {
    const l = DEFAULTS.perform, was = wide(l), go = (x: Layout, by: number, W = 1440) => pull(x, solve(x, W, 700), { c: 0 }, by)
    expect(wide(go(l, -120))).toEqual([was[0] - 120, was[1] + 120])
    const end = go(go(l, 900), 900)
    expect(wide(end)[1]).toBe(PANELS.sounds.w)
    expect(wide(go(end, -30))[1]).toBe(PANELS.sounds.w + 30)
    expect(pull(l, solve(l, 1440, 700), { c: 7 }, 10)).toBe(l)
  })
  it('a line beside a folded panel moves by what the hand moved', () => {
    const l = fold(dock(dock(DEFAULTS.sequence, 'mixer', 'roll', 'below'), 'song', 'mixer', 'below'), 'song', true), tall = (x: Layout) => solve(x, 1440, 1700).cells.map((k) => Math.round(k.rect.h)), was = tall(l), now = tall(pull(l, solve(l, 1440, 1700), { c: 0, r: 0 }, 40))
    expect(now[0]).toBe(was[0] + 40)
    expect(now[1]).toBe(was[1] - 40)
    expect(now.slice(2)).toEqual(was.slice(2))
  })
  it('in a small window each place shows what was asked for last there', () => {
    const { cells } = solve(DEFAULTS.studio, 1100, 420, ['steps', 'cables'])
    expect(cells.map((x) => x.cell.tabs[x.cell.at])).toEqual(expect.arrayContaining(['steps']))
    expect(cells.length).toBeLessThan(3)
  })
  it('panels that all float, and as many columns as there are panels, are kept', () => {
    const all = float(float(DEFAULTS.patch, 'diagram'), 'cables')
    expect(readLayout(JSON.parse(JSON.stringify(all)))).toEqual(all)
    fits(all, 1440, 700)
    let l = DEFAULTS.shape
    for (const p of PANEL_IDS) if (p !== 'shape') l = dock(l, p, 'shape', 'right')
    expect(l.columns).toHaveLength(PANEL_IDS.length)
    expect(readLayout(JSON.parse(JSON.stringify(l)))).toEqual(l)
    fits(l, 1440, 700)
  })
  it('a small window hides nothing for good: what has no room waits behind a tab, and comes back', () => {
    const small = solve(DEFAULTS.studio, 700, 420), wide = solve(DEFAULTS.studio, 1600, 900)
    expect(small.cells.length).toBeLessThan(wide.cells.length)
    expect(wide.layout).toEqual(DEFAULTS.studio)
  })
})
describe('a kept layout', () => {
  it('that is broken, unknown or from another version gives way to the default', () => {
    for (const bad of [null, 3, 'x', {}, { columns: [] }, { columns: [{ size: 1, cells: [] }], floats: [], max: null }, { columns: [{ size: 1, cells: [{ tabs: ['gone'], at: 0, size: 1 }] }], floats: [], max: null }, { columns: [{ size: Number.NaN, cells: [{ tabs: ['roll'], at: 0, size: 1 }] }], floats: [], max: null }]) expect(readLayout(bad)).toBeNull()
    expect(readKept({ version: VERSION + 1, views: { perform: DEFAULTS.perform } }).views).toEqual({})
    const k = readKept({ version: VERSION, views: { perform: DEFAULTS.studio, shape: 5 }, own: [{ name: 'Mine', view: 'studio', layout: DEFAULTS.patch }, { name: 4 }, null] })
    expect(k.views).toEqual({ perform: DEFAULTS.studio })
    expect(k.own).toHaveLength(1)
  })
  it('with a panel twice or a tab that is not there is mended', () => {
    const l = readLayout({ columns: [{ size: 1, cells: [{ tabs: ['roll', 'roll'], at: 5, size: 1 }] }], floats: [{ panel: 'roll', x: 1, y: 1, w: 1, h: 1 }, { panel: 'mixer', x: 1, y: 1, w: 0.5, h: 0.5 }], max: 'song' })!
    sound(l)
    expect(panelsOf(l)).toEqual(['roll', 'mixer'])
    expect(l.floats[0]).toMatchObject({ x: 0.5, y: 0.5 })
    expect(l.max).toBeNull()
  })
})
