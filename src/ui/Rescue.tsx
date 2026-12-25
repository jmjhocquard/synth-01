import { Component, type ReactNode } from 'react'
import { newProject } from '../project/schema.ts'
import { host } from '../audio/host.ts'
import { download, fileName, panic } from '../state/engine.ts'
import { openProject, state } from '../state/store.ts'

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
    return <main className="rescue"><h1>This project could not be shown</h1>
      <p>Something in it stops the page from being drawn. Save it as a file so that nothing is lost, then go on with an empty project. The others are under Projects in the menu.</p>
      <div className="row"><button type="button" onClick={() => { const p = state().project; download(JSON.stringify(p, null, 1), `${fileName(p.name)}.synth01.json`, 'application/json') }}>Save it as a file</button>
        <button type="button" className="primary" onClick={() => { openProject(newProject(), null); this.setState({ failed: false }) }}>Open an empty project</button></div></main>
  }
}
