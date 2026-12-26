import { Check, Download, FlipHorizontal2, Layers, Menu, Redo2, Undo2 } from 'lucide-react'
import { useRef, useState } from 'react'
import * as doc from '../state/doc.ts'
import { useDoc } from '../state/doc.ts'
import { embedded } from '../state/embed.ts'
import { pickFile, save } from '../state/files.ts'
import { useSaveStatus } from '../state/saveStatus.ts'
import { useSettings } from '../state/settings.ts'
import { openDialog, togglePanel, useUi } from '../state/ui.ts'
import { Logo } from './Picture.tsx'
import { installApp, useCanInstall } from './pwa.tsx'

const STATUS = {
  saved: embedded ? 'Saved' : 'Saved on this device',
  saving: 'Saving…',
  unsaved: 'Unsaved changes',
  failed: 'Not saved',
}

function MainMenu() {
  const menu = useRef<HTMLDivElement>(null)
  const { grid, tiled, fingerDraws } = useSettings()
  const canInstall = useCanInstall()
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
      <button type="button" className="icon brand" popoverTarget="main-menu" aria-label="Menu">
        <Logo />
        <Menu />
      </button>
      <div ref={menu} id="main-menu" popover="auto" className="menu">
        {item('New sprite…', () => openDialog('new'))}
        {!embedded && item('My sprites…', () => openDialog('projects'))}
        {item('Open file…', pickFile, 'Ctrl O')}
        <hr />
        {item(embedded ? 'Save' : 'Save as .piskel', save, 'Ctrl S')}
        {item('Export…', () => openDialog('export'))}
        {item('Resize canvas…', () => openDialog('resize'))}
        <hr />
        {check('Pixel grid', 'grid', grid)}
        {check('Tile view', 'tiled', tiled)}
        {check('Draw with finger', 'fingerDraws', fingerDraws)}
        <hr />
        {item('Keyboard and gestures', () => openDialog('shortcuts'), '?')}
        {canInstall && !embedded && item('Install app', installApp)}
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

export function TopBar() {
  const canUndo = useDoc(d => d.past.length > 0 || d.floating !== null)
  const canRedo = useDoc(d => d.future.length > 0)
  const panel = useUi(s => s.panel)
  const status = useSaveStatus(s => s.status)
  return (
    <header className="topbar">
      <MainMenu />
      <div className="title">
        <NameField />
        <span className="status" data-status={status} role="status" title={STATUS[status]}>
          {STATUS[status]}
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
