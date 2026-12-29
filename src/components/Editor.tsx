import { useRef, type CSSProperties, type ReactNode } from 'react'
import { useUi } from '../state/ui.ts'
import { Dialogs } from './Dialogs.tsx'
import './editor.css'
import { Panels } from './Panels.tsx'
import { useShortcuts } from './shortcuts.ts'
import { Stage } from './Stage.tsx'
import { Timeline } from './Timeline.tsx'
import { OptionsBar, ToolBar } from './ToolBar.tsx'
import { TopBar } from './TopBar.tsx'

interface EditorProps {
  className?: string
  style?: CSSProperties
  /** Pixel Pal is the whole page, so every key press is for it. */
  ownsPage?: boolean
  /** The dialog behind "My sprites…", where this device keeps the files. */
  gallery?: ReactNode
  onInstall?: () => void
  /** More messages to show among the toasts. */
  notices?: ReactNode
}

/** The whole interface. It fills its parent and adapts to that size. */
export function Editor({ className, style, ownsPage = false, gallery, onInstall, notices }: EditorProps) {
  const root = useRef<HTMLDivElement>(null)
  useShortcuts(root, ownsPage)
  const toast = useUi(s => s.toast)
  return (
    <div ref={root} className={className ? `pixel-pal ${className}` : 'pixel-pal'} style={style} tabIndex={-1}>
      <div className="app">
        <TopBar hasGallery={gallery !== undefined} onInstall={onInstall} />
        <ToolBar />
        <OptionsBar />
        <Stage />
        <Timeline />
        <Panels />
      </div>
      <Dialogs gallery={gallery} />
      <div className="toasts" aria-live="polite">
        {notices}
        {toast && <div key={toast.id} className="toast">{toast.text}</div>}
      </div>
    </div>
  )
}
