import { useEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { create } from 'zustand'
import { openFile } from '../state/files.ts'
import { flush } from '../state/projects.ts'
import { toast } from '../state/ui.ts'

/** Chromium's install event; not in the standard DOM typings. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>
}
interface LaunchQueue {
  setConsumer(fn: (params: { files?: { getFile(): Promise<File> }[] }) => void): void
}

const useInstall = create<{ event: InstallPromptEvent | null }>()(() => ({ event: null }))
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault()
  useInstall.setState({ event: e as InstallPromptEvent })
})
window.addEventListener('appinstalled', () => useInstall.setState({ event: null }))

const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isInstalled = () => matchMedia('(display-mode: standalone)').matches

export const useCanInstall = () => useInstall(s => s.event !== null) || (isIos && !isInstalled())

export function installApp() {
  const { event } = useInstall.getState()
  // Each event can only prompt once; the browser fires a new one if declined.
  if (event) void event.prompt().then(() => useInstall.setState({ event: null }))
  else toast('Tap Share, then “Add to Home Screen”.')
}

/** Lets .piskel files open straight into the installed app. */
export function useLaunchedFiles() {
  useEffect(() => {
    const queue = (window as { launchQueue?: LaunchQueue }).launchQueue
    queue?.setConsumer(({ files }) => {
      if (files?.[0]) void files[0].getFile().then(openFile)
    })
  }, [])
}

export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({ onOfflineReady: () => toast('Ready to work offline') })
  if (!needRefresh) return null
  return (
    <div className="toast update" role="alert">
      A new version is ready.
      <button type="button" className="button primary" onClick={() => void flush().then(() => updateServiceWorker())}>
        Reload
      </button>
      <button type="button" className="button" onClick={() => setNeedRefresh(false)}>
        Later
      </button>
    </div>
  )
}
