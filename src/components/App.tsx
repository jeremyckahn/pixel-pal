import { Editor } from './Editor.tsx'
import { Gallery } from './Gallery.tsx'
import { installApp, UpdatePrompt, useCanInstall, useLaunchedFiles } from './pwa.tsx'

/** Pixel Pal as an app of its own, which keeps its files on this device. */
export function App() {
  useLaunchedFiles()
  const canInstall = useCanInstall()
  return (
    <Editor
      ownsPage
      gallery={<Gallery />}
      onInstall={canInstall ? installApp : undefined}
      notices={<UpdatePrompt />}
    />
  )
}
