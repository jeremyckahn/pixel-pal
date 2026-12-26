import { compositeFrame, playableFrames, type Sprite } from '../core/sprite.ts'
import { parsePiskel, serializePiskel } from '../io/piskel.ts'
import { encodePng } from '../io/png.ts'
import { packSheet } from '../io/sheet.ts'
import { dropFloating, loadSprite, useDoc } from './doc.ts'
import { useSaveStatus } from './saveStatus.ts'
import { toastError, useUi } from './ui.ts'

/**
 * Embedded mode: another web app shows Pixel Pal in an iframe at
 * `index.html?embed` and owns the files. See "Embedding" in the README.
 */
export const embedded =
  typeof window !== 'undefined' &&
  window.parent !== window &&
  new URLSearchParams(window.location.search).has('embed')

/** What the host page can send. `id` comes back on the answer. */
export type HostMessage =
  | { type: 'pixel-pal:open'; id: string; name: string; piskel: string }
  | { type: 'pixel-pal:save'; id: string }

/** What Pixel Pal sends to the host page. */
export type EmbedMessage =
  | { type: 'pixel-pal:ready' }
  | { type: 'pixel-pal:opened'; id: string }
  | {
      type: 'pixel-pal:saved'
      /** Absent when the user saved from inside Pixel Pal. */
      id?: string
      piskel: string
      /** The frames side by side in one row, as PNG bytes. */
      png: Uint8Array<ArrayBuffer>
      /** Size of one frame. */
      width: number
      height: number
      /** How many frames are in `png`; skipped frames are left out. */
      frames: number
    }
  | { type: 'pixel-pal:error'; id?: string; message: string }

/** The sprite as the host last sent or received it; null while nothing is open. */
let hostCopy: Sprite | null = null
/** One request at a time, so a save can't catch a half-opened file. */
let queue: Promise<unknown> = Promise.resolve()

const updateStatus = () =>
  useSaveStatus.setState({ status: useDoc.getState().sprite === hostCopy ? 'saved' : 'unsaved' })

async function open(name: string, piskel: string) {
  // If this fails, a later save must not put the previous sprite in the new file.
  hostCopy = null
  const sprite = await parsePiskel(piskel, name)
  loadSprite(sprite)
  hostCopy = sprite
  useUi.setState({ dialog: null, panel: null, pendingImage: null })
  updateStatus()
}

function save(id?: string): EmbedMessage {
  if (!hostCopy) throw new Error('No file is open.')
  dropFloating()
  const { sprite } = useDoc.getState()
  const { width, height } = sprite
  const frames = playableFrames(sprite).map(i => compositeFrame(sprite, i))
  const sheet = packSheet(frames, width, height, frames.length)
  const message: EmbedMessage = {
    type: 'pixel-pal:saved',
    ...(id === undefined ? {} : { id }),
    piskel: serializePiskel(sprite),
    png: encodePng(sheet.pixels, sheet.width, sheet.height),
    width,
    height,
    frames: frames.length,
  }
  hostCopy = sprite
  updateStatus()
  return message
}

const errorMessage = (error: unknown, id?: string): EmbedMessage => ({
  type: 'pixel-pal:error',
  ...(id === undefined ? {} : { id }),
  message: error instanceof Error ? error.message : 'Something went wrong.',
})

/** Carry out one host message. Resolves to the answer, or null if it isn't for us. */
export function handleHostMessage(data: unknown): Promise<EmbedMessage | null> {
  const message = data as Partial<HostMessage> | null
  if (typeof message?.id !== 'string') return Promise.resolve(null)
  const { id } = message
  const run = async (): Promise<EmbedMessage | null> => {
    try {
      if (message.type === 'pixel-pal:save') return save(id)
      if (message.type !== 'pixel-pal:open') return null
      if (typeof message.piskel !== 'string') throw new Error("This isn't a valid .piskel file.")
      await open(typeof message.name === 'string' ? message.name : 'Untitled', message.piskel)
      return { type: 'pixel-pal:opened', id }
    } catch (error) {
      return errorMessage(error, id)
    }
  }
  const answer = queue.then(run)
  queue = answer
  return answer
}

const post = (message: EmbedMessage) => window.parent.postMessage(message, window.location.origin)

/** The user's own save (Ctrl S or the menu). */
export function saveToHost() {
  try {
    post(save())
  } catch (error) {
    toastError(error)
  }
}

export function startEmbed() {
  useDoc.subscribe(updateStatus)
  // The canvas stops presses from moving focus, which would leave it, and with
  // it every shortcut, in the host page: Ctrl Z would undo something over there.
  window.addEventListener('pointerdown', () => window.focus(), { capture: true })
  window.addEventListener('message', event => {
    // Only a page on the same site may read and replace the drawing.
    if (event.source !== window.parent || event.origin !== window.location.origin) return
    void handleHostMessage(event.data).then(answer => answer && post(answer))
  })
  post({ type: 'pixel-pal:ready' })
}
