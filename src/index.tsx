import { useLayoutEffect, useRef, type CSSProperties, type ReactElement } from 'react'
import type { SavedSprite, SaveHandler, SpriteFile } from './api.ts'
import { Editor } from './components/Editor.tsx'
import * as session from './state/session.ts'
import { useUi } from './state/ui.ts'

/** The npm package: Pixel Pal as a React component. See the README. */

export type { SavedSprite, SaveHandler, SpriteFile } from './api.ts'

session.startSession()

export interface PixelPalProps {
  /**
   * Store the sprite. Called for `pixelPal.save()` and for the user's own save
   * (Ctrl S or the menu). If it throws or rejects, the sprite stays unsaved.
   */
  onSave: SaveHandler
  className?: string
  style?: CSSProperties
}

/**
 * The editor. It fills its parent, which needs a height. There can be one on a
 * page at a time.
 */
export function PixelPal({ onSave, className, style }: PixelPalProps): ReactElement {
  const latest = useRef(onSave)
  useLayoutEffect(() => {
    latest.current = onSave
  })
  useLayoutEffect(() => {
    const disconnect = session.connect(sprite => latest.current(sprite))
    return () => {
      disconnect()
      useUi.setState({ dialog: null, panel: null, pendingImage: null, toast: null })
    }
  }, [])
  return <Editor className={className} style={style} />
}

/**
 * Controls the editor. The drawing lives here, not in the component: it
 * survives, undo history included, while the component is off the page.
 */
export const pixelPal: {
  /** Show a file. Rejects, with a message for people, if it can't be read. */
  open(file: SpriteFile): Promise<void>
  /** Save as the user would: calls `onSave`. Rejects if that fails, or if no file is open. */
  save(): Promise<SavedSprite>
  /** Put the file away. Unsaved changes are lost. */
  close(): Promise<void>
  hasUnsavedChanges(): boolean
  /** Calls `listener` when `hasUnsavedChanges()` may have changed. Returns a function that stops it. */
  subscribe(listener: () => void): () => void
} = {
  open: session.open,
  save: session.save,
  close: session.close,
  hasUnsavedChanges: session.hasUnsavedChanges,
  subscribe: session.subscribe,
}
