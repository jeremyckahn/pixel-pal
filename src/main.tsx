import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './components/App.tsx'
import { Editor } from './components/Editor.tsx'
import './page.css'
import { embedded, startEmbed } from './state/embed.ts'
import { startProjects } from './state/projects.ts'

// Load the last project first so the editor never flashes a blank canvas.
// When embedded, the page around us decides what to open.
if (embedded) startEmbed()
else await startProjects()
createRoot(document.getElementById('root')!).render(
  <StrictMode>{embedded ? <Editor ownsPage /> : <App />}</StrictMode>,
)
