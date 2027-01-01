import type { ReactNode } from 'react'

/** One part of a window: its name printed at the left like the lettering beside a group of sockets, and what belongs to it at the right. `note` stands under the name. */
export function Part({ name, note, children }: { name: string; note?: ReactNode; children: ReactNode }) {
  return <section className="win-part"><header><h3>{name}</h3>{note}</header><div className="win-body">{children}</div></section>
}
