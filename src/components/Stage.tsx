import { Maximize, Minus, Plus } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { toHex } from '../core/color.ts'
import {
  matchMask,
  polygonMask,
  rectMask,
  type Mask,
  type Pixels,
  type Point,
} from '../core/raster.ts'
import { floatingMask, stamp, type Floating } from '../core/selection.ts'
import { compositeFrame, type Sprite } from '../core/sprite.ts'
import { Stroke } from '../core/stroke.ts'
import { shift } from '../core/transform.ts'
import { toCanvas } from '../io/image.ts'
import * as doc from '../state/doc.ts'
import { useDoc } from '../state/doc.ts'
import { useSettings, type ToolId } from '../state/settings.ts'
import { toast } from '../state/ui.ts'

const MIN_ZOOM = 0.25
const MAX_ZOOM = 96
const GRID_MIN_ZOOM = 6
const TAP_MS = 250
const TAP_SLOP = 10

/** Tools whose cursor should outline the brush. */
const BRUSHES: ReadonlySet<ToolId> = new Set(['pen', 'eraser', 'shade', 'dither', 'line', 'rect', 'ellipse'])

/** What a press-and-drag is currently doing. */
type Drag =
  | { kind: 'stroke'; stroke: Stroke }
  | { kind: 'pan'; x: number; y: number }
  | { kind: 'pick' }
  | { kind: 'float'; start: Point; from: Floating }
  | { kind: 'shift'; start: Point; base: Pixels; pixels: Pixels }
  | { kind: 'select'; start: Point }
  | { kind: 'lasso'; points: Point[] }

interface Touches {
  /** Finger positions when the gesture began, to tell taps from pinches. */
  count: number
  at: number
  moved: boolean
  distance: number
  x: number
  y: number
}

/** The space bar turns any tool into the hand while held. */
export const stageKeys = { space: false }

/**
 * The drawing surface. React only mounts it: pointer handling and painting
 * run imperatively so a stroke never waits on a render.
 */
class StageController {
  zoom = 1
  panX = 0
  panY = 0
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private readonly art = document.createElement('canvas')
  private readonly ghosts = [document.createElement('canvas'), document.createElement('canvas')]
  private readonly pointers = new Map<number, { x: number; y: number }>()
  private drag: Drag | null = null
  private touches: Touches | null = null
  private hover: Point | null = null
  /** Selection being drawn, before it is committed. */
  private draftMask: Mask | null = null
  private raf = 0
  private outline: { mask: Mask; path: Path2D } | null = null
  private onionKey: Sprite['layers'] | null = null
  private onionFrame = -1
  private stamped: { floating: Floating; pixels: Pixels; mask: Mask } | null = null
  private checker: CanvasPattern
  private readonly cleanup: (() => void)[] = []
  private readonly zoomLabel: () => HTMLElement | null

  constructor(canvas: HTMLCanvasElement, zoomLabel: () => HTMLElement | null) {
    this.canvas = canvas
    this.zoomLabel = zoomLabel
    this.ctx = canvas.getContext('2d')!
    this.checker = this.makeChecker()

    const listen = <K extends keyof HTMLElementEventMap>(
      type: K,
      fn: (e: HTMLElementEventMap[K]) => void,
    ) => {
      canvas.addEventListener(type, fn, { passive: false })
      this.cleanup.push(() => canvas.removeEventListener(type, fn))
    }
    listen('pointerdown', this.onDown)
    listen('pointermove', this.onMove)
    listen('pointerup', this.onUp)
    listen('pointercancel', this.onCancel)
    listen('pointerleave', () => {
      this.hover = null
      this.invalidate()
    })
    listen('wheel', this.onWheel)
    listen('contextmenu', e => e.preventDefault())
    // iOS Safari shows its magnifier and selects text unless this is canceled.
    listen('touchstart', e => e.preventDefault())

    let size = ''
    const resize = new ResizeObserver(() => {
      const first = size === ''
      const { clientWidth: w, clientHeight: h } = canvas
      if (!w || !h) return
      const [oldW, oldH] = size.split(',').map(Number)
      size = `${w},${h}`
      canvas.width = Math.round(w * devicePixelRatio)
      canvas.height = Math.round(h * devicePixelRatio)
      if (first) this.fit()
      else {
        this.panX += (w - oldW) / 2
        this.panY += (h - oldH) / 2
      }
      this.draw()
    })
    resize.observe(canvas)
    this.cleanup.push(
      () => resize.disconnect(),
      useSettings.subscribe(() => this.invalidate()),
      useDoc.subscribe((next, previous) => {
        const a = next.sprite
        const b = previous.sprite
        if (a.id !== b.id || a.width !== b.width || a.height !== b.height) this.fit()
        this.invalidate()
      }),
    )
  }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.cleanup.forEach(fn => fn())
  }

  // --- View ---------------------------------------------------------------

  fit = () => {
    const { width, height } = useDoc.getState().sprite
    const { clientWidth: w, clientHeight: h } = this.canvas
    const zoom = Math.min((w * 0.92) / width, (h * 0.92) / height)
    this.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom > 2 ? Math.floor(zoom) : zoom))
    this.panX = Math.round((w - width * this.zoom) / 2)
    this.panY = Math.round((h - height * this.zoom) / 2)
    this.invalidate()
  }

  zoomBy = (factor: number, x = this.canvas.clientWidth / 2, y = this.canvas.clientHeight / 2) => {
    const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.zoom * factor))
    this.panX = x - ((x - this.panX) * zoom) / this.zoom
    this.panY = y - ((y - this.panY) * zoom) / this.zoom
    this.zoom = zoom
    this.keepInView()
  }

  private keepInView() {
    const { width, height } = useDoc.getState().sprite
    const margin = 48
    const clamp = (pan: number, view: number, size: number) =>
      Math.max(margin - size * this.zoom, Math.min(view - margin, pan))
    this.panX = clamp(this.panX, this.canvas.clientWidth, width)
    this.panY = clamp(this.panY, this.canvas.clientHeight, height)
    this.invalidate()
  }

  private local(e: { clientX: number; clientY: number }) {
    const box = this.canvas.getBoundingClientRect()
    return { x: e.clientX - box.left, y: e.clientY - box.top }
  }

  private toPixel({ x, y }: { x: number; y: number }): Point {
    return [Math.floor((x - this.panX) / this.zoom), Math.floor((y - this.panY) / this.zoom)]
  }

  // --- Input --------------------------------------------------------------

  private onDown = (e: PointerEvent) => {
    e.preventDefault()
    // Leave any text field, and bring the keyboard here from an app around us.
    this.canvas.closest<HTMLElement>('.pixel-pal')?.focus({ preventScroll: true })
    this.canvas.setPointerCapture(e.pointerId)
    const at = this.local(e)
    this.pointers.set(e.pointerId, at)

    if (e.pointerType === 'touch' && this.pointers.size > 1) {
      // A second finger means navigation; forget what the first one started.
      this.cancelDrag()
      this.startTouches()
      return
    }
    if (this.touches || this.drag) return

    const isFinger = e.pointerType === 'touch'
    const pans = e.button === 1 || stageKeys.space || (isFinger && !useSettings.getState().fingerDraws)
    this.hover = this.toPixel(at)
    if (pans) this.drag = { kind: 'pan', ...at }
    else if (e.button === 0 || e.button === 2) this.begin(this.toPixel(at), at, e)
    this.invalidate()
  }

  private begin(p: Point, at: { x: number; y: number }, e: PointerEvent) {
    const settings = useSettings.getState()
    const tool = e.altKey && BRUSHES.has(settings.tool) ? 'picker' : settings.tool
    const d = useDoc.getState()
    const { width, height, layers } = d.sprite

    if (tool === 'pan') {
      this.drag = { kind: 'pan', ...at }
      return
    }
    if (tool === 'picker') {
      this.drag = { kind: 'pick' }
      this.pick(p, e)
      return
    }
    if (tool === 'select' || tool === 'lasso') {
      doc.dropFloating()
      this.drag =
        tool === 'select' ? { kind: 'select', start: p } : { kind: 'lasso', points: [p] }
      return
    }
    if (tool === 'wand') {
      doc.dropFloating()
      const cel = doc.activeCel(useDoc.getState())
      doc.setSelection(matchMask(cel, width, height, ...p, settings.options.contiguous))
      return
    }

    // Everything below edits the active layer.
    if (!layers[d.layer].visible) {
      toast(`“${layers[d.layer].name}” is hidden. Show it to edit it.`)
      return
    }
    if (tool === 'move') {
      if (doc.liftSelection()) {
        this.drag = { kind: 'float', start: p, from: useDoc.getState().floating! }
      } else {
        const base = doc.activeCel(d)
        this.drag = { kind: 'shift', start: p, base, pixels: base }
      }
      return
    }

    doc.dropFloating()
    const now = useDoc.getState()
    const alt = e.button === 2
    const stroke = new Stroke(
      doc.activeCel(now),
      width,
      height,
      {
        ...settings.options,
        constrain: settings.options.constrain || e.shiftKey,
        tool,
        color: alt ? settings.secondary : settings.primary,
        altColor: alt ? settings.primary : settings.secondary,
        mask: now.selection,
      },
      p,
    )
    this.drag = { kind: 'stroke', stroke }
  }

  private onMove = (e: PointerEvent) => {
    const at = this.local(e)
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, at)
    if (this.touches) return this.moveTouches()

    this.hover = this.toPixel(at)
    const { drag } = this
    if (drag) {
      if (!this.pointers.has(e.pointerId)) return
      if (drag.kind === 'stroke') {
        // Browsers batch fast pen input; replay all of it for true curves.
        const batch = e.getCoalescedEvents?.() ?? []
        for (const point of batch.length ? batch : [e])
          drag.stroke.move(this.toPixel(this.local(point)))
      } else this.continue(drag, this.hover, at, e)
    }
    this.invalidate()
  }

  private continue(drag: Drag, p: Point, at: { x: number; y: number }, e: PointerEvent) {
    const { width, height } = useDoc.getState().sprite
    switch (drag.kind) {
      case 'pan':
        this.panX += at.x - drag.x
        this.panY += at.y - drag.y
        drag.x = at.x
        drag.y = at.y
        this.keepInView()
        break
      case 'pick':
        this.pick(p, e)
        break
      case 'float': {
        const { from, start } = drag
        useDoc.setState({
          floating: { ...from, x: from.x + p[0] - start[0], y: from.y + p[1] - start[1] },
        })
        break
      }
      case 'shift': {
        const { wrap } = useSettings.getState().options
        const [dx, dy] = [p[0] - drag.start[0], p[1] - drag.start[1]]
        drag.pixels = dx || dy ? shift(drag.base, width, height, dx, dy, wrap) : drag.base
        break
      }
      case 'select':
        this.draftMask = rectMask(width, height, drag.start, p)
        break
      case 'lasso': {
        const last = drag.points.at(-1)!
        if (last[0] === p[0] && last[1] === p[1]) break
        drag.points.push(p)
        this.draftMask = polygonMask(width, height, drag.points)
        break
      }
    }
  }

  private onUp = (e: PointerEvent) => {
    if (!this.pointers.delete(e.pointerId)) return
    if (this.touches) return this.endTouches()
    const { drag, draftMask } = this
    this.drag = null
    this.draftMask = null
    if (e.pointerType === 'touch') this.hover = null
    if (drag?.kind === 'stroke' && drag.stroke.changed) doc.commitCel(drag.stroke.pixels)
    if (drag?.kind === 'shift' && drag.pixels !== drag.base) doc.commitCel(drag.pixels)
    // Tapping without dragging clears the selection.
    if (drag?.kind === 'select' || drag?.kind === 'lasso') doc.setSelection(draftMask)
    this.invalidate()
  }

  private onCancel = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId)
    this.cancelDrag()
    if (!this.pointers.size) this.touches = null
  }

  private cancelDrag() {
    if (this.drag?.kind === 'float') useDoc.setState({ floating: this.drag.from })
    this.drag = null
    this.draftMask = null
    this.hover = null
    this.invalidate()
  }

  private pick([x, y]: Point, e: PointerEvent) {
    const { sprite, frame } = useDoc.getState()
    if (x < 0 || y < 0 || x >= sprite.width || y >= sprite.height) return
    const color = compositeFrame(sprite, frame)[y * sprite.width + x]
    // Buttons, not button: this also runs on move events.
    if (color) useSettings.setState({ [e.buttons & 2 ? 'secondary' : 'primary']: color })
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault()
    const { x, y } = this.local(e)
    if (e.shiftKey || (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey)) {
      this.panX -= e.deltaX || e.deltaY
      this.keepInView()
      return
    }
    // Trackpad pinches arrive as ctrl+wheel with much smaller deltas.
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
    this.zoomBy(Math.exp(-Math.max(-60, Math.min(60, delta)) * (e.ctrlKey ? 0.01 : 0.004)), x, y)
  }

  /** Midpoint and spread of the first two fingers. */
  private measure() {
    const [a, b = a] = [...this.pointers.values()]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) }
  }

  private startTouches() {
    this.touches = {
      at: this.touches?.at ?? performance.now(),
      moved: this.touches?.moved ?? false,
      count: Math.max(this.touches?.count ?? 0, this.pointers.size),
      ...this.measure(),
    }
  }

  private moveTouches() {
    const t = this.touches!
    if (this.pointers.size < 2) return
    const now = this.measure()
    if (!t.moved) {
      const travel = Math.hypot(now.x - t.x, now.y - t.y) + Math.abs(now.distance - t.distance)
      if (travel < TAP_SLOP) return
      t.moved = true
    }
    this.panX += now.x - t.x
    this.panY += now.y - t.y
    if (t.distance > 0 && now.distance > 0) this.zoomBy(now.distance / t.distance, now.x, now.y)
    else this.keepInView()
    Object.assign(t, now)
  }

  private endTouches() {
    const t = this.touches!
    if (this.pointers.size) {
      Object.assign(t, this.measure())
      return
    }
    this.touches = null
    if (t.moved || performance.now() - t.at > TAP_MS) return
    if (t.count === 2) doc.undo()
    else if (t.count === 3) doc.redo()
  }

  // --- Painting -----------------------------------------------------------

  invalidate = () => {
    if (!this.raf) this.raf = requestAnimationFrame(this.draw)
  }

  private makeChecker() {
    const tile = document.createElement('canvas')
    tile.width = tile.height = 16
    const c = tile.getContext('2d')!
    c.fillStyle = '#d9d6dc'
    c.fillRect(0, 0, 16, 16)
    c.fillStyle = '#c4c0c9'
    c.fillRect(0, 0, 8, 8)
    c.fillRect(8, 8, 8, 8)
    return this.ctx.createPattern(tile, 'repeat')!
  }

  /** The active cel as it looks right now, or undefined when at rest. */
  private draft(): Pixels | undefined {
    if (this.drag?.kind === 'stroke') return this.drag.stroke.pixels
    if (this.drag?.kind === 'shift') return this.drag.pixels
    return this.hovering()?.pixels
  }

  private hovering() {
    const { floating, sprite } = useDoc.getState()
    if (!floating) return (this.stamped = null)
    if (this.stamped?.floating !== floating) {
      const { width, height } = sprite
      this.stamped = {
        floating,
        pixels: stamp(floating, width, height),
        mask: floatingMask(floating, width, height),
      }
    }
    return this.stamped
  }

  private maskPath(mask: Mask, w: number, h: number): Path2D {
    if (this.outline?.mask === mask) return this.outline.path
    const path = new Path2D()
    const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1
    // One segment per run of edge, so dashes flow instead of restarting.
    for (let y = 0; y <= h; y++)
      for (let x = 0; x < w; x++) {
        if (at(x, y) === at(x, y - 1)) continue
        const start = x
        while (x + 1 < w && at(x + 1, y) !== at(x + 1, y - 1)) x++
        path.moveTo(start, y)
        path.lineTo(x + 1, y)
      }
    for (let x = 0; x <= w; x++)
      for (let y = 0; y < h; y++) {
        if (at(x, y) === at(x - 1, y)) continue
        const start = y
        while (y + 1 < h && at(x, y + 1) !== at(x - 1, y + 1)) y++
        path.moveTo(x, start)
        path.lineTo(x, y + 1)
      }
    this.outline = { mask, path }
    return path
  }

  private updateGhosts(sprite: Sprite, frame: number) {
    if (this.onionKey === sprite.layers && this.onionFrame === frame) return
    this.onionKey = sprite.layers
    this.onionFrame = frame
    ;[-1, 1].forEach((offset, i) => {
      const index = frame + offset
      const inRange = index >= 0 && index < sprite.frameIds.length
      const pixels = inRange
        ? compositeFrame(sprite, index)
        : new Uint32Array(sprite.width * sprite.height)
      const ctx = toCanvas(pixels, sprite.width, sprite.height, this.ghosts[i]).getContext('2d')!
      // Warm for the past, cool for the future.
      ctx.globalCompositeOperation = 'source-atop'
      ctx.globalAlpha = 0.5
      ctx.fillStyle = i ? '#3b7dff' : '#ff4d3d'
      ctx.fillRect(0, 0, sprite.width, sprite.height)
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    })
  }

  private draw = () => {
    this.raf = 0
    const { ctx, canvas, zoom } = this
    const { sprite, frame, layer, selection } = useDoc.getState()
    const { grid, onionSkin, tiled, options, tool } = useSettings.getState()
    const { width, height } = sprite
    const dpr = canvas.width / canvas.clientWidth || 1
    const pixels = this.draft()
    toCanvas(
      compositeFrame(sprite, frame, pixels && { layer, pixels }),
      width,
      height,
      this.art,
    )

    // Snap edges to device pixels so the art stays crisp at any zoom.
    const snap = (n: number) => Math.round(n * dpr)
    const left = snap(this.panX)
    const top = snap(this.panY)
    const w = snap(this.panX + width * zoom) - left
    const h = snap(this.panY + height * zoom) - top

    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingEnabled = false
    ctx.fillStyle = this.checker
    ctx.fillRect(left, top, w, h)

    if (onionSkin) {
      this.updateGhosts(sprite, frame)
      ctx.globalAlpha = 0.35
      for (const ghost of this.ghosts) ctx.drawImage(ghost, left, top, w, h)
      ctx.globalAlpha = 1
    }
    if (tiled) {
      ctx.globalAlpha = 0.45
      for (let y = -1; y <= 1; y++)
        for (let x = -1; x <= 1; x++)
          if (x || y) ctx.drawImage(this.art, left + x * w, top + y * h, w, h)
      ctx.globalAlpha = 1
    }
    ctx.drawImage(this.art, left, top, w, h)

    const px = Math.max(1, Math.round(dpr))
    if (grid && zoom >= GRID_MIN_ZOOM) {
      ctx.fillStyle = 'rgba(28, 26, 32, 0.16)'
      for (let x = 1; x < width; x++) ctx.fillRect(left + Math.round((x * w) / width), top, px, h)
      for (let y = 1; y < height; y++) ctx.fillRect(left, top + Math.round((y * h) / height), w, px)
    }
    if (options.mirrorX || options.mirrorY) {
      ctx.fillStyle = '#ff7a59'
      if (options.mirrorX) ctx.fillRect(left + Math.round(w / 2) - px, top - 8 * dpr, 2 * px, h + 16 * dpr)
      if (options.mirrorY) ctx.fillRect(left - 8 * dpr, top + Math.round(h / 2) - px, w + 16 * dpr, 2 * px)
    }

    const mask = this.draftMask ?? this.hovering()?.mask ?? selection
    if (mask) {
      const path = this.maskPath(mask, width, height)
      const unit = width / w
      ctx.setTransform(w / width, 0, 0, h / height, left, top)
      ctx.lineWidth = 2 * px * unit
      ctx.strokeStyle = '#ffffff'
      ctx.stroke(path)
      ctx.setLineDash([5 * px * unit, 5 * px * unit])
      ctx.strokeStyle = '#1c1a20'
      ctx.stroke(path)
      ctx.setLineDash([])
      ctx.setTransform(1, 0, 0, 1, 0, 0)
    }

    if (this.hover && this.drag?.kind !== 'pan' && zoom >= 3 && BRUSHES.has(tool)) {
      const { size } = options
      const x = this.hover[0] - ((size - 1) >> 1)
      const y = this.hover[1] - ((size - 1) >> 1)
      const box = [left + (x * w) / width, top + (y * h) / height, (size * w) / width, (size * h) / height] as const
      ctx.lineWidth = 3 * px
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'
      ctx.strokeRect(...box)
      ctx.lineWidth = px
      ctx.strokeStyle = '#1c1a20'
      ctx.strokeRect(...box)
    }

    const label = this.zoomLabel()
    if (label) label.textContent = `${Math.round(zoom * 100)}%`
    const cursor = tool === 'pan' || stageKeys.space ? 'grab' : tool === 'move' ? 'move' : 'crosshair'
    if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor
  }
}

let controller: StageController | null = null
export const stage = {
  fit: () => controller?.fit(),
  zoomBy: (factor: number) => controller?.zoomBy(factor),
  redraw: () => controller?.invalidate(),
}

export function Stage() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const label = useRef<HTMLSpanElement>(null)
  const size = useDoc(d => `${d.sprite.width} by ${d.sprite.height} pixels`)
  const color = useSettings(s => toHex(s.primary))

  useEffect(() => {
    const c = new StageController(canvas.current!, () => label.current)
    controller = c
    return () => {
      c.destroy()
      controller = null
    }
  }, [])

  return (
    <div className="stage">
      <canvas
        ref={canvas}
        role="img"
        aria-label={`Drawing canvas, ${size}. Current color ${color}.`}
      />
      <div className="zoom" role="group" aria-label="Zoom">
        <button type="button" onClick={() => stage.zoomBy(1 / 1.5)} aria-label="Zoom out">
          <Minus />
        </button>
        <button type="button" onClick={stage.fit} aria-label="Fit to screen" title="Fit to screen (0)">
          <Maximize />
          <span ref={label} />
        </button>
        <button type="button" onClick={() => stage.zoomBy(1.5)} aria-label="Zoom in">
          <Plus />
        </button>
      </div>
    </div>
  )
}
