import '@fontsource-variable/familjen-grotesk/index.css'
import { createRoot } from 'react-dom/client'
import { DEMOS } from './content/demos.ts'
import { listenKeyboard } from './input/keyboard.ts'
import { boot } from './state/engine.ts'
import { App } from './ui/App.tsx'
import './ui/styles.css'
import { restoreSettings } from './ui/ui.ts'

void boot(() => DEMOS[0].build())
void restoreSettings()
listenKeyboard()
createRoot(document.getElementById('root')!).render(<App />)
