import { Component, type ReactNode } from 'react'
import { newProject, written } from '../project/schema.ts'
import { host } from '../audio/host.ts'
import { download, fileName, panic } from '../state/engine.ts'
import { openProject, state } from '../state/store.ts'
import { Act } from './parts.tsx'
import { FloppyDisk } from './signs.tsx'

/** Takes the page's place if drawing it fails, so that a project that cannot be shown does not lock its owner out. */
export class Rescue extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  override componentDidCatch(e: Error) {
    host.life.note(`error: ${e.message}`)
    panic()
  }
  override render() {
    if (!this.state.failed) return this.props.children
    return <main className="rescue">
      <svg className="rescue-line" viewBox="0 0 680 34" aria-hidden="true"><path d="M0 17H392" /><path className="off" d="M420 17H680" /><circle cx={92} cy={17} r={10} /><circle cx={242} cy={17} r={10} /><circle className="bad" cx={408} cy={17} r={13} /><circle cx={560} cy={17} r={8} /></svg>
      <h1>This project could not be shown</h1>
      <p>Something in it stops the page from being drawn. Save it as a file so that nothing is lost, then go on with an empty project. The others are under Projects in the menu.</p>
      <div className="row"><Act icon={<FloppyDisk size={20} />} onClick={() => { const p = state().project; download(written(p), `${fileName(p.name)}.synth01.json`, 'application/json') }}>Save it as a file</Act>
        <button type="button" className="primary" onClick={() => { openProject(newProject(), null); this.setState({ failed: false }) }}>Open an empty project</button></div></main>
  }
}
