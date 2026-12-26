import type { Plan } from '../content/movements.ts'
import type { Pattern } from '../dsp/score.ts'
import type { Project, ProjectPart } from '../project/schema.ts'

/** Pictures made from the real thing: the notes of a pattern, the course of a movement, the plan of a song. What they show is also said in words beside them. */
export function NotePicture({ pattern, drums }: { pattern: Pattern; drums?: boolean }) {
  const { notes, length } = pattern, pitches = [...new Set(notes.map((n) => n.pitch))].sort((a, b) => a - b), lo = pitches[0] ?? 60, hi = pitches.at(-1) ?? 60
  // Drums stand in rows of their own; notes on a scale of at least one octave, so that a narrow tune does not look like a wide one.
  const rows = drums ? Math.max(4, pitches.length) : Math.max(12, hi - lo + 1), pad = drums ? (rows - pitches.length) / 2 : (rows - (hi - lo + 1)) / 2
  const y = (pitch: number) => rows - 1 - pad - (drums ? pitches.indexOf(pitch) : pitch - lo)
  return <svg className="note-pic" viewBox={`0 0 ${length} ${rows}`} preserveAspectRatio="none" aria-hidden="true">
    {Array.from({ length: Math.ceil(length / 4) - 1 }, (_, i) => <line key={i} className={(i + 1) % 4 ? 'beat' : 'bar-line'} x1={(i + 1) * 4} x2={(i + 1) * 4} y1={0} y2={rows} />)}
    {notes.flatMap((n) => { const hits = n.repeat ?? 1, long = Math.min(n.length, length - n.start), each = long / hits; return Array.from({ length: hits }, (_, k) => <rect key={`${n.id}.${k}`} className={n.accent ? 'loud' : undefined} x={n.start + k * each} y={y(n.pitch) + 0.08} width={Math.max(0.2, (drums ? Math.min(each, 0.8) : each) - (hits > 1 ? 0.06 : 0.12))} height={0.84} opacity={(0.4 + 0.6 * n.velocity) * (n.probability < 1 ? 0.6 : 1)} />) })}
  </svg>
}
/** The course of a movement over one turn. The second line, if there is one, is the other side. */
export function CurvePicture({ plan }: { plan: Pick<Plan, 'curve' | 'steps'> }) {
  const path = (c: readonly number[]) => c.map((v, i) => { const x = plan.steps ? (i / c.length) * 100 : (i / Math.max(1, c.length - 1)) * 100, y = 37 - v * 34; return plan.steps ? `${i ? `V${y}` : `M0 ${y}`}H${((i + 1) / c.length) * 100}` : `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}` }).join('')
  return <svg className="curve-pic" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
    {[25, 50, 75].map((x) => <line key={x} className="beat" x1={x} x2={x} y1={0} y2={40} />)}
    {plan.curve.map((c, i) => <path key={i} className={i ? 'second' : undefined} d={path(c)} />)}
  </svg>
}
/** Which instrument plays when: one row for each, one column for each section, a shade for each pattern. */
export function SongPicture({ project }: { project: Pick<Project, 'scenes' | 'parts'> }) {
  const total = project.scenes.reduce((n, s) => n + s.steps, 0), rows = project.parts.length
  let from = 0
  return <svg className="song-pic" viewBox={`0 0 ${Math.max(1, total)} ${rows}`} preserveAspectRatio="none" aria-hidden="true">
    {project.scenes.flatMap((s, k) => { const x = from; from += s.steps; return s.patterns.map((n, i) => (n >= 0 && project.parts[i]?.patterns[n]?.notes.length ? <rect key={`${k}.${i}`} x={x + total * 0.002} y={i + 0.12} width={s.steps - total * 0.004} height={0.76} opacity={1 - (n % 4) * 0.2} /> : null)) })}
  </svg>
}
/** A project at a glance: its song if it has one, otherwise the first pattern somebody wrote. */
export function ProjectPicture({ project }: { project: Project }) {
  const first = project.parts?.flatMap((p: ProjectPart) => p.patterns).find((q) => q.notes.length)
  return project.scenes?.length ? <SongPicture project={project} /> : first ? <NotePicture pattern={first} /> : <span className="no-pic">Empty</span>
}
