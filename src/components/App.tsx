import { embedded } from '../state/embed.ts'
import { useUi } from '../state/ui.ts'
import { Dialogs } from './Dialogs.tsx'
import { Panels } from './Panels.tsx'
import { UpdatePrompt, useLaunchedFiles } from './pwa.tsx'
import { useShortcuts } from './shortcuts.ts'
import { Stage } from './Stage.tsx'
import { Timeline } from './Timeline.tsx'
import { OptionsBar, ToolBar } from './ToolBar.tsx'
import { TopBar } from './TopBar.tsx'

export function App() {
  useShortcuts()
  useLaunchedFiles()
  const toast = useUi(s => s.toast)
  return (
    <div className="app">
      <TopBar />
      <ToolBar />
      <OptionsBar />
      <Stage />
      <Timeline />
      <Panels />
      <Dialogs />
      <div className="toasts" aria-live="polite">
        {/* The page around us handles offline use and updates. */}
        {!embedded && <UpdatePrompt />}
        {toast && <div key={toast.id} className="toast">{toast.text}</div>}
      </div>
    </div>
  )
}
