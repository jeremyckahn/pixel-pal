import type { SavedSprite, SaveHandler, SpriteFile } from '../api.ts'
import {
  compositeFrame,
  createSprite,
  MAX_SIZE,
  playableFrames,
  spriteFromCels,
  type Sprite,
} from '../core/sprite.ts'
import { decodeImage } from '../io/image.ts'
import { parsePiskel, serializePiskel } from '../io/piskel.ts'
import { encodePng } from '../io/png.ts'
import { packSheet } from '../io/sheet.ts'
import { dropFloating, loadSprite, useDoc } from './doc.ts'
import { setKeeper } from './keeper.ts'
import { useSaveStatus } from './saveStatus.ts'
import { toastError, useUi } from './ui.ts'

/**
 * Editing one file for another app, which keeps the files. Used by the React
 * component (`index.tsx`) and by the page in an iframe (`embed.ts`).
 */

/** The sprite as the host last sent or received it; null while no file is open. */
let hostCopy: Sprite | null = null
/** One request at a time, so a save can't catch a half-opened file. */
let queue: Promise<unknown> = Promise.resolve()
let handler: SaveHandler | null = null

function enqueue<T>(run: () => T | Promise<T>): Promise<T> {
  const result = queue.then(run)
  queue = result.catch(() => {})
  return result
}

const updateStatus = () =>
  useSaveStatus.setState({ status: useDoc.getState().sprite === hostCopy ? 'saved' : 'unsaved' })

/** Hand the files to the host. Call once, before anything renders. */
export function startSession() {
  setKeeper({
    saveLabel: 'Save',
    savedLabel: 'Saved',
    save: () => void save().catch(toastError),
    openNew: async sprite => loadSprite(sprite),
  })
  useDoc.subscribe(updateStatus)
}

/** Who receives saves. Returns a function that stops them. */
export function connect(onSave: SaveHandler): () => void {
  if (handler) throw new Error('There can only be one Pixel Pal on a page.')
  handler = onSave
  return () => {
    handler = null
  }
}

async function read(file: SpriteFile): Promise<Sprite> {
  if ('piskel' in file) return parsePiskel(file.piskel, file.name)
  const { width, height, pixels } = await decodeImage(new Blob([new Uint8Array(file.image)]))
  if (width > MAX_SIZE || height > MAX_SIZE)
    throw new Error(`Sprites can be at most ${MAX_SIZE} × ${MAX_SIZE} pixels.`)
  return spriteFromCels(file.name, width, height, [pixels])
}

const show = (sprite: Sprite, isFile: boolean) => {
  loadSprite(sprite)
  hostCopy = isFile ? sprite : null
  useUi.setState({ dialog: null, panel: null, pendingImage: null })
  updateStatus()
}

export const open = (file: SpriteFile): Promise<void> =>
  enqueue(async () => {
    // If this fails, a later save must not put the previous sprite in the new file.
    hostCopy = null
    updateStatus()
    show(await read(file), true)
  })

/** Put the file away. Unsaved changes are lost. */
export const close = (): Promise<void> =>
  enqueue(() => show(createSprite('Untitled', 32, 32), false))

/** Pass the sprite to `receive`; it counts as saved once that succeeds. */
async function handOver(receive: SaveHandler): Promise<SavedSprite> {
  if (!hostCopy) throw new Error('No file is open.')
  dropFloating()
  const { sprite } = useDoc.getState()
  const { width, height } = sprite
  const frames = playableFrames(sprite).map(i => compositeFrame(sprite, i))
  const sheet = packSheet(frames, width, height, frames.length)
  const saved: SavedSprite = {
    piskel: serializePiskel(sprite),
    png: encodePng(sheet.pixels, sheet.width, sheet.height),
    width,
    height,
    frames: frames.length,
  }
  await receive(saved)
  hostCopy = sprite
  updateStatus()
  return saved
}

/** What the user's own save does too. Rejects if the host can't take the sprite. */
export const save = (): Promise<SavedSprite> =>
  enqueue(() => {
    if (!handler) throw new Error('Pixel Pal is not on the page, so nothing can be saved.')
    return handOver(handler)
  })

/** The sprite, for a host that asked for it and needs no `onSave` call. */
export const take = (): Promise<SavedSprite> => enqueue(() => handOver(() => {}))

export const hasUnsavedChanges = () =>
  hostCopy !== null && useDoc.getState().sprite !== hostCopy

/** Runs `listener` whenever `hasUnsavedChanges` may have changed. */
export function subscribe(listener: () => void): () => void {
  const stops = [useDoc.subscribe(listener), useSaveStatus.subscribe(listener)]
  return () => stops.forEach(stop => stop())
}
