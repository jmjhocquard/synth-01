import { type Project, newPart, newProject } from '../src/project/schema.ts'

/** A project as every version before 2.3 made them: four parts, A to D. */
export const four = (name?: string): Project => ({ ...newProject(name), parts: [0, 1, 2, 3].map((i) => newPart(i, `Part ${'ABCD'[i]}`)) })
