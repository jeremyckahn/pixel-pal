import { applyPalette, GIFEncoder, quantize } from 'gifenc'
import { decompressFrames, parseGIF } from 'gifuct-js'
import { pack, unpack } from '../core/color.ts'
import { uniqueColors, type Pixels } from '../core/raster.ts'

export interface GifOptions {
  width: number
  height: number
  fps: number
  loop: boolean
}

/** GIF has 1-bit alpha: half-transparent and up counts as solid. */
const isSolid = (c: number) => c >>> 24 >= 128

export function encodeGif(frames: readonly Pixels[], options: GifOptions): Uint8Array<ArrayBuffer> {
  const { width, height, fps, loop } = options
  const gif = GIFEncoder()
  const delay = Math.max(20, 1000 / Math.max(fps, 0.1))
  for (const frame of frames) {
    const solid = frame.map(c => (isSolid(c) ? (c | 0xff000000) >>> 0 : 0))
    const exact = uniqueColors([solid], 256)
    let palette: number[][]
    let indexed: Uint8Array
    // Index 0 is always the transparent slot.
    if (exact.length < 256) {
      const lookup = new Map(exact.map((c, i) => [c, i + 1]))
      palette = exact.map(c => unpack(c).slice(0, 3))
      indexed = Uint8Array.from(solid, c => lookup.get(c) ?? 0)
    } else {
      const bytes = new Uint8Array(solid.buffer)
      palette = quantize(bytes, 255)
      indexed = applyPalette(bytes, palette).map((n, i) => (solid[i] ? n + 1 : 0))
    }
    gif.writeFrame(indexed, width, height, {
      palette: [[0, 0, 0], ...palette],
      delay,
      repeat: loop ? 0 : -1,
      transparent: true,
      transparentIndex: 0,
      dispose: 2,
    })
  }
  gif.finish()
  return gif.bytes()
}

export interface DecodedGif {
  width: number
  height: number
  fps: number
  frames: Pixels[]
}

export function decodeGif(buffer: ArrayBuffer): DecodedGif {
  const gif = parseGIF(buffer)
  const { width, height } = gif.lsd
  const parts = decompressFrames(gif, true)
  if (!parts.length) throw new Error('That GIF has no frames.')
  let canvas: Pixels = new Uint32Array(width * height)
  const frames = parts.map(({ dims, patch, disposalType }) => {
    const before = canvas.slice()
    const put = (value: (i: number) => number | null) => {
      for (let y = 0; y < dims.height; y++)
        for (let x = 0; x < dims.width; x++) {
          const cx = x + dims.left
          const cy = y + dims.top
          const c = value(y * dims.width + x)
          if (c !== null && cx < width && cy < height) canvas[cy * width + cx] = c
        }
    }
    put(i => (patch[i * 4 + 3] ? pack(patch[i * 4], patch[i * 4 + 1], patch[i * 4 + 2]) : null))
    const frame = canvas.slice()
    if (disposalType === 2) put(() => 0)
    else if (disposalType === 3) canvas = before
    return frame
  })
  const average = parts.reduce((sum, p) => sum + (p.delay || 100), 0) / parts.length
  return { width, height, frames, fps: Math.max(1, Math.min(60, Math.round(1000 / average))) }
}
