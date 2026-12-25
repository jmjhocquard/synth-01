import '@fontsource/departure-mono/latin-400.css'
import { createRoot } from 'react-dom/client'
import { host } from './audio/host.ts'
import { DEMOS } from './content/demos.ts'
import { listenKeyboard } from './input/keyboard.ts'
import { boot } from './state/engine.ts'
import { App } from './ui/App.tsx'
import { Rescue } from './ui/Rescue.tsx'
import './ui/styles.css'
import { openDialog, restoreSettings, restoreSkin } from './ui/ui.ts'

// Errors go into the sound report, which stays on the device unless its owner copies it.
addEventListener('error', (e) => host.life.note(`error: ${e.message}`))
addEventListener('unhandledrejection', (e) => host.life.note(`error: ${e.reason}`))
restoreSkin()
void boot(() => DEMOS[0].build())
void restoreSettings()
listenKeyboard()
// A link that ends in #sound opens the sound page, for help on a phone.
if (location.hash === '#sound') openDialog('sound')
createRoot(document.getElementById('root')!).render(<Rescue><App /></Rescue>)
