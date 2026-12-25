import type { Pixels } from '../core/raster.ts'
import { place } from '../core/transform.ts'
import type { Image } from './png.ts'

/** Lay frames out left to right, top to bottom. */
export function packSheet(
  frames: readonly Pixels[],
  width: number,
  height: number,
  columns: number,
): Image {
  const rows = Math.ceil(frames.length / columns)
  const sheet: Image = {
    width: width * columns,
    height: height * rows,
    pixels: new Uint32Array(width * columns * height * rows),
  }
  frames.forEach((frame, i) => {
    const left = (i % columns) * width
    const top = Math.floor(i / columns) * height
    for (let y = 0; y < height; y++)
      sheet.pixels.set(frame.subarray(y * width, (y + 1) * width), (top + y) * sheet.width + left)
  })
  return sheet
}

/** Cut a sheet into whole cells, dropping any partial ones at the edges. */
export function sliceSheet(sheet: Image, width: number, height: number): Pixels[] {
  const frames: Pixels[] = []
  for (let y = 0; y + height <= sheet.height; y += height)
    for (let x = 0; x + width <= sheet.width; x += width)
      frames.push(place(sheet.pixels, sheet.width, sheet.height, width, height, -x, -y))
  return frames
}
