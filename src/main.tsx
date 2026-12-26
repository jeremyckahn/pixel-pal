import '@fontsource/pixelify-sans/latin-500.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './components/App.tsx'
import { embedded, startEmbed } from './state/embed.ts'
import { startProjects } from './state/projects.ts'
import './styles.css'

// Load the last project first so the editor never flashes a blank canvas.
// When embedded, the page around us decides what to open.
if (embedded) startEmbed()
else await startProjects()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
