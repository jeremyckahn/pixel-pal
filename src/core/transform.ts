import type { Mask, Pixels } from './raster.ts'

/** Any flat, row-major grid: pixels and selection masks transform alike. */
type Grid = Pixels | Mask

export interface Bounds {
  x: number
  y: number
  width: number
  height: number
}

const alloc = <T extends Grid>(like: T, size: number): T =>
  (like instanceof Uint32Array ? new Uint32Array(size) : new Uint8Array(size)) as T

function remap<T extends Grid>(
  src: T,
  width: number,
  height: number,
  source: (x: number, y: number) => number,
): T {
  const out = alloc(src, width * height)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) out[y * width + x] = src[source(x, y)]
  return out
}

export const flipX = <T extends Grid>(src: T, w: number, h: number): T =>
  remap(src, w, h, (x, y) => y * w + (w - 1 - x))

export const flipY = <T extends Grid>(src: T, w: number, h: number): T =>
  remap(src, w, h, (x, y) => (h - 1 - y) * w + x)

/** Quarter turn. The result is `h` wide and `w` tall. */
export const rotate = <T extends Grid>(src: T, w: number, h: number, clockwise: boolean): T =>
  remap(src, h, w, (x, y) => (clockwise ? (h - 1 - x) * w + y : x * w + (w - 1 - y)))

export const scale = <T extends Grid>(src: T, w: number, h: number, nw: number, nh: number): T =>
  remap(src, nw, nh, (x, y) => Math.floor((y * h) / nh) * w + Math.floor((x * w) / nw))

/** Copy into a new canvas size with the old origin at (dx, dy). */
export function place<T extends Grid>(
  src: T,
  w: number,
  h: number,
  nw: number,
  nh: number,
  dx: number,
  dy: number,
): T {
  const out = alloc(src, nw * nh)
  const x0 = Math.max(0, -dx)
  const x1 = Math.min(w, nw - dx)
  if (x1 <= x0) return out
  for (let y = Math.max(0, -dy); y < Math.min(h, nh - dy); y++)
    out.set(src.subarray(y * w + x0, y * w + x1), (y + dy) * nw + dx + x0)
  return out
}

export function shift<T extends Grid>(
  src: T,
  w: number,
  h: number,
  dx: number,
  dy: number,
  wrap: boolean,
): T {
  if (!wrap) return place(src, w, h, w, h, dx, dy)
  const mod = (n: number, m: number) => ((n % m) + m) % m
  return remap(src, w, h, (x, y) => mod(y - dy, h) * w + mod(x - dx, w))
}

/** Tightest box around non-zero cells across all grids, or null if all empty. */
export function contentBounds(grids: Iterable<Grid>, w: number, h: number): Bounds | null {
  let [l, t, r, b] = [w, h, -1, -1]
  for (const grid of grids)
    for (let i = 0; i < w * h; i++) {
      if (!grid[i]) continue
      const x = i % w
      const y = (i - x) / w
      if (x < l) l = x
      if (x > r) r = x
      if (y < t) t = y
      if (y > b) b = y
    }
  return r < 0 ? null : { x: l, y: t, width: r - l + 1, height: b - t + 1 }
}
