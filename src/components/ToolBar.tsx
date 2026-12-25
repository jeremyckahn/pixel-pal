import type { ReactNode } from 'react'
import { toHex, type Color } from '../core/color.ts'
import * as doc from '../state/doc.ts'
import { useDoc } from '../state/doc.ts'
import { MAX_BRUSH, setOption, useSettings, type ToolId, type ToolOptions } from '../state/settings.ts'
import { togglePanel, useUi } from '../state/ui.ts'
import { copyToClipboard } from './shortcuts.ts'
import { TOOLS } from './tools.ts'

export function selectTool(tool: ToolId) {
  const selectionTools: ToolId[] = ['move', 'select', 'lasso', 'wand', 'pan', 'picker']
  if (!selectionTools.includes(tool)) doc.dropFloating()
  useSettings.setState({ tool })
}

export function ToolBar() {
  const active = useSettings(s => s.tool)
  return (
    <div className="tools" role="toolbar" aria-label="Tools">
      {TOOLS.map(({ id, name, key, icon: Icon }) => (
        <button
          key={id}
          type="button"
          className="tool"
          aria-pressed={id === active}
          aria-label={name}
          title={`${name} (${key})`}
          onClick={() => selectTool(id)}
        >
          <Icon />
        </button>
      ))}
    </div>
  )
}

const swatchStyle = (c: Color) => ({ '--swatch': toHex(c) }) as React.CSSProperties

function ColorButton() {
  const { primary, secondary } = useSettings()
  const open = useUi(s => s.panel === 'color')
  return (
    <button
      type="button"
      className="color-button compact-only"
      aria-expanded={open}
      aria-label={`Colors. Current: ${toHex(primary)}`}
      onClick={() => togglePanel('color')}
    >
      <span className="swatch second" style={swatchStyle(secondary)} />
      <span className="swatch first" style={swatchStyle(primary)} />
    </button>
  )
}

type Toggleable = { [K in keyof ToolOptions]: ToolOptions[K] extends boolean ? K : never }[keyof ToolOptions]

function Toggle({ option, children, inverted = false }: { option: Toggleable; children: ReactNode; inverted?: boolean }) {
  const on = useSettings(s => s.options[option]) !== inverted
  return (
    <button type="button" className="chip" aria-pressed={on} onClick={() => setOption(option, on === inverted)}>
      {children}
    </button>
  )
}

function Action({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" className="chip" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  )
}

function BrushSize() {
  const size = useSettings(s => s.options.size)
  const set = (n: number) => setOption('size', Math.max(1, Math.min(MAX_BRUSH, n)))
  return (
    <div className="stepper" role="group" aria-label="Brush size">
      <button type="button" onClick={() => set(size - 1)} disabled={size === 1} aria-label="Smaller brush">
        −
      </button>
      <output>{size}px</output>
      <button type="button" onClick={() => set(size + 1)} disabled={size === MAX_BRUSH} aria-label="Bigger brush">
        +
      </button>
    </div>
  )
}

function SelectionActions() {
  const active = useDoc(d => d.selection !== null || d.floating !== null)
  const canPaste = useDoc(d => d.clipboard !== null)
  return (
    <>
      <Action onClick={() => copyToClipboard()} disabled={!active}>Copy</Action>
      <Action onClick={() => copyToClipboard(true)} disabled={!active}>Cut</Action>
      <Action
        onClick={() => {
          doc.paste()
          selectTool('move')
        }}
        disabled={!canPaste}
      >
        Paste
      </Action>
      <Action onClick={doc.eraseSelection} disabled={!active}>Delete</Action>
      <Action onClick={() => doc.setSelection(null)} disabled={!active}>Deselect</Action>
      <Action onClick={doc.invertSelection} disabled={!active}>Invert</Action>
      <Action onClick={doc.selectAll}>Select all</Action>
    </>
  )
}

export function OptionsBar() {
  const tool = useSettings(s => s.tool)
  const has = (...tools: ToolId[]) => tools.includes(tool)
  const paints = !has('picker', 'pan', 'move', 'select', 'lasso', 'wand')
  return (
    <div className="options">
      <ColorButton />
      <div className="options-scroll" role="group" aria-label="Tool options">
        <span className="tool-name">{TOOLS.find(t => t.id === tool)!.name}</span>
        {paints && !has('fill') && <BrushSize />}
        {has('pen', 'eraser') && <Toggle option="pixelPerfect">Pixel perfect</Toggle>}
        {has('rect', 'ellipse') && <Toggle option="filled">Filled</Toggle>}
        {has('line') && <Toggle option="constrain">Snap angle</Toggle>}
        {has('rect', 'ellipse') && <Toggle option="constrain">1:1</Toggle>}
        {has('shade') && <Toggle option="darken" inverted>Lighten</Toggle>}
        {has('shade') && <Toggle option="darken">Darken</Toggle>}
        {has('fill', 'wand') && <Toggle option="contiguous">Connected only</Toggle>}
        {paints && !has('fill') && <Toggle option="mirrorX">Mirror ↔</Toggle>}
        {paints && !has('fill') && <Toggle option="mirrorY">Mirror ↕</Toggle>}
        {has('move') && <Toggle option="wrap">Wrap around</Toggle>}
        {has('select', 'lasso', 'wand', 'move') && <SelectionActions />}
        {has('picker') && <span className="hint">Tap the canvas to sample a color</span>}
        {has('pan') && <span className="hint">Drag to move around, pinch or scroll to zoom</span>}
      </div>
    </div>
  )
}
