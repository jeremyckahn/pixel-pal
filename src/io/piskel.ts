/**
 * Pixel Pal's project format is Piskel's own `.piskel` JSON (model version 2).
 * Extra keys we write (`visible`) are ignored by Piskel. The two older
 * versions Piskel can still open are readable here too.
 */
import { fromHex, pack } from '../core/color.ts'
import type { Pixels } from '../core/raster.ts'
import { MAX_SIZE, newId, type Layer, type Sprite } from '../core/sprite.ts'
import { decodeImage } from './image.ts'
import { encodePng } from './png.ts'
import { packSheet, sliceSheet } from './sheet.ts'

/** Browsers refuse very wide images, so long animations span several PNGs. */
const MAX_CHUNK_WIDTH = 8192
const PNG_PREFIX = 'data:image/png;base64,'

interface Chunk {
  /** Frame index of each cell, by column and then row. */
  layout: number[][]
  base64PNG: string
}

interface PiskelLayer {
  name: string
  opacity?: number
  frameCount: number
  chunks?: Chunk[]
  /** Early v2 files: a single horizontal strip. */
  base64PNG?: string
  /** v1 files: JSON pixel grids. */
  frames?: string[]
  /** Pixel Pal extension. */
  visible?: boolean
}

interface PiskelFile {
  modelVersion: number
  piskel: {
    name?: string
    description?: string
    fps?: number
    width: number
    height: number
    /** Each one a JSON-encoded PiskelLayer. */
    layers: string[]
    hiddenFrames?: number[]
  }
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

function dataUrlToBlob(url: string): Blob {
  const match = url.match(/^data:([^;,]*);base64,(.*)$/s)
  if (!match) throw new Error('This .piskel file has a damaged layer.')
  return new Blob([Uint8Array.from(atob(match[2]), c => c.charCodeAt(0))], { type: match[1] })
}

function serializeLayer(layer: Layer, width: number, height: number): string {
  const perChunk = Math.max(1, Math.floor(MAX_CHUNK_WIDTH / width))
  const chunks: Chunk[] = []
  for (let start = 0; start < layer.cels.length; start += perChunk) {
    const cels = layer.cels.slice(start, start + perChunk)
    const sheet = packSheet(cels, width, height, cels.length)
    chunks.push({
      layout: cels.map((_, i) => [start + i]),
      base64PNG: PNG_PREFIX + toBase64(encodePng(sheet.pixels, sheet.width, sheet.height)),
    })
  }
  const data: PiskelLayer = {
    name: layer.name,
    opacity: layer.opacity,
    frameCount: layer.cels.length,
    chunks,
  }
  if (!layer.visible) data.visible = false
  return JSON.stringify(data)
}

export function serializePiskel(sprite: Sprite): string {
  const file: PiskelFile = {
    modelVersion: 2,
    piskel: {
      name: sprite.name,
      description: sprite.description,
      fps: sprite.fps,
      height: sprite.height,
      width: sprite.width,
      layers: sprite.layers.map(l => serializeLayer(l, sprite.width, sprite.height)),
      hiddenFrames: sprite.hiddenFrameIds.map(id => sprite.frameIds.indexOf(id)),
    },
  }
  return JSON.stringify(file)
}

/** Legacy grids are indexed [x][y] and hold CSS colors or packed integers. */
type Grid = (string | number | null)[][]

function gridToPixels(grid: Grid): Pixels {
  const width = grid.length
  const height = grid[0]?.length ?? 0
  const pixels: Pixels = new Uint32Array(width * height)
  for (let x = 0; x < width; x++)
    for (let y = 0; y < height; y++) {
      const value = grid[x][y]
      if (typeof value === 'number') pixels[y * width + x] = value >>> 24 ? value : 0
      else if (value) pixels[y * width + x] = parseCssColor(value)
    }
  return pixels
}

function parseCssColor(text: string): number {
  if (text.startsWith('#')) return fromHex(text) ?? 0
  const n = text.match(/[\d.]+/g)?.map(Number)
  return /^rgb/i.test(text) && n && n.length >= 3
    ? pack(n[0], n[1], n[2], Math.round((n[3] ?? 1) * 255))
    : 0
}

async function readLayer(json: string, width: number, height: number): Promise<Layer> {
  const data = JSON.parse(json) as PiskelLayer
  let cels: Pixels[] = []
  if (data.frames) {
    cels = data.frames.map(f => gridToPixels(JSON.parse(f)))
  } else {
    const chunks = data.chunks ?? [
      {
        base64PNG: data.base64PNG ?? '',
        layout: Array.from({ length: data.frameCount }, (_, i) => [i]),
      },
    ]
    for (const { layout, base64PNG } of chunks) {
      const image = await decodeImage(dataUrlToBlob(base64PNG))
      const cells = sliceSheet(image, width, height)
      layout.forEach((column, x) =>
        column.forEach((frame, y) => {
          cels[frame] = cells[y * layout.length + x]
        }),
      )
    }
  }
  return {
    id: newId(),
    name: data.name || 'Layer',
    visible: data.visible !== false,
    opacity: Math.max(0, Math.min(1, Number(data.opacity ?? 1))),
    cels,
  }
}

export async function parsePiskel(text: string, fallbackName = 'Untitled'): Promise<Sprite> {
  let file: PiskelFile | Grid[]
  try {
    file = JSON.parse(text)
  } catch {
    throw new Error("This isn't a valid .piskel file.")
  }

  // v0 files are nothing but an array of pixel grids.
  if (Array.isArray(file)) {
    const grids = file
    file = {
      modelVersion: 1,
      piskel: {
        width: grids[0]?.length,
        height: grids[0]?.[0]?.length,
        layers: [
          JSON.stringify({
            name: 'Layer 1',
            frameCount: grids.length,
            frames: grids.map(g => JSON.stringify(g)),
          }),
        ],
      },
    }
  }

  const data = file?.piskel
  if (!data || !Array.isArray(data.layers) || data.layers.length === 0)
    throw new Error("This isn't a valid .piskel file.")
  const { width, height } = data
  const validSize = (n: number) => Number.isInteger(n) && n > 0
  if (!validSize(width) || !validSize(height)) throw new Error("This isn't a valid .piskel file.")
  if (width > MAX_SIZE || height > MAX_SIZE)
    throw new Error(`Sprites can be at most ${MAX_SIZE} × ${MAX_SIZE} pixels.`)

  const layers = await Promise.all(data.layers.map(l => readLayer(l, width, height)))
  const frameCount = layers[0].cels.length
  const intact = layers.every(
    l =>
      l.cels.length === frameCount &&
      Array.from(l.cels).every(cel => cel?.length === width * height),
  )
  if (!frameCount || !intact) throw new Error('This .piskel file has damaged or missing frames.')

  const frameIds = layers[0].cels.map(newId)
  return {
    id: newId(),
    name: data.name || fallbackName,
    description: data.description ?? '',
    width,
    height,
    fps: Math.max(0, Math.min(60, Number(data.fps ?? 12))),
    frameIds,
    hiddenFrameIds: (data.hiddenFrames ?? []).flatMap(i => frameIds[i] ?? []),
    layers,
  }
}
