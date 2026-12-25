import type { Color } from './color.ts'

export type Pixels = Uint32Array<ArrayBuffer>
export type Mask = Uint8Array<ArrayBuffer>
export type Point = readonly [x: number, y: number]
type Plot = (x: number, y: number) => void

/** Bresenham line, endpoints included. */
export function line(x0: number, y0: number, x1: number, y1: number, plot: Plot) {
  const dx = Math.abs(x1 - x0)
  const dy = -Math.abs(y1 - y0)
  const sx = x0 < x1 ? 1 : -1
  const sy = y0 < y1 ? 1 : -1
  let err = dx + dy
  for (;;) {
    plot(x0, y0)
    if (x0 === x1 && y0 === y1) return
    const e2 = 2 * err
    if (e2 >= dy) {
      err += dy
      x0 += sx
    }
    if (e2 <= dx) {
      err += dx
      y0 += sy
    }
  }
}

export function rect(x0: number, y0: number, x1: number, y1: number, filled: boolean, plot: Plot) {
  const [l, r] = x0 < x1 ? [x0, x1] : [x1, x0]
  const [t, b] = y0 < y1 ? [y0, y1] : [y1, y0]
  for (let y = t; y <= b; y++) {
    const edge = filled || y === t || y === b
    for (let x = l; x <= r; x += edge ? 1 : Math.max(1, r - l)) plot(x, y)
  }
}

/** Ellipse inscribed in a pixel rectangle (Zingl's integer algorithm). */
export function ellipse(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  filled: boolean,
  plot: Plot,
) {
  if (x0 > x1) [x0, x1] = [x1, x0]
  if (y0 > y1) [y0, y1] = [y1, y0]
  if (x0 === x1 || y0 === y1) return rect(x0, y0, x1, y1, true, plot)

  const pair = (l: number, r: number, y: number) => {
    if (filled) for (let x = l; x <= r; x++) plot(x, y)
    else {
      plot(l, y)
      plot(r, y)
    }
  }
  const height = y1 - y0
  let a = x1 - x0
  let b1 = height & 1
  let dx = 4 * (1 - a) * height * height
  let dy = 4 * (b1 + 1) * a * a
  let err = dx + dy + b1 * a * a
  let bottom = y0 + ((height + 1) >> 1)
  let top = bottom - b1
  a = 8 * a * a
  b1 = 8 * height * height
  do {
    pair(x0, x1, bottom)
    pair(x0, x1, top)
    const e2 = 2 * err
    if (e2 <= dy) {
      bottom++
      top--
      err += dy += a
    }
    if (e2 >= dx || 2 * err > dy) {
      x0++
      x1--
      err += dx += b1
    }
  } while (x0 <= x1)
  // Very flat ellipses finish early; complete their tips.
  while (bottom - top <= height) {
    pair(x0 - 1, x1 + 1, bottom++)
    pair(x0 - 1, x1 + 1, top--)
  }
}

/** Pixels matching the one at (x, y): the connected region, or everywhere. */
export function matchMask(
  pixels: Pixels,
  width: number,
  height: number,
  x: number,
  y: number,
  contiguous: boolean,
): Mask {
  const mask = new Uint8Array(width * height)
  if (x < 0 || y < 0 || x >= width || y >= height) return mask
  const target = pixels[y * width + x]
  if (!contiguous) {
    for (let i = 0; i < mask.length; i++) if (pixels[i] === target) mask[i] = 1
    return mask
  }
  const stack = [y * width + x]
  mask[stack[0]] = 1
  const visit = (i: number) => {
    if (!mask[i] && pixels[i] === target) {
      mask[i] = 1
      stack.push(i)
    }
  }
  while (stack.length) {
    const i = stack.pop()!
    const px = i % width
    if (px > 0) visit(i - 1)
    if (px < width - 1) visit(i + 1)
    if (i >= width) visit(i - width)
    if (i < width * (height - 1)) visit(i + width)
  }
  return mask
}

export function rectMask(width: number, height: number, from: Point, to: Point): Mask {
  const mask = new Uint8Array(width * height)
  rect(from[0], from[1], to[0], to[1], true, (x, y) => {
    if (x >= 0 && y >= 0 && x < width && y < height) mask[y * width + x] = 1
  })
  return mask
}

/** Even-odd filled polygon through pixel coordinates, outline included. */
export function polygonMask(width: number, height: number, points: Point[]): Mask {
  const mask = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    const xs: number[] = []
    for (let i = 0; i < points.length; i++) {
      const [ax, ay] = points[i]
      const [bx, by] = points[(i + 1) % points.length]
      if (ay <= y !== by <= y) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax))
    }
    xs.sort((p, q) => p - q)
    for (let i = 0; i + 1 < xs.length; i += 2)
      for (let x = Math.max(0, Math.ceil(xs[i])); x <= Math.min(width - 1, xs[i + 1]); x++)
        mask[y * width + x] = 1
  }
  points.forEach(([ax, ay], i) => {
    const [bx, by] = points[(i + 1) % points.length]
    line(ax, ay, bx, by, (x, y) => {
      if (x >= 0 && y >= 0 && x < width && y < height) mask[y * width + x] = 1
    })
  })
  return mask
}

/** Drops the corner of every L-shaped step so freehand lines stay 1px thin. */
export function pixelPerfect(path: Point[]): Point[] {
  const out: Point[] = []
  for (let i = 0; i < path.length; i++) {
    const prev = out.at(-1)
    const cur = path[i]
    const next = path[i + 1]
    const isCorner =
      prev &&
      next &&
      (prev[0] === cur[0] || prev[1] === cur[1]) &&
      (next[0] === cur[0] || next[1] === cur[1]) &&
      prev[0] !== next[0] &&
      prev[1] !== next[1]
    if (!isCorner) out.push(cur)
  }
  return out
}

export function uniqueColors(buffers: Iterable<Pixels>, limit = Infinity): Color[] {
  const seen = new Set<Color>()
  for (const pixels of buffers)
    for (const c of pixels) {
      if (c === 0 || seen.has(c)) continue
      seen.add(c)
      if (seen.size >= limit) return [...seen]
    }
  return [...seen]
}
