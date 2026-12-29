import type { SavedSprite } from '../api.ts'
import { connect, open, startSession, take } from './session.ts'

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
  /** `id` is absent when the user saved from inside Pixel Pal. */
  | ({ type: 'pixel-pal:saved'; id?: string } & SavedSprite)
  | { type: 'pixel-pal:error'; id?: string; message: string }

/** Carry out one host message. Resolves to the answer, or null if it isn't for us. */
export async function handleHostMessage(data: unknown): Promise<EmbedMessage | null> {
  const message = data as Partial<HostMessage> | null
  if (typeof message?.id !== 'string') return null
  const { id } = message
  try {
    if (message.type === 'pixel-pal:save') return { type: 'pixel-pal:saved', id, ...(await take()) }
    if (message.type !== 'pixel-pal:open') return null
    if (typeof message.piskel !== 'string') throw new Error("This isn't a valid .piskel file.")
    const name = typeof message.name === 'string' ? message.name : 'Untitled'
    await open({ name, piskel: message.piskel })
    return { type: 'pixel-pal:opened', id }
  } catch (error) {
    return {
      type: 'pixel-pal:error',
      id,
      message: error instanceof Error ? error.message : 'Something went wrong.',
    }
  }
}

const post = (message: EmbedMessage) => window.parent.postMessage(message, window.location.origin)

export function startEmbed() {
  startSession()
  // The user's own save (Ctrl S or the menu).
  connect(saved => post({ type: 'pixel-pal:saved', ...saved }))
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
