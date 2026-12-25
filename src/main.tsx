import '@fontsource/pixelify-sans/latin-500.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './components/App.tsx'
import { startProjects } from './state/projects.ts'
import './styles.css'

// Load the last project first so the editor never flashes a blank canvas.
await startProjects()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
