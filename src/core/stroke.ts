import { blend, lighten, type Color } from './color.ts'
import {
  ellipse,
  line,
  matchMask,
  pixelPerfect,
  rect,
  type Mask,
  type Pixels,
  type Point,
} from './raster.ts'

export type PaintTool = 'pen' | 'eraser' | 'line' | 'rect' | 'ellipse' | 'fill' | 'shade' | 'dither'

export interface StrokeOptions {
  tool: PaintTool
  color: Color
  /** Second dither color. */
  altColor: Color
  size: number
  filled: boolean
  contiguous: boolean
  pixelPerfect: boolean
  /** Snap lines to 45 degrees and shapes to 1:1. */
  constrain: boolean
  darken: boolean
  mirrorX: boolean
  mirrorY: boolean
  /** Restricts painting to a selection. */
  mask: Mask | null
}

const SHAPES: ReadonlySet<PaintTool> = new Set(['line', 'rect', 'ellipse'])
const SHADE_STEP = 0.06

function constrainPoint([ax, ay]: Point, [bx, by]: Point, isLine: boolean): Point {
  const dx = bx - ax
  const dy = by - ay
  const reach = Math.max(Math.abs(dx), Math.abs(dy))
  if (isLine) {
    if (Math.abs(dy) * 2 < Math.abs(dx)) return [bx, ay]
    if (Math.abs(dx) * 2 < Math.abs(dy)) return [ax, by]
  }
  return [ax + (dx < 0 ? -reach : reach), ay + (dy < 0 ? -reach : reach)]
}

/**
 * One press-drag-release of a painting tool. Each painted pixel is computed
 * from the untouched original, so passing over a pixel twice in one stroke
 * never compounds shading or translucency.
 */
export class Stroke {
  readonly pixels: Pixels
  private readonly base: Pixels
  private readonly width: number
  private readonly height: number
  private readonly options: StrokeOptions
  private readonly path: Point[]

  constructor(base: Pixels, width: number, height: number, options: StrokeOptions, start: Point) {
    this.base = base
    this.width = width
    this.height = height
    this.options = options
    this.pixels = base.slice()
    this.path = [start]
    if (options.tool === 'fill') this.fill(start)
    else this.stampMirrored(...start)
  }

  get changed() {
    return this.pixels.some((c, i) => c !== this.base[i])
  }

  move(to: Point) {
    const { tool, constrain, filled } = this.options
    if (tool === 'fill') return
    const from = this.path.at(-1)!
    if (from[0] === to[0] && from[1] === to[1]) return

    if (SHAPES.has(tool)) {
      const start = this.path[0]
      const [x, y] = constrain ? constrainPoint(start, to, tool === 'line') : to
      this.path[1] = to
      this.pixels.set(this.base)
      if (tool === 'line') line(...start, x, y, this.stampMirrored)
      else (tool === 'rect' ? rect : ellipse)(...start, x, y, filled, this.stampMirrored)
      return
    }

    const thin = this.options.pixelPerfect && this.options.size === 1
    line(...from, ...to, (x, y) => {
      if (x === from[0] && y === from[1]) return
      this.path.push([x, y])
      if (!thin) this.stampMirrored(x, y)
    })
    if (thin) {
      this.pixels.set(this.base)
      for (const p of pixelPerfect(this.path)) this.stampMirrored(...p)
    }
  }

  private fill([x, y]: Point) {
    const region = matchMask(this.base, this.width, this.height, x, y, this.options.contiguous)
    for (let i = 0; i < region.length; i++)
      if (region[i]) this.paint(i % this.width, Math.floor(i / this.width))
  }

  private stampMirrored = (x: number, y: number) => {
    const { mirrorX, mirrorY, size } = this.options
    // Reflect the brush's footprint, not its center, so even sizes line up.
    const left = x - ((size - 1) >> 1)
    const top = y - ((size - 1) >> 1)
    const farLeft = this.width - left - size
    const farTop = this.height - top - size
    this.stampBrush(left, top)
    if (mirrorX) this.stampBrush(farLeft, top)
    if (mirrorY) this.stampBrush(left, farTop)
    if (mirrorX && mirrorY) this.stampBrush(farLeft, farTop)
  }

  private stampBrush(left: number, top: number) {
    const { size } = this.options
    for (let y = top; y < top + size; y++) for (let x = left; x < left + size; x++) this.paint(x, y)
  }

  private paint(x: number, y: number) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return
    const i = y * this.width + x
    const { mask, tool, color, altColor, darken } = this.options
    if (mask && !mask[i]) return
    const old = this.base[i]
    if (tool === 'eraser') this.pixels[i] = 0
    else if (tool === 'shade') this.pixels[i] = lighten(old, darken ? -SHADE_STEP : SHADE_STEP)
    else {
      const c = tool === 'dither' && (x + y) & 1 ? altColor : color
      this.pixels[i] = c === 0 ? 0 : blend(old, c)
    }
  }
}
