import type { Mask, Pixels } from './raster.ts'
import { contentBounds, flipX, flipY, place, rotate } from './transform.ts'

/** A block of pixels, possibly irregular, independent of any canvas. */
export interface Clip {
  readonly width: number
  readonly height: number
  readonly pixels: Pixels
  readonly mask: Mask
}

/** A clip hovering over a cel, not yet stamped down. */
export interface Floating extends Clip {
  readonly x: number
  readonly y: number
  /** The cel beneath, with the lifted pixels cut out. */
  readonly base: Pixels
}

export type TransformKind = 'flipX' | 'flipY' | 'rotateCw' | 'rotateCcw'

export function eraseMasked(pixels: Pixels, mask: Mask): Pixels {
  return pixels.map((c, i) => (mask[i] ? 0 : c))
}

export function lift(pixels: Pixels, mask: Mask, w: number, h: number): Floating | null {
  const b = contentBounds([mask], w, h)
  if (!b) return null
  const clipMask = place(mask, w, h, b.width, b.height, -b.x, -b.y)
  const clipPixels = place(pixels, w, h, b.width, b.height, -b.x, -b.y)
  return {
    x: b.x,
    y: b.y,
    width: b.width,
    height: b.height,
    mask: clipMask,
    pixels: clipPixels.map((c, i) => (clipMask[i] ? c : 0)),
    base: eraseMasked(pixels, mask),
  }
}

/** Where the floating clip covers a `w` x `h` canvas. */
export const floatingMask = (f: Floating, w: number, h: number): Mask =>
  place(f.mask, f.width, f.height, w, h, f.x, f.y)

/** The cel as it would look with the clip dropped. Empty pixels don't erase. */
export function stamp(f: Floating, w: number, h: number): Pixels {
  const over = place(f.pixels, f.width, f.height, w, h, f.x, f.y)
  return f.base.map((c, i) => over[i] || c)
}

export function transformClip<T extends Clip>(clip: T, kind: TransformKind): T {
  const { width: w, height: h, pixels, mask } = clip
  if (kind === 'flipX') return { ...clip, pixels: flipX(pixels, w, h), mask: flipX(mask, w, h) }
  if (kind === 'flipY') return { ...clip, pixels: flipY(pixels, w, h), mask: flipY(mask, w, h) }
  const cw = kind === 'rotateCw'
  return {
    ...clip,
    width: h,
    height: w,
    pixels: rotate(pixels, w, h, cw),
    mask: rotate(mask, w, h, cw),
  }
}

/** Transform in place, keeping the clip centered where it was. */
export function transformFloating(f: Floating, kind: TransformKind): Floating {
  const next = transformClip(f, kind)
  return {
    ...next,
    x: f.x + Math.trunc((f.width - next.width) / 2),
    y: f.y + Math.trunc((f.height - next.height) / 2),
  }
}
