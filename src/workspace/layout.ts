/**
 * How the panels share a wide screen: columns side by side, cells one under the other in each, and one or more panels in a cell as tabs. Panels
 * can also float inside the page, and one can fill it for a while. Nothing here knows about React, the project or the sound: a layout says
 * where things are shown, and changing it never touches what they show.
 */
import * as z from 'zod/mini'

export const PANELS = {
  stage: { name: 'Instrument', w: 420, h: 110 },
  screen: { name: 'Display and controls', w: 560, h: 178 },
  sounds: { name: 'Sounds', w: 300, h: 300 },
  shape: { name: 'Modules', w: 600, h: 240 },
  diagram: { name: 'Diagram', w: 560, h: 260 },
  cables: { name: 'Cables', w: 300, h: 200 },
  steps: { name: 'Rows', w: 600, h: 240 },
  roll: { name: 'Roll', w: 520, h: 260 },
  mixer: { name: 'Mixer', w: 520, h: 200 },
  lanes: { name: 'Automation', w: 520, h: 220 },
  song: { name: 'Song', w: 520, h: 200 },
} as const satisfies Record<string, { name: string; w: number; h: number }>
export type PanelId = keyof typeof PANELS
export const PANEL_IDS = Object.keys(PANELS) as PanelId[]

/** Sizes are shares of what there is, so a layout fits any window. */
export interface Cell { tabs: PanelId[]; at: number; size: number; folded?: boolean }
export interface Column { size: number; cells: Cell[] }
/** Place and size in shares of the page. */
export interface Float { panel: PanelId; x: number; y: number; w: number; h: number }
export interface Layout { columns: Column[]; floats: Float[]; max: PanelId | null }

export type ViewId = 'perform' | 'shape' | 'patch' | 'sequence' | 'studio'
const cell = (size: number, ...tabs: PanelId[]): Cell => ({ tabs, at: 0, size })
const col = (size: number, ...cells: Cell[]): Column => ({ size, cells })
export const DEFAULTS: Record<ViewId, Layout> = {
  perform: { columns: [col(0.76, cell(0.72, 'stage'), cell(0.28, 'screen')), col(0.24, cell(1, 'sounds'))], floats: [], max: null },
  shape: { columns: [col(1, cell(1, 'shape'))], floats: [], max: null },
  patch: { columns: [col(0.76, cell(1, 'diagram')), col(0.24, cell(1, 'cables'))], floats: [], max: null },
  sequence: { columns: [col(1, cell(0.52, 'steps'), cell(0.48, 'roll', 'mixer', 'lanes', 'song'))], floats: [], max: null },
  studio: { columns: [col(0.76, cell(0.5, 'shape', 'stage', 'diagram'), cell(0.5, 'roll', 'steps', 'mixer', 'lanes', 'song')), col(0.24, cell(1, 'sounds', 'cables'))], floats: [], max: null },
}
export const VIEW_IDS = Object.keys(DEFAULTS) as ViewId[]

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))
/** Only so that nothing is without a size. How small a panel may really be is settled in pixels. */
const LEAST = 1e-4
/** Gaps between panels, and the height of the bar that names a panel or its tabs. */
export const GAP = 6, BAR = 34

export const panelsOf = (l: Layout): PanelId[] => [...l.columns.flatMap((c) => c.cells.flatMap((x) => x.tabs)), ...l.floats.map((f) => f.panel)]
export const isOpen = (l: Layout, p: PanelId) => panelsOf(l).includes(p)
/** Whether the panel is in front, not behind another tab, folded away or under the panel that fills the page. */
export function isShown(l: Layout, p: PanelId) {
  if (l.max) return l.max === p
  return l.floats.some((f) => f.panel === p) || l.columns.some((c) => c.cells.some((x) => !x.folded && x.tabs[x.at] === p))
}
const place = (l: Layout, p: PanelId) => {
  for (const [c, column] of l.columns.entries()) for (const [r, x] of column.cells.entries()) if (x.tabs.includes(p)) return { c, r }
  return null
}

/** Puts in order whatever a file, an older version or an operation left: no panel twice, no empty cell, sizes that add up. */
export function mend(l: Layout): Layout {
  const seen = new Set<PanelId>(), once = (p: PanelId) => p in PANELS && !seen.has(p) && !!seen.add(p)
  const share = <T extends { size: number }>(all: T[]): T[] => {
    const sizes = all.map((x) => (Number.isFinite(x.size) ? Math.max(LEAST, x.size) : LEAST)), total = sizes.reduce((a, b) => a + b, 0), sum = Math.abs(total - 1) < 1e-6 ? 1 : total
    return all.map((x, i) => ({ ...x, size: sizes[i] / sum }))
  }
  const columns = l.columns.map((c) => ({
    ...c, cells: share(c.cells.map((x) => {
      const front = x.tabs[x.at], tabs = x.tabs.filter(once)
      return { tabs, at: Math.max(0, tabs.indexOf(front)), size: x.size, ...(x.folded ? { folded: true } : {}) }
    }).filter((x) => x.tabs.length)),
  })).filter((c) => c.cells.length)
  // A column whose cells are all folded would be an empty wall.
  for (const c of columns) if (c.cells.every((x) => x.folded)) delete c.cells[0].folded
  const floats = l.floats.filter((f) => once(f.panel)).map((f) => {
    const w = clamp(f.w, 0.15, 1), h = clamp(f.h, 0.15, 1)
    return { panel: f.panel, w, h, x: clamp(f.x, 0, 1 - w), y: clamp(f.y, 0, 1 - h) }
  })
  return { columns: share(columns), floats, max: l.max && seen.has(l.max) ? l.max : null }
}
const without = (l: Layout, p: PanelId): Layout => ({
  columns: l.columns.map((c) => ({ ...c, cells: c.cells.map((x) => (x.tabs.includes(p) ? { ...x, tabs: x.tabs.filter((t) => t !== p), at: Math.min(x.at, Math.max(0, x.tabs.length - 2)) } : x)) })),
  floats: l.floats.filter((f) => f.panel !== p), max: l.max === p ? null : l.max,
})
/** The last panel stays: an empty page would leave nobody a way to go on. */
export const close = (l: Layout, p: PanelId) => (panelsOf(l).length < 2 ? l : mend(without(l, p)))

/** Beside, over or under a panel, or as a tab with it. */
export type Side = 'left' | 'right' | 'above' | 'below' | 'tab'
export function dock(l: Layout, p: PanelId, by: PanelId, side: Side): Layout {
  if (p === by) return l
  const rest = without(l, p), at = place(rest, by)
  if (!at) return l
  const columns = rest.columns.map((c) => ({ ...c, cells: [...c.cells] })), here = columns[at.c], old = here.cells[at.r]
  if (side === 'tab') here.cells[at.r] = { tabs: [...old.tabs, p], at: old.tabs.length, size: old.size }
  else if (side === 'above' || side === 'below') here.cells.splice(at.r, 1, ...(side === 'above' ? [cell(old.size / 2, p), { ...old, size: old.size / 2 }] : [{ ...old, size: old.size / 2 }, cell(old.size / 2, p)]))
  else { const half = here.size / 2; here.size = half; columns.splice(at.c + (side === 'right' ? 1 : 0), 0, col(half, cell(1, p))) }
  return mend({ ...rest, columns, max: null })
}
/** Brings a panel to the front, and opens it if it is not there: as a tab of the largest cell, where it can always be found. */
export function show(l: Layout, p: PanelId): Layout {
  const at = place(l, p)
  if (at) return { ...l, max: l.max && l.max !== p ? null : l.max, columns: l.columns.map((c, i) => (i !== at.c ? c : { ...c, cells: c.cells.map((x, k) => (k !== at.r ? x : { tabs: x.tabs, size: x.size, at: x.tabs.indexOf(p) })) })) }
  if (isOpen(l, p)) return { ...l, max: l.max && l.max !== p ? null : l.max, floats: [...l.floats.filter((f) => f.panel !== p), l.floats.find((f) => f.panel === p)!] }
  let best: Cell | null = null, most = 0
  for (const c of l.columns) for (const x of c.cells) if (!x.folded && c.size * x.size > most) { most = c.size * x.size; best = x }
  return best ? dock(l, p, best.tabs[0], 'tab') : mend({ ...l, columns: [col(1, cell(1, p))] })
}
/** What one chooses from stands at the right in every view, what is written in time along the foot. */
const RIGHT: PanelId[] = ['sounds', 'cables'], FOOT: PanelId[] = ['roll', 'steps', 'mixer', 'lanes', 'song']
/** Adds a panel to a view, where its kind has its place, or brings it to the front there. */
export function beside(l: Layout, p: PanelId): Layout {
  if (isOpen(l, p)) return show(l, p)
  const right = RIGHT.includes(p), like = l.columns.flatMap((c) => c.cells).findLast((x) => x.tabs.some((t) => (right ? RIGHT : FOOT).includes(t)))?.tabs[0]
  if (like) return dock(l, p, like, 'tab')
  const less = <T extends { size: number }>(all: T[], by: number) => all.map((x) => ({ ...x, size: x.size * by }))
  if (right) return mend({ ...l, columns: [...less(l.columns, 0.76), col(0.24, cell(1, p))], max: null })
  const most = l.columns.reduce((a, c, i) => (c.size > l.columns[a].size ? i : a), 0)
  return mend({ ...l, columns: l.columns.map((c, i) => (i === most ? { ...c, cells: [...less(c.cells, 0.54), cell(0.46, p)] } : c)), max: null })
}
/** A key that adds a panel to a view and takes it away again. What belongs to the view from the start goes behind its neighbour, if it has one. */
export function latch(l: Layout, p: PanelId, first: Layout): Layout {
  if (!isShown(l, p)) return beside(l, p)
  const next = isOpen(first, p) && l.columns.flatMap((c) => c.cells).find((x) => x.tabs.includes(p))?.tabs.find((x) => x !== p)
  return next ? show(l, next) : close(l, p)
}
/** One place over, for hands on a keyboard or a finger on a menu. Sideways, a panel first gets a column of its own, then joins the next one, so every place can be reached. */
export function nudge(l: Layout, p: PanelId, way: 'left' | 'right' | 'up' | 'down'): Layout {
  const at = place(l, p)
  if (!at) return l
  const { c, r } = at, own = l.columns[c].cells[r].tabs.length === 1
  if (way === 'up' || way === 'down') {
    const to = r + (way === 'up' ? -1 : 1), cells = l.columns[c].cells
    if (!own) return dock(l, p, cells[r].tabs.find((t) => t !== p)!, way === 'up' ? 'above' : 'below')
    if (to < 0 || to >= cells.length) return l
    return dock(l, p, cells[to].tabs[0], way === 'up' ? 'above' : 'below')
  }
  const beside = l.columns[c].cells.flatMap((x) => x.tabs).find((t) => t !== p), next = l.columns[c + (way === 'left' ? -1 : 1)]
  if (beside) return dock(l, p, beside, way)
  return next ? dock(l, p, next.cells[Math.min(r, next.cells.length - 1)].tabs[0], 'below') : l
}
export const float = (l: Layout, p: PanelId, at: Partial<Float> = {}): Layout => (panelsOf(l).length < 2 ? l
  : mend({ ...without(l, p), max: null, floats: l.floats.some((f) => f.panel === p) ? l.floats.map((f) => (f.panel === p ? { ...f, ...at, panel: p } : f)) : [...l.floats, { x: 0.2, y: 0.12, w: 0.5, h: 0.6, ...at, panel: p }] }))
/** Back from floating: a tab of the largest cell. */
export const land = (l: Layout, p: PanelId): Layout => (l.floats.some((f) => f.panel === p) ? show(mend(without(l, p)), p) : l)
export const fold = (l: Layout, p: PanelId, on: boolean): Layout => {
  const at = place(l, p)
  return at ? mend({ ...l, columns: l.columns.map((c, i) => (i !== at.c ? c : { ...c, cells: c.cells.map((x, k) => (k !== at.r ? x : { tabs: x.tabs, at: x.at, size: x.size, ...(on ? { folded: true } : {}) })) })) }) : l
}
export const maximise = (l: Layout, p: PanelId | null): Layout => (p && !isOpen(l, p) ? l : { ...(p ? show(l, p) : l), max: p })

/** How high a bar is, and whether every panel has one or only those that share a place. */
export const BARS = { bar: BAR, all: true }
const least = (x: Cell, { bar, all }: typeof BARS) => (x.folded ? bar : (all || x.tabs.length > 1 ? bar : 0) + Math.max(...x.tabs.map((t) => PANELS[t].h)))
/** What there is no room for goes behind as a tab, only for as long as the window is that small. */
export function squeeze(l: Layout, W: number, H: number, recent: PanelId[] = [], bars = BARS): Layout {
  const wide = (c: Column) => Math.max(...c.cells.flatMap((x) => x.tabs.map((t) => PANELS[t].w)))
  let columns = l.columns
  while (columns.length > 1 && columns.reduce((s, c) => s + wide(c), GAP * (columns.length - 1)) > W) {
    const last = columns[columns.length - 1], before = columns[columns.length - 2], big = before.cells.reduce((m, x, i) => (x.size > before.cells[m].size ? i : m), 0)
    const cells = before.cells.map((x, i) => (i === big ? { ...x, folded: false, tabs: [...x.tabs, ...last.cells.flatMap((y) => y.tabs)] } : x))
    columns = [...columns.slice(0, -2), { size: before.size + last.size, cells }]
  }
  const tall = (x: Cell) => least(x, bars)
  columns = columns.map((c) => {
    let cells = c.cells
    while (cells.length > 1 && cells.reduce((s, x) => s + tall(x), GAP * (cells.length - 1)) > H) {
      const last = cells[cells.length - 1], before = cells[cells.length - 2]
      cells = [...cells.slice(0, -2), { tabs: [...before.tabs, ...last.tabs], at: before.at, size: before.size + last.size }]
    }
    return { ...c, cells }
  })
  // Where several places became one, the panel of them that was asked for last is in front.
  const were = new Set(l.columns.flatMap((c) => c.cells.map((x) => x.tabs.join())))
  columns = columns.map((c) => ({ ...c, cells: c.cells.map((x) => { const last = were.has(x.tabs.join()) ? undefined : recent.find((p) => x.tabs.includes(p)); return last ? { ...x, at: x.tabs.indexOf(last) } : x }) }))
  return { ...l, columns }
}

export interface Rect { x: number; y: number; w: number; h: number }
export interface Line extends Rect { c: number; r?: number; at: number; lo: number; hi: number }
/** Shares `room` out by size, but nothing gets less than it needs. */
function shares(sizes: number[], least: number[], room: number): number[] {
  const fixed = new Set<number>()
  for (;;) {
    const left = room - [...fixed].reduce((s, i) => s + least[i], 0), sum = sizes.reduce((s, x, i) => (fixed.has(i) ? s : s + x), 0)
    const tight = sizes.findIndex((x, i) => !fixed.has(i) && (x / sum) * left < least[i])
    if (tight < 0 || fixed.size === sizes.length - 1) return sizes.map((x, i) => (fixed.has(i) ? least[i] : Math.max(0, (x / sum) * left)))
    fixed.add(tight)
  }
}
/** Where everything goes, in pixels: the cells with their panels, the floating panels, and the lines that can be dragged. */
export function solve(layout: Layout, W: number, H: number, recent: PanelId[] = [], bars = BARS) {
  const { bar } = bars
  const l = squeeze(layout, W, H, recent, bars), cells: { c: number; r: number; cell: Cell; rect: Rect }[] = [], lines: Line[] = []
  const widths = shares(l.columns.map((c) => c.size), l.columns.map((c) => Math.max(...c.cells.flatMap((x) => x.tabs.map((t) => PANELS[t].w)))), W - GAP * (l.columns.length - 1))
  let x = 0
  for (const [c, column] of l.columns.entries()) {
    const w = widths[c], open = column.cells.filter((k) => !k.folded), room = H - GAP * (column.cells.length - 1) - bar * (column.cells.length - open.length)
    const heights = shares(open.map((k) => k.size), open.map((k) => least(k, bars)), room)
    let y = 0, n = 0
    for (const [r, k] of column.cells.entries()) {
      const h = k.folded ? bar : heights[n++]
      cells.push({ c, r, cell: k, rect: { x, y, w, h } })
      const under = column.cells[r + 1]
      if (under && !k.folded && !under.folded) lines.push({ c, r, x, y: y + h, w, h: GAP, at: y + h, lo: y, hi: y + h + GAP + heights[n] })
      y += h + GAP
    }
    if (c + 1 < l.columns.length) lines.push({ c, x: x + w, y: 0, w: GAP, h: H, at: x + w, lo: x, hi: x + w + GAP + widths[c + 1] })
    x += w + GAP
  }
  const floats = l.floats.map((f) => {
    const w = Math.min(W, Math.max(Math.min(PANELS[f.panel].w, W), f.w * W)), h = Math.min(H, Math.max(Math.min(PANELS[f.panel].h + bar, H), f.h * H))
    return { panel: f.panel, rect: { x: clamp(f.x * W, 0, W - w), y: clamp(f.y * H, 0, H - h), w, h } }
  })
  return { layout: l, cells, lines, floats }
}

/**
 * The layout after a line was moved by some pixels. What is on the screen counts, not the shares that were kept: a panel at its least size stays there, and
 * the line answers at once when the hand turns back. Places that a small window has put together share what they get as they did before.
 */
export function pull(l: Layout, s: ReturnType<typeof solve>, line: { c: number; r?: number }, by: number, bars = BARS): Layout {
  const across = line.r === undefined, col = s.cells.filter((x) => x.c === line.c), seen = across ? s.layout.columns.map((_, c) => s.cells.find((x) => x.c === c)!.rect.w) : col.map((x) => x.rect.h), i = line.r ?? line.c
  if (seen[i + 1] === undefined || (!across && (col[i].cell.folded || col[i + 1].cell.folded))) return l
  const need = (k: number) => (across ? Math.max(...s.layout.columns[k].cells.flatMap((x) => x.tabs.map((t) => PANELS[t].w))) : least(col[k].cell, bars))
  const both = seen[i] + seen[i + 1], a = clamp(seen[i] + by, Math.min(need(i), both / 2), Math.max(both - need(i + 1), both / 2))
  const sizes = seen.map((x, k) => (k === i ? a : k === i + 1 ? both - a : x)), last = seen.length - 1
  const put = <T extends { size: number }>(all: T[], fixed: (x: T) => boolean) => {
    const rest = all.slice(last).reduce((t, x) => t + x.size, 0), open = all.reduce((t, x, k) => t + (fixed(x) ? 0 : k < last ? sizes[k] : (sizes[last] * x.size) / rest), 0), was = all.reduce((t, x) => t + (fixed(x) ? 0 : x.size), 0)
    return all.map((x, k) => ({ ...x, size: fixed(x) ? (x.size * open) / was : k < last ? sizes[k] : (sizes[last] * x.size) / rest }))
  }
  return mend(across ? { ...l, columns: put(l.columns, () => false) } : { ...l, columns: l.columns.map((c, k) => (k === line.c ? { ...c, cells: put(c.cells, (x) => !!x.folded) } : c)) })
}

// ---- keeping --------------------------------------------------------------------------------

const id = z.enum(PANEL_IDS as [PanelId, ...PanelId[]]), size = z.number().check(z.gte(0), z.lte(1))
const shape = z.object({
  columns: z.array(z.object({ size, cells: z.array(z.object({ tabs: z.array(id).check(z.minLength(1)), at: z.int().check(z.gte(0)), size, folded: z.optional(z.boolean()) })).check(z.minLength(1), z.maxLength(PANEL_IDS.length)) })).check(z.maxLength(PANEL_IDS.length)),
  floats: z.array(z.object({ panel: id, x: size, y: size, w: size, h: size })).check(z.maxLength(PANEL_IDS.length)), max: z.nullable(id),
})
export const VERSION = 1
/** A kept layout, or null when it cannot be used: the default then takes its place. */
export function readLayout(raw: unknown): Layout | null {
  const r = shape.safeParse(raw)
  if (!r.success) return null
  const l = mend(r.data as Layout)
  return panelsOf(l).length ? l : null
}
export interface Kept { version: number; views: Partial<Record<ViewId, Layout>>; own: { name: string; view: ViewId; layout: Layout }[] }
export function readKept(raw: unknown): Kept {
  const empty: Kept = { version: VERSION, views: {}, own: [] }, o = raw as Partial<Kept> | null
  if (!o || typeof o !== 'object' || o.version !== VERSION) return empty
  for (const v of VIEW_IDS) { const l = readLayout((o.views as Record<string, unknown> | undefined)?.[v]); if (l) empty.views[v] = l }
  if (Array.isArray(o.own)) for (const x of o.own.slice(0, 24)) { const l = readLayout(x?.layout); if (l && typeof x.name === 'string' && VIEW_IDS.includes(x.view)) empty.own.push({ name: x.name.slice(0, 40), view: x.view, layout: l }) }
  return empty
}
