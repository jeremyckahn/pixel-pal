import { useLayoutEffect, type RefObject } from 'react'
import * as doc from '../state/doc.ts'
import { useDoc } from '../state/doc.ts'
import { openFile, pickFile } from '../state/files.ts'
import { keeper } from '../state/keeper.ts'
import { MAX_BRUSH, setOption, swapColors, useSettings } from '../state/settings.ts'
import { openDialog, toastError, useUi } from '../state/ui.ts'
import { MAX_SIZE } from '../core/sprite.ts'
import { decodeImage } from '../io/image.ts'
import { encodePng } from '../io/png.ts'
import { stage, stageKeys } from './Stage.tsx'
import { selectTool } from './ToolBar.tsx'
import { TOOLS } from './tools.ts'

export const shortcuts = (): [keys: string, action: string][] => [
  ['Ctrl Z', 'Undo'],
  ['Ctrl Shift Z', 'Redo'],
  ['Ctrl C / X / V', 'Copy, cut, paste'],
  ['Ctrl A', 'Select all'],
  ['Ctrl S', keeper().saveLabel],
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
  if (useUi.getState().dialog || useUi.getState().pendingImage) return
  const key = e.key.toLowerCase()
  const run = (action: () => void) => {
    e.preventDefault()
    // The app around us may use the same keys, for an undo of its own say.
    e.stopPropagation()
    action()
  }
  if (isTyping(e.target)) {
    // Saving includes what was just typed, which fields apply when left.
    if ((e.ctrlKey || e.metaKey) && key === 's')
      run(() => {
        ;(e.target as HTMLElement).blur()
        keeper().save()
      })
    return
  }

  if (e.ctrlKey || e.metaKey) {
    if (key === 'z') run(e.shiftKey ? doc.redo : doc.undo)
    else if (key === 'y') run(doc.redo)
    else if (key === 'c') run(() => copyToClipboard())
    else if (key === 'x') run(() => copyToClipboard(true))
    else if (key === 'a') run(doc.selectAll)
    else if (key === 's') run(() => keeper().save())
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

/**
 * Keyboard, paste and drop for the editor in `root`. Pixel Pal reacts to keys
 * while it has the keyboard: from a press or focus inside it until one outside.
 * With `ownsPage` it always does.
 */
export function useShortcuts(root: RefObject<HTMLElement | null>, ownsPage: boolean) {
  // Before first paint, so not even an early key press is missed.
  useLayoutEffect(() => {
    const el = root.current!
    const inside = (e: Event) => e.target instanceof Node && el.contains(e.target)
    let active = ownsPage || el.contains(document.activeElement)
    const track = (e: Event) => {
      active = ownsPage || inside(e)
    }
    // Focus falls back to the body when, say, the button that had it is disabled.
    const isOurs = (e: Event) => active && (ownsPage || inside(e) || e.target === document.body)

    const release = () => {
      stageKeys.space = false
      stage.redraw()
    }
    const onKey = (e: KeyboardEvent) => {
      // The browser closes an open menu with Escape, unless we take the key.
      if (e.key === 'Escape' && el.querySelector(':popover-open')) return
      if (isOurs(e)) onKeyDown(e)
    }
    const onKeyUp = (e: KeyboardEvent) => e.key === ' ' && release()
    const onPaste = (e: ClipboardEvent) => {
      if (!isOurs(e) || isTyping(e.target) || useUi.getState().dialog) return
      e.preventDefault()
      e.stopPropagation()
      pasteFrom(e.clipboardData).catch(toastError)
    }
    const onDragOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      e.stopPropagation()
    }
    const onDrop = (e: DragEvent) => {
      const file = e.dataTransfer?.files[0]
      if (!file) return
      e.preventDefault()
      e.stopPropagation()
      void openFile(file)
    }
    // Capturing, to come before the shortcuts of an app around us.
    const capture = { capture: true }
    window.addEventListener('pointerdown', track, capture)
    window.addEventListener('focusin', track, capture)
    window.addEventListener('keydown', onKey, capture)
    window.addEventListener('paste', onPaste, capture)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', release)
    el.addEventListener('dragover', onDragOver)
    el.addEventListener('drop', onDrop)
    return () => {
      release()
      window.removeEventListener('pointerdown', track, capture)
      window.removeEventListener('focusin', track, capture)
      window.removeEventListener('keydown', onKey, capture)
      window.removeEventListener('paste', onPaste, capture)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', release)
      el.removeEventListener('dragover', onDragOver)
      el.removeEventListener('drop', onDrop)
    }
  }, [root, ownsPage])
}
