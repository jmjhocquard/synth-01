/** Why a file cannot be read or written. `browser`: the file is sound, but this browser has no decoder for it. */
export type Why = 'empty' | 'unknown' | 'damaged' | 'browser' | 'silent' | 'large' | 'late' | 'refused'
export class FileProblem extends Error {
  readonly why: Why
  constructor(why: Why, message: string) {
    super(message)
    this.why = why
  }
}
