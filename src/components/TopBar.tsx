import { Check, Download, FlipHorizontal2, Layers, Menu, Redo2, Undo2 } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import * as doc from '../state/doc.ts'
import { useDoc } from '../state/doc.ts'
import { pickFile } from '../state/files.ts'
import { keeper } from '../state/keeper.ts'
import { useSaveStatus } from '../state/saveStatus.ts'
import { useSettings } from '../state/settings.ts'
import { openDialog, togglePanel, useUi } from '../state/ui.ts'
import { Logo } from './Picture.tsx'

const STATUS = {
  saving: 'Saving…',
  unsaved: 'Unsaved changes',
  failed: 'Not saved',
}

export interface MenuProps {
  /** Offer "My sprites…", where there is a gallery to open. */
  hasGallery?: boolean
  /** Offer to install the app. */
  onInstall?: () => void
}

const MENU_WIDTH = 264
const MENU_GAP = 8

function MainMenu({ hasGallery, onInstall }: MenuProps) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const { grid, tiled, fingerDraws } = useSettings()
  // An open popover is laid out in the window, wherever the editor is in it.
  const place = () => {
    const { left, bottom } = button.current!.getBoundingClientRect()
    const x = Math.max(MENU_GAP, Math.min(left, innerWidth - MENU_WIDTH - MENU_GAP))
    menu.current!.style.setProperty('--x', `${x}px`)
    menu.current!.style.setProperty('--y', `${bottom + MENU_GAP}px`)
  }
  const item = (label: string, action: () => void, hint?: string) => (
    <button
      type="button"
      onClick={() => {
        menu.current!.hidePopover()
        action()
      }}
    >
      <span className="tick" />
      {label}
      {hint && <kbd>{hint}</kbd>}
    </button>
  )
  const check = (label: string, key: 'grid' | 'tiled' | 'fingerDraws', on: boolean) => (
    <button type="button" role="switch" aria-checked={on} onClick={() => useSettings.setState({ [key]: !on })}>
      <span className="tick">{on && <Check />}</span>
      {label}
    </button>
  )
  return (
    <>
      <button ref={button} type="button" className="icon brand" popoverTarget={id} aria-label="Menu">
        <Logo />
        <Menu />
      </button>
      <div ref={menu} id={id} popover="auto" className="menu" onBeforeToggle={place}>
        {item('New sprite…', () => openDialog('new'))}
        {hasGallery && item('My sprites…', () => openDialog('projects'))}
        {item('Open file…', pickFile, 'Ctrl O')}
        <hr />
        {item(keeper().saveLabel, () => keeper().save(), 'Ctrl S')}
        {item('Export…', () => openDialog('export'))}
        {item('Resize canvas…', () => openDialog('resize'))}
        <hr />
        {check('Pixel grid', 'grid', grid)}
        {check('Tile view', 'tiled', tiled)}
        {check('Draw with finger', 'fingerDraws', fingerDraws)}
        <hr />
        {item('Keyboard and gestures', () => openDialog('shortcuts'), '?')}
        {onInstall && item('Install app', onInstall)}
      </div>
    </>
  )
}

function NameField() {
  const name = useDoc(d => d.sprite.name)
  const [text, setText] = useState<string | null>(null)
  return (
    <input
      className="name"
      aria-label="Sprite name"
      value={text ?? name}
      onChange={e => setText(e.target.value)}
      onBlur={() => {
        const next = text?.trim()
        if (next && next !== name) doc.updateSprite({ name: next })
        setText(null)
      }}
      onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}

export function TopBar(props: MenuProps) {
  const canUndo = useDoc(d => d.past.length > 0 || d.floating !== null)
  const canRedo = useDoc(d => d.future.length > 0)
  const panel = useUi(s => s.panel)
  const status = useSaveStatus(s => s.status)
  const statusText = status === 'saved' ? keeper().savedLabel : STATUS[status]
  return (
    <header className="topbar">
      <MainMenu {...props} />
      <div className="title">
        <NameField />
        <span className="status" data-status={status} role="status" title={statusText}>
          {statusText}
        </span>
      </div>
      <button type="button" className="icon" aria-label="Undo" title="Undo (Ctrl Z)" disabled={!canUndo} onClick={doc.undo}>
        <Undo2 />
      </button>
      <button type="button" className="icon" aria-label="Redo" title="Redo (Ctrl Shift Z)" disabled={!canRedo} onClick={doc.redo}>
        <Redo2 />
      </button>
      <button type="button" className="icon compact-only" aria-label="Layers" aria-expanded={panel === 'layers'} onClick={() => togglePanel('layers')}>
        <Layers />
      </button>
      <button type="button" className="icon compact-only" aria-label="Transform" aria-expanded={panel === 'transform'} onClick={() => togglePanel('transform')}>
        <FlipHorizontal2 />
      </button>
      <button type="button" className="button primary wide-only" onClick={() => openDialog('export')}>
        <Download />
        Export
      </button>
    </header>
  )
}
