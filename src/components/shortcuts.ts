import { useLayoutEffect } from 'react'
import * as doc from '../state/doc.ts'
import { useDoc } from '../state/doc.ts'
import { embedded } from '../state/embed.ts'
import { openFile, pickFile, save } from '../state/files.ts'
import { MAX_BRUSH, setOption, swapColors, useSettings } from '../state/settings.ts'
import { openDialog, toastError, useUi } from '../state/ui.ts'
import { MAX_SIZE } from '../core/sprite.ts'
import { decodeImage } from '../io/image.ts'
import { encodePng } from '../io/png.ts'
import { stage, stageKeys } from './Stage.tsx'
import { selectTool } from './ToolBar.tsx'
import { TOOLS } from './tools.ts'

export const SHORTCUTS: [keys: string, action: string][] = [
  ['Ctrl Z', 'Undo'],
  ['Ctrl Shift Z', 'Redo'],
  ['Ctrl C / X / V', 'Copy, cut, paste'],
  ['Ctrl A', 'Select all'],
  ['Ctrl S', embedded ? 'Save' : 'Save as .piskel'],
  ['Ctrl O', 'Open a file'],
  ['Esc', 'Deselect'],
  ['Delete', 'Erase selection'],
  ['Arrows', 'Switch frame and layer, or nudge with Move'],
  ['N', 'New frame'],
  ['Shift N', 'Duplicate frame'],
  ['X', 'Swap colors'],
  ['V', 'Toggle mirror'],
  ['[ and ]', 'Brush size'],
  ['+ and −', 'Zoom'],
  ['0', 'Fit to screen'],
  ['Space', 'Hold to pan'],
  ['Alt', 'Hold to pick a color'],
  ['Shift', 'Hold to snap lines and shapes'],
]

/** Copies inside the app and, where allowed, to the system clipboard. */
export function copyToClipboard(cut = false) {
  const clip = doc.copy()
  if (!clip) return
  if (cut) doc.eraseSelection()
  const png = new Blob([encodePng(clip.pixels, clip.width, clip.height)], { type: 'image/png' })
  navigator.clipboard?.write?.([new ClipboardItem({ 'image/png': png })]).catch(() => {
    // Copying within Pixel Pal still works without clipboard permission.
  })
}

async function pasteFrom(data: DataTransfer | null) {
  const file = [...(data?.files ?? [])].find(f => f.type.startsWith('image/'))
  const own = useDoc.getState().clipboard
  if (file) {
    const image = await decodeImage(file)
    // Our own copy comes back as a PNG; the internal one also keeps its shape.
    if (!own || image.width !== own.width || image.height !== own.height) {
      if (image.width > MAX_SIZE || image.height > MAX_SIZE)
        throw new Error('That image is too big to paste. Use Open file instead.')
      doc.paste({ ...image, mask: new Uint8Array(image.pixels.length).fill(1) })
      return selectTool('move')
    }
  }
  if (!own) return doc.paste()
  doc.paste()
  selectTool('move')
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  target.matches('input:not([type=range], [type=checkbox], [type=radio]), textarea, select')

function onKeyDown(e: KeyboardEvent) {
  if (isTyping(e.target) || useUi.getState().dialog || useUi.getState().pendingImage) return
  const key = e.key.toLowerCase()
  const run = (action: () => void) => {
    e.preventDefault()
    action()
  }

  if (e.ctrlKey || e.metaKey) {
    if (key === 'z') run(e.shiftKey ? doc.redo : doc.undo)
    else if (key === 'y') run(doc.redo)
    else if (key === 'c') run(() => copyToClipboard())
    else if (key === 'x') run(() => copyToClipboard(true))
    else if (key === 'a') run(doc.selectAll)
    else if (key === 's') run(save)
    else if (key === 'o') run(pickFile)
    return
  }
  if (e.altKey) return

  // Let focused buttons and sliders keep the keys they need.
  const onControl = e.target instanceof HTMLElement && e.target.matches('button, input, a')
  if (key === ' ' && !onControl)
    return run(() => {
      stageKeys.space = true
      stage.redraw()
    })

  if (key.startsWith('arrow') && !(e.target instanceof HTMLInputElement)) {
    const dx = key === 'arrowleft' ? -1 : key === 'arrowright' ? 1 : 0
    const dy = key === 'arrowup' ? -1 : key === 'arrowdown' ? 1 : 0
    return run(() => {
      const { frame, layer, sprite } = useDoc.getState()
      if (useSettings.getState().tool === 'move') doc.nudge(dx, dy)
      else if (dx) doc.goToFrame(frame + dx)
      else doc.goToLayer(Math.max(0, Math.min(sprite.layers.length - 1, layer - dy)))
    })
  }

  const { size, mirrorX } = useSettings.getState().options
  const actions: Record<string, () => void> = {
    n: () => doc.addFrame(e.shiftKey),
    x: swapColors,
    v: () => setOption('mirrorX', !mirrorX),
    '[': () => setOption('size', Math.max(1, size - 1)),
    ']': () => setOption('size', Math.min(MAX_BRUSH, size + 1)),
    '+': () => stage.zoomBy(1.5),
    '=': () => stage.zoomBy(1.5),
    '-': () => stage.zoomBy(1 / 1.5),
    '0': () => stage.fit(),
    '?': () => openDialog('shortcuts'),
    delete: doc.eraseSelection,
    backspace: doc.eraseSelection,
    escape: () => (useUi.getState().panel ? useUi.setState({ panel: null }) : doc.setSelection(null)),
  }
  const tool = TOOLS.find(t => t.key.toLowerCase() === key)
  if (actions[key]) run(actions[key])
  else if (tool && !e.shiftKey) run(() => selectTool(tool.id))
}

export function useShortcuts() {
  // Before first paint, so not even an early key press is missed.
  useLayoutEffect(() => {
    const release = () => {
      stageKeys.space = false
      stage.redraw()
    }
    const onKeyUp = (e: KeyboardEvent) => e.key === ' ' && release()
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target) || useUi.getState().dialog) return
      e.preventDefault()
      pasteFrom(e.clipboardData).catch(toastError)
    }
    const onDragOver = (e: DragEvent) => e.dataTransfer?.types.includes('Files') && e.preventDefault()
    const onDrop = (e: DragEvent) => {
      const file = e.dataTransfer?.files[0]
      if (!file) return
      e.preventDefault()
      void openFile(file)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', release)
    window.addEventListener('paste', onPaste)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', release)
      window.removeEventListener('paste', onPaste)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [])
}
