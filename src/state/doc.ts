import { create } from 'zustand'
import type { Mask, Pixels } from '../core/raster.ts'
import {
  eraseMasked,
  floatingMask,
  lift,
  stamp,
  transformClip,
  transformFloating,
  type Clip,
  type Floating,
  type TransformKind,
} from '../core/selection.ts'
import * as S from '../core/sprite.ts'
import type { Sprite } from '../core/sprite.ts'
import * as T from '../core/transform.ts'
import { toast } from './ui.ts'

interface Snapshot {
  sprite: Sprite
  frame: number
  layer: number
}

interface Doc extends Snapshot {
  past: Snapshot[]
  future: Snapshot[]
  selection: Mask | null
  /** Lifted or pasted pixels being positioned; not in the sprite yet. */
  floating: Floating | null
  clipboard: Clip | null
}

const HISTORY_STEPS = 200
const HISTORY_BYTES = 256 * 1024 * 1024
const COALESCE_MS = 1000

export const useDoc = create<Doc>()(() => ({
  sprite: S.createSprite('Untitled', 32, 32),
  frame: 0,
  layer: 0,
  past: [],
  future: [],
  selection: null,
  floating: null,
  clipboard: null,
}))

const { getState: get, setState: set } = useDoc

export const activeCel = (d: Snapshot): Pixels => d.sprite.layers[d.layer].cels[d.frame]

/** Drop old steps once the pixels only history is holding on to get too big. */
function trimHistory(past: Snapshot[], current: Sprite): Snapshot[] {
  const seen = new Set<Pixels>(current.layers.flatMap(l => l.cels))
  let bytes = 0
  for (let i = past.length - 1; i >= 0; i--) {
    for (const layer of past[i].sprite.layers)
      for (const cel of layer.cels)
        if (!seen.has(cel)) {
          seen.add(cel)
          bytes += cel.byteLength
        }
    if (past.length - i > HISTORY_STEPS || bytes > HISTORY_BYTES) return past.slice(i + 1)
  }
  return past
}

let lastCommit = { key: '', at: 0 }

/**
 * Record an undoable change. Rapid commits sharing a `key` (dragging a
 * slider, typing a name) collapse into one step.
 */
export function commit(sprite: Sprite, at: Partial<Snapshot> = {}, key = '') {
  const d = get()
  if (sprite === d.sprite) return
  const now = Date.now()
  const merge = key !== '' && key === lastCommit.key && now - lastCommit.at < COALESCE_MS
  lastCommit = { key, at: now }
  const resized = sprite.width !== d.sprite.width || sprite.height !== d.sprite.height
  set({
    sprite,
    frame: at.frame ?? d.frame,
    layer: at.layer ?? d.layer,
    past: merge
      ? d.past
      : trimHistory([...d.past, { sprite: d.sprite, frame: d.frame, layer: d.layer }], sprite),
    future: [],
    ...(resized && { selection: null }),
  })
}

export const commitCel = (pixels: Pixels) => {
  const { sprite, layer, frame } = get()
  commit(S.setCel(sprite, layer, frame, pixels))
}

/** Replace the whole document, e.g. when opening a project. */
export function loadSprite(sprite: Sprite) {
  lastCommit.key = ''
  set({
    sprite,
    frame: 0,
    layer: sprite.layers.length - 1,
    past: [],
    future: [],
    selection: null,
    floating: null,
  })
}

function travel(from: 'past' | 'future', to: 'past' | 'future') {
  const d = get()
  // Undoing while pixels hover puts them back where they came from.
  if (d.floating) return set({ floating: null })
  const target = d[from].at(-1)
  if (!target) return
  lastCommit.key = ''
  const resized =
    target.sprite.width !== d.sprite.width || target.sprite.height !== d.sprite.height
  set({
    ...target,
    [from]: d[from].slice(0, -1),
    [to]: [...d[to], { sprite: d.sprite, frame: d.frame, layer: d.layer }],
    ...(resized && { selection: null }),
  })
}
export const undo = () => travel('past', 'future')
export const redo = () => {
  dropFloating()
  travel('future', 'past')
}

// --- Selection -------------------------------------------------------------

/** Stamp hovering pixels into the cel. Safe to call before any other edit. */
export function dropFloating() {
  const { floating, sprite } = get()
  if (!floating) return
  const pixels = stamp(floating, sprite.width, sprite.height)
  const mask = floatingMask(floating, sprite.width, sprite.height)
  const moved = pixels.some((c, i) => c !== activeCel(get())[i])
  set({ floating: null, selection: mask.includes(1) ? mask : null })
  if (moved) commitCel(pixels)
}

export function setSelection(mask: Mask | null) {
  dropFloating()
  set({ selection: mask?.includes(1) ? mask : null })
}

export function selectAll() {
  const { width, height } = get().sprite
  setSelection(new Uint8Array(width * height).fill(1))
}

export function invertSelection() {
  dropFloating()
  const { selection } = get()
  if (selection) setSelection(selection.map(v => 1 - v))
}

/** Make the selected pixels hover so they can be moved. */
export function liftSelection(): boolean {
  const d = get()
  if (d.floating) return true
  if (!d.selection) return false
  const floating = lift(activeCel(d), d.selection, d.sprite.width, d.sprite.height)
  set({ floating })
  return floating !== null
}

export function nudge(dx: number, dy: number) {
  if (liftSelection()) {
    const f = get().floating!
    return set({ floating: { ...f, x: f.x + dx, y: f.y + dy } })
  }
  const { width, height } = get().sprite
  commitCel(T.shift(activeCel(get()), width, height, dx, dy, false))
}

export function copy(): Clip | null {
  dropFloating()
  const d = get()
  const { width, height } = d.sprite
  const mask = d.selection ?? new Uint8Array(width * height).fill(1)
  const lifted = lift(activeCel(d), mask, width, height)
  if (!lifted) return null
  const { pixels, mask: clipMask, width: w, height: h } = lifted
  const clipboard: Clip = { pixels, mask: clipMask, width: w, height: h }
  set({ clipboard })
  return clipboard
}

export function eraseSelection() {
  if (get().floating) set({ floating: { ...get().floating!, pixels: get().floating!.pixels.map(() => 0) } })
  dropFloating()
  const d = get()
  const cel = activeCel(d)
  if (cel.some((c, i) => c && (!d.selection || d.selection[i])))
    commitCel(d.selection ? eraseMasked(cel, d.selection) : cel.map(() => 0))
}

export function paste(clip = get().clipboard) {
  if (!clip) return toast('Nothing to paste yet. Copy something first.')
  dropFloating()
  const d = get()
  // Paste over the current selection, or else in the middle.
  const { width, height } = d.sprite
  const target = (d.selection && T.contentBounds([d.selection], width, height)) ?? {
    x: 0,
    y: 0,
    width,
    height,
  }
  set({
    selection: null,
    floating: {
      ...clip,
      x: target.x + Math.trunc((target.width - clip.width) / 2),
      y: target.y + Math.trunc((target.height - clip.height) / 2),
      base: activeCel(d),
    },
  })
}

// --- Navigation ------------------------------------------------------------

export function goToFrame(index: number) {
  dropFloating()
  const n = get().sprite.frameIds.length
  set({ frame: ((index % n) + n) % n })
}

export function goToLayer(index: number) {
  dropFloating()
  set({ layer: index })
}

// --- Structure -------------------------------------------------------------

export function addFrame(duplicate = false) {
  dropFloating()
  const { sprite, frame } = get()
  commit(S.insertFrame(sprite, frame + 1, duplicate ? frame : undefined), { frame: frame + 1 })
}

export function deleteFrame() {
  dropFloating()
  const { sprite, frame } = get()
  if (sprite.frameIds.length === 1) return
  commit(S.removeFrame(sprite, frame), { frame: Math.min(frame, sprite.frameIds.length - 2) })
}

export function moveFrame(from: number, to: number) {
  dropFloating()
  const { sprite } = get()
  if (to < 0 || to >= sprite.frameIds.length || from === to) return
  commit(S.moveFrame(sprite, from, to), { frame: to })
}

export function toggleFrameHidden(index: number) {
  dropFloating()
  commit(S.toggleFrameHidden(get().sprite, index))
}

export function addLayer(duplicate = false) {
  dropFloating()
  const { sprite, layer } = get()
  const { width, height, layers } = sprite
  const added = duplicate
    ? { ...layers[layer], id: S.newId(), name: `${layers[layer].name} copy` }
    : S.createLayer(
        `Layer ${layers.length + 1}`,
        sprite.frameIds.map(() => S.emptyCel(width, height)),
      )
  commit(S.insertLayer(sprite, layer + 1, added), { layer: layer + 1 })
}

export function deleteLayer() {
  dropFloating()
  const { sprite, layer } = get()
  if (sprite.layers.length === 1) return
  commit(S.removeLayer(sprite, layer), { layer: Math.max(0, layer - 1) })
}

export function moveLayer(delta: 1 | -1) {
  dropFloating()
  const { sprite, layer } = get()
  const to = layer + delta
  if (to < 0 || to >= sprite.layers.length) return
  commit({ ...sprite, layers: S.moveItem(sprite.layers, layer, to) }, { layer: to })
}

export function mergeDown() {
  dropFloating()
  const { sprite, layer } = get()
  if (layer > 0) commit(S.mergeDown(sprite, layer), { layer: layer - 1 })
}

export function updateLayer(index: number, patch: Partial<Omit<S.Layer, 'id' | 'cels'>>) {
  dropFloating()
  const { sprite } = get()
  commit(S.updateLayer(sprite, index, patch), {}, `layer:${index}:${Object.keys(patch).join()}`)
}

export function updateSprite(patch: Partial<Pick<Sprite, 'name' | 'fps' | 'description'>>) {
  commit({ ...get().sprite, ...patch }, {}, `sprite:${Object.keys(patch).join()}`)
}

// --- Transforms ------------------------------------------------------------

/** Transforms the selection if there is one, else this cel or every cel. */
export function transform(kind: TransformKind, everywhere: boolean) {
  if (!everywhere && liftSelection())
    return set({ floating: transformFloating(get().floating!, kind) })
  dropFloating()
  const { sprite } = get()
  const { width, height } = sprite
  const apply = (pixels: Pixels) =>
    transformClip({ width, height, pixels, mask: new Uint8Array(width * height) }, kind)
  if (everywhere) {
    const turned = kind === 'rotateCw' || kind === 'rotateCcw'
    commit(
      S.mapCels(
        sprite,
        cel => apply(cel).pixels,
        turned ? height : width,
        turned ? width : height,
      ),
    )
  } else {
    const r = apply(activeCel(get()))
    const dx = Math.trunc((width - r.width) / 2)
    const dy = Math.trunc((height - r.height) / 2)
    commitCel(T.place(r.pixels, r.width, r.height, width, height, dx, dy))
  }
}

export function center(everywhere: boolean) {
  dropFloating()
  const { sprite } = get()
  const { width: w, height: h } = sprite
  const cels = everywhere ? sprite.layers.flatMap(l => l.cels) : [activeCel(get())]
  const b = T.contentBounds(cels, w, h)
  if (!b) return
  const dx = Math.floor((w - b.width) / 2) - b.x
  const dy = Math.floor((h - b.height) / 2) - b.y
  if (!dx && !dy) return
  const apply = (cel: Pixels) => T.shift(cel, w, h, dx, dy, false)
  if (everywhere) commit(S.mapCels(sprite, apply))
  else commitCel(apply(activeCel(get())))
}

/** Crop the canvas to the selection, or to the artwork if nothing is selected. */
export function crop() {
  dropFloating()
  const { sprite, selection } = get()
  const { width: w, height: h } = sprite
  const b = T.contentBounds(selection ? [selection] : sprite.layers.flatMap(l => l.cels), w, h)
  if (!b) return toast('There is nothing to crop to yet.')
  if (b.width === w && b.height === h) return toast('Already as tight as it gets.')
  commit(
    S.mapCels(sprite, cel => T.place(cel, w, h, b.width, b.height, -b.x, -b.y), b.width, b.height),
  )
}

/** `anchor` is 0, 0.5 or 1 per axis; null scales the artwork instead. */
export function resize(width: number, height: number, anchor: readonly [number, number] | null) {
  dropFloating()
  const { sprite } = get()
  const { width: w, height: h } = sprite
  if (width === w && height === h) return
  const dx = Math.floor((width - w) * (anchor?.[0] ?? 0))
  const dy = Math.floor((height - h) * (anchor?.[1] ?? 0))
  commit(
    S.mapCels(
      sprite,
      cel =>
        anchor ? T.place(cel, w, h, width, height, dx, dy) : T.scale(cel, w, h, width, height),
      width,
      height,
    ),
  )
}
