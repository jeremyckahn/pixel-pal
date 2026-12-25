import { blend } from './color.ts'
import type { Pixels } from './raster.ts'

/** Same ceiling as Piskel, so any .piskel file fits. */
export const MAX_SIZE = 1024
export const MAX_FPS = 60

export interface Layer {
  readonly id: string
  readonly name: string
  readonly visible: boolean
  readonly opacity: number
  /** One pixel buffer per frame. Never mutated once in a sprite. */
  readonly cels: readonly Pixels[]
}

/**
 * Sprites are immutable: every edit makes a new object that shares unchanged
 * cels with the old one, which keeps undo history cheap and lets the UI
 * detect changes by reference.
 */
export interface Sprite {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly width: number
  readonly height: number
  readonly fps: number
  /** Stable identity for each frame, parallel to every layer's `cels`. */
  readonly frameIds: readonly string[]
  /** Frames skipped by playback and export, as in Piskel. */
  readonly hiddenFrameIds: readonly string[]
  /** Bottom to top. */
  readonly layers: readonly Layer[]
}

export const newId = () => crypto.randomUUID()

export const emptyCel = (width: number, height: number): Pixels => new Uint32Array(width * height)

export function createLayer(name: string, cels: readonly Pixels[]): Layer {
  return { id: newId(), name, visible: true, opacity: 1, cels }
}

export function spriteFromCels(
  name: string,
  width: number,
  height: number,
  cels: readonly Pixels[],
  fps = 12,
): Sprite {
  return {
    id: newId(),
    name,
    description: '',
    width,
    height,
    fps,
    frameIds: cels.map(newId),
    hiddenFrameIds: [],
    layers: [createLayer('Layer 1', cels)],
  }
}

export const createSprite = (name: string, width: number, height: number) =>
  spriteFromCels(name, width, height, [emptyCel(width, height)])

const insertAt = <T>(list: readonly T[], index: number, item: T) => list.toSpliced(index, 0, item)

export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  return list.toSpliced(from, 1).toSpliced(to, 0, list[from])
}

const mapLayers = (sprite: Sprite, fn: (layer: Layer, index: number) => Layer): Sprite => ({
  ...sprite,
  layers: sprite.layers.map(fn),
})

export const setCel = (sprite: Sprite, layer: number, frame: number, pixels: Pixels): Sprite =>
  mapLayers(sprite, (l, i) => (i === layer ? { ...l, cels: l.cels.with(frame, pixels) } : l))

/** Rewrite every cel, optionally changing the canvas size. */
export const mapCels = (
  sprite: Sprite,
  fn: (pixels: Pixels) => Pixels,
  width = sprite.width,
  height = sprite.height,
): Sprite => ({
  ...mapLayers(sprite, l => ({ ...l, cels: l.cels.map(fn) })),
  width,
  height,
})

export const updateLayer = (sprite: Sprite, index: number, patch: Partial<Layer>): Sprite =>
  mapLayers(sprite, (l, i) => (i === index ? { ...l, ...patch } : l))

/** Insert a frame at `index`: blank, or copied from `copyOf`. */
export const insertFrame = (sprite: Sprite, index: number, copyOf?: number): Sprite => ({
  ...mapLayers(sprite, l => ({
    ...l,
    cels: insertAt(
      l.cels,
      index,
      copyOf === undefined ? emptyCel(sprite.width, sprite.height) : l.cels[copyOf],
    ),
  })),
  frameIds: insertAt(sprite.frameIds, index, newId()),
})

export const removeFrame = (sprite: Sprite, index: number): Sprite => ({
  ...mapLayers(sprite, l => ({ ...l, cels: l.cels.toSpliced(index, 1) })),
  frameIds: sprite.frameIds.toSpliced(index, 1),
  hiddenFrameIds: sprite.hiddenFrameIds.filter(id => id !== sprite.frameIds[index]),
})

export const isFrameHidden = (sprite: Sprite, index: number) =>
  sprite.hiddenFrameIds.includes(sprite.frameIds[index])

export const toggleFrameHidden = (sprite: Sprite, index: number): Sprite => {
  const id = sprite.frameIds[index]
  return {
    ...sprite,
    hiddenFrameIds: sprite.hiddenFrameIds.includes(id)
      ? sprite.hiddenFrameIds.filter(h => h !== id)
      : [...sprite.hiddenFrameIds, id],
  }
}

/** Indices of frames that play and export; all of them if every one is hidden. */
export function playableFrames(sprite: Sprite): number[] {
  const all = sprite.frameIds.map((_, i) => i)
  const shown = all.filter(i => !isFrameHidden(sprite, i))
  return shown.length ? shown : all
}

export const moveFrame = (sprite: Sprite, from: number, to: number): Sprite => ({
  ...mapLayers(sprite, l => ({ ...l, cels: moveItem(l.cels, from, to) })),
  frameIds: moveItem(sprite.frameIds, from, to),
})

export const insertLayer = (sprite: Sprite, index: number, layer: Layer): Sprite => ({
  ...sprite,
  layers: insertAt(sprite.layers, index, layer),
})

export const removeLayer = (sprite: Sprite, index: number): Sprite => ({
  ...sprite,
  layers: sprite.layers.toSpliced(index, 1),
})

/** Flatten layer `index` onto the one beneath, baking in its opacity. */
export function mergeDown(sprite: Sprite, index: number): Sprite {
  const upper = sprite.layers[index]
  const lower = sprite.layers[index - 1]
  const bake = (cel: Pixels, opacity: number) => cel.map(c => blend(0, c, opacity))
  const cels = lower.cels.map((cel, f) => {
    const out = lower.opacity < 1 ? bake(cel, lower.opacity) : cel.slice()
    if (upper.visible) compositeOnto(out, upper.cels[f], upper.opacity)
    return out
  })
  return removeLayer(updateLayer(sprite, index - 1, { cels, opacity: 1 }), index)
}

function compositeOnto(out: Pixels, cel: Pixels, opacity: number) {
  for (let i = 0; i < cel.length; i++) {
    const c = cel[i]
    if (c !== 0) out[i] = opacity === 1 && c >>> 24 === 255 ? c : blend(out[i], c, opacity)
  }
}

/** Flatten visible layers. `draft` stands in for one layer's cel mid-edit. */
export function compositeFrame(
  sprite: Sprite,
  frame: number,
  draft?: { layer: number; pixels: Pixels },
): Pixels {
  const out = emptyCel(sprite.width, sprite.height)
  sprite.layers.forEach((layer, i) => {
    if (!layer.visible || layer.opacity === 0) return
    compositeOnto(out, draft?.layer === i ? draft.pixels : layer.cels[frame], layer.opacity)
  })
  return out
}
