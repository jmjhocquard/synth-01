import '@fontsource/departure-mono/latin-400.css'
import { createRoot } from 'react-dom/client'
import { host } from './audio/host.ts'
import { DEMOS, starter } from './content/demos.ts'
import { resumeMidi } from './input/midi.ts'
import { listenKeyboard } from './input/keyboard.ts'
import { boot } from './state/engine.ts'
import { App } from './ui/App.tsx'
import { Rescue } from './ui/Rescue.tsx'
import './ui/styles.css'
import './ui/tracks.css'
import './ui/library.css'
import './ui/editor/editor.css'
import { holdFocus } from './ui/focus.ts'
import { openDialog, restoreSettings, restoreSkin } from './ui/ui.ts'
import { restorePanels } from './ui/work.ts'

// Errors go into the sound report, which stays on the device unless its owner copies it.
addEventListener('error', (e) => host.life.note(`error: ${e.message}`))
addEventListener('unhandledrejection', (e) => host.life.note(`error: ${e.reason}`))
restoreSkin()
// Without a project to go on with: an empty one. Only a link that ends in #demo opens a song by itself, and it never plays by itself.
void boot(() => (location.hash === '#demo' ? DEMOS[0].build() : starter()))
void restoreSettings().then(resumeMidi)
void restorePanels()
listenKeyboard()
holdFocus()
// A link that ends in #sound opens the sound page, for help on a phone.
if (location.hash === '#sound') openDialog('sound')
createRoot(document.getElementById('root')!).render(<Rescue><App /></Rescue>)
