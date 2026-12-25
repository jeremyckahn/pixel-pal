import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  CopyPlus,
  Crop,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Focus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Scaling,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { compositeFrame, MAX_FPS, playableFrames } from '../core/sprite.ts'
import { toCanvas } from '../io/image.ts'
import * as doc from '../state/doc.ts'
import { useDoc } from '../state/doc.ts'
import { useSettings } from '../state/settings.ts'
import { openDialog, useUi, type PanelId } from '../state/ui.ts'
import { ColorPanel } from './ColorPanel.tsx'
import { Picture } from './Picture.tsx'

function Panel({ id, title, children }: { id: PanelId; title: string; children: ReactNode }) {
  const open = useUi(s => s.panel === id)
  return (
    <section className={`panel ${id}`} data-open={open || undefined} aria-label={title}>
      <header>
        <h2>{title}</h2>
        <button type="button" className="icon compact-only" aria-label="Close" onClick={() => useUi.setState({ panel: null })}>
          <X />
        </button>
      </header>
      {children}
    </section>
  )
}

function PreviewPanel() {
  const sprite = useDoc(d => d.sprite)
  const playing = useUi(s => s.playing)
  const tiled = useSettings(s => s.tiled)
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const frames = playableFrames(sprite)
    const pictures = frames.map(f => {
      let art: HTMLCanvasElement | undefined
      return () => (art ??= toCanvas(compositeFrame(sprite, f), sprite.width, sprite.height))
    })
    const repeat = tiled ? 3 : 1
    const { width, height } = sprite
    canvas.current!.width = width * repeat
    canvas.current!.height = height * repeat
    const ctx = canvas.current!.getContext('2d')!
    const show = (i: number) => {
      ctx.clearRect(0, 0, width * repeat, height * repeat)
      for (let y = 0; y < repeat; y++)
        for (let x = 0; x < repeat; x++) ctx.drawImage(pictures[i](), x * width, y * height)
    }

    let raf = 0
    let shown = -1
    const tick = () => {
      // Derived from the clock so edits don't restart the loop.
      const i = Math.floor((performance.now() / 1000) * sprite.fps) % frames.length
      if (i !== shown) show((shown = i))
      raf = requestAnimationFrame(tick)
    }
    if (playing && frames.length > 1 && sprite.fps > 0) tick()
    else {
      const paint = () => show(Math.max(0, frames.indexOf(useDoc.getState().frame)))
      paint()
      return useDoc.subscribe((a, b) => {
        if (a.frame !== b.frame && a.sprite === sprite) paint()
      })
    }
    return () => cancelAnimationFrame(raf)
  }, [sprite, playing, tiled])

  return (
    <>
      <div className="preview-box">
        <canvas ref={canvas} role="img" aria-label="Animation preview" />
      </div>
      <div className="row">
        <button
          type="button"
          className="icon"
          aria-label={playing ? 'Pause' : 'Play'}
          onClick={() => useUi.setState({ playing: !playing })}
        >
          {playing ? <Pause /> : <Play />}
        </button>
        <input
          type="range"
          min="0"
          max={MAX_FPS}
          value={sprite.fps}
          aria-label="Frames per second"
          onChange={e => doc.updateSprite({ fps: +e.target.value })}
        />
        <output className="fps">{Math.round(sprite.fps)} fps</output>
      </div>
    </>
  )
}

function LayersPanel() {
  const sprite = useDoc(d => d.sprite)
  const frame = useDoc(d => d.frame)
  const active = useDoc(d => d.layer)
  const layer = sprite.layers[active]
  const rows = sprite.layers.map((l, i) => ({ l, i })).reverse()
  return (
    <>
      <div className="row actions">
        <button type="button" className="icon" aria-label="Add layer" title="Add layer" onClick={() => doc.addLayer()}><Plus /></button>
        <button type="button" className="icon" aria-label="Duplicate layer" title="Duplicate layer" onClick={() => doc.addLayer(true)}><CopyPlus /></button>
        <button type="button" className="icon" aria-label="Move layer up" title="Move layer up" disabled={active === sprite.layers.length - 1} onClick={() => doc.moveLayer(1)}><ArrowUp /></button>
        <button type="button" className="icon" aria-label="Move layer down" title="Move layer down" disabled={active === 0} onClick={() => doc.moveLayer(-1)}><ArrowDown /></button>
        <button type="button" className="icon" aria-label="Merge with layer below" title="Merge with layer below" disabled={active === 0} onClick={doc.mergeDown}><ArrowDownToLine /></button>
        <button type="button" className="icon" aria-label="Delete layer" title="Delete layer" disabled={sprite.layers.length === 1} onClick={doc.deleteLayer}><Trash2 /></button>
      </div>
      <ul className="layer-list">
        {rows.map(({ l, i }) => (
          <li key={l.id} className="layer" data-active={i === active || undefined}>
            <button
              type="button"
              className="icon"
              aria-label={l.visible ? `Hide ${l.name}` : `Show ${l.name}`}
              onClick={() => doc.updateLayer(i, { visible: !l.visible })}
            >
              {l.visible ? <Eye /> : <EyeOff />}
            </button>
            {i === active ? (
              <span className="layer-main">
                <Picture sprite={sprite} frame={frame} layer={i} />
                <input
                  aria-label="Layer name"
                  value={l.name}
                  onChange={e => doc.updateLayer(i, { name: e.target.value })}
                  onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
                />
              </span>
            ) : (
              <button type="button" className="layer-main" onClick={() => doc.goToLayer(i)}>
                <Picture sprite={sprite} frame={frame} layer={i} />
                <span>{l.name}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      <label className="row">
        Opacity
        <input
          type="range"
          min="0"
          max="100"
          value={Math.round(layer.opacity * 100)}
          onChange={e => doc.updateLayer(active, { opacity: +e.target.value / 100 })}
        />
        <output className="fps">{Math.round(layer.opacity * 100)}%</output>
      </label>
    </>
  )
}

function TransformPanel() {
  const [everywhere, setEverywhere] = useState(false)
  const selecting = useDoc(d => d.selection !== null || d.floating !== null)
  const run = (kind: Parameters<typeof doc.transform>[0]) => () => doc.transform(kind, everywhere)
  return (
    <>
      <div className="segmented" role="group" aria-label="Apply to">
        <button type="button" aria-pressed={!everywhere} onClick={() => setEverywhere(false)}>
          {selecting ? 'Selection' : 'This frame'}
        </button>
        <button type="button" aria-pressed={everywhere} onClick={() => setEverywhere(true)}>
          Whole sprite
        </button>
      </div>
      <div className="transform-grid">
        <button type="button" onClick={run('flipX')}><FlipHorizontal2 />Flip ↔</button>
        <button type="button" onClick={run('flipY')}><FlipVertical2 />Flip ↕</button>
        <button type="button" onClick={run('rotateCcw')}><RotateCcw />Left 90°</button>
        <button type="button" onClick={run('rotateCw')}><RotateCw />Right 90°</button>
        <button type="button" onClick={() => doc.center(everywhere)}><Focus />Center</button>
        <button type="button" onClick={doc.crop} title="Crop the canvas to the selection or the artwork"><Crop />Crop</button>
        <button type="button" onClick={() => openDialog('resize')}><Scaling />Resize</button>
      </div>
    </>
  )
}

export function Panels() {
  const open = useUi(s => s.panel !== null)
  return (
    <aside className="panels" data-open={open || undefined}>
      <Panel id="preview" title="Preview"><PreviewPanel /></Panel>
      <Panel id="color" title="Color"><ColorPanel /></Panel>
      <Panel id="layers" title="Layers"><LayersPanel /></Panel>
      <Panel id="transform" title="Transform"><TransformPanel /></Panel>
    </aside>
  )
}
