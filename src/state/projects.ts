import { openDB, type DBSchema } from 'idb'
import { fromHex } from '../core/color.ts'
import { PAL_COLORS, PAL_FRAMES } from '../core/sample.ts'
import {
  compositeFrame,
  createSprite,
  newId,
  playableFrames,
  spriteFromCels,
  type Sprite,
} from '../core/sprite.ts'
import { encodePng } from '../io/png.ts'
import { loadSprite, useDoc } from './doc.ts'
import { downloadPiskel } from './files.ts'
import { setKeeper } from './keeper.ts'
import { useSaveStatus } from './saveStatus.ts'
import { toast } from './ui.ts'

export interface ProjectInfo {
  id: string
  name: string
  width: number
  height: number
  frames: number
  updatedAt: number
  thumbnail: Blob
}

interface Schema extends DBSchema {
  /** Listing info lives apart so the gallery needn't load every pixel. */
  info: { key: string; value: ProjectInfo }
  sprites: { key: string; value: Sprite }
}

const LAST_KEY = 'pixel-pal:last-project'
const SAVE_DELAY = 500

let connection: ReturnType<typeof openDB<Schema>> | undefined
const db = () =>
  (connection ??= openDB<Schema>('pixel-pal', 1, {
    upgrade(database) {
      database.createObjectStore('info', { keyPath: 'id' })
      database.createObjectStore('sprites', { keyPath: 'id' })
    },
  }))

/** The sprite as last written (or loaded), to tell whether there is work to do. */
let saved: Sprite | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let queue: Promise<void> = Promise.resolve()

async function write(sprite: Sprite) {
  const first = playableFrames(sprite)[0]
  const png = encodePng(compositeFrame(sprite, first), sprite.width, sprite.height)
  const tx = (await db()).transaction(['info', 'sprites'], 'readwrite')
  await Promise.all([
    tx.objectStore('sprites').put(sprite),
    tx.objectStore('info').put({
      id: sprite.id,
      name: sprite.name,
      width: sprite.width,
      height: sprite.height,
      frames: sprite.frameIds.length,
      updatedAt: Date.now(),
      thumbnail: new Blob([png], { type: 'image/png' }),
    }),
    tx.done,
  ])
  remember(sprite.id)
}

function remember(id: string) {
  try {
    localStorage.setItem(LAST_KEY, id)
  } catch {
    // Storage can be blocked; reopening the last project is a nicety.
  }
}

/** Write unsaved changes now. Resolves once everything is on disk. */
export function flush(): Promise<void> {
  clearTimeout(timer)
  const { sprite } = useDoc.getState()
  if (sprite !== saved) {
    const previous = saved
    saved = sprite
    queue = queue
      .then(() => write(sprite))
      .then(() => useSaveStatus.setState({ status: saved === useDoc.getState().sprite ? 'saved' : 'saving' }))
      .catch(error => {
        console.error(error)
        if (saved === sprite) saved = previous
        if (useSaveStatus.getState().status !== 'failed')
          toast("Couldn't save to this device. Export your work to keep it.")
        useSaveStatus.setState({ status: 'failed' })
      })
  }
  return queue
}

/** Load a sprite that is new to this device; `store` it straight away. */
export async function openNew(sprite: Sprite, store = true) {
  await flush()
  loadSprite(sprite)
  // An untouched blank canvas isn't worth a slot in the gallery.
  saved = store ? null : sprite
  await flush()
}

export async function openProject(id: string) {
  await flush()
  const sprite = await (await db()).get('sprites', id)
  if (!sprite) throw new Error('That project is no longer on this device.')
  saved = sprite
  loadSprite(sprite)
  remember(id)
}

export async function listProjects(): Promise<ProjectInfo[]> {
  await flush()
  const all = await (await db()).getAll('info')
  return all.sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function duplicateProject(id: string) {
  const sprite = await (await db()).get('sprites', id)
  if (!sprite) return
  const last = localStorage.getItem(LAST_KEY)
  await write({ ...sprite, id: newId(), name: `${sprite.name} copy` })
  if (last) remember(last)
}

export async function deleteProject(id: string) {
  await flush()
  const tx = (await db()).transaction(['info', 'sprites'], 'readwrite')
  await Promise.all([
    tx.objectStore('info').delete(id),
    tx.objectStore('sprites').delete(id),
    tx.done,
  ])
  if (useDoc.getState().sprite.id === id) await openNew(createSprite('Untitled', 32, 32), false)
}

export function exampleSprite(): Sprite {
  const cels = PAL_FRAMES.map(rows =>
    Uint32Array.from(rows.join(''), c => (c === '.' ? 0 : fromHex(PAL_COLORS[c])!)),
  )
  return spriteFromCels('Pal', 16, 16, cels, 6)
}

/** Reopen the last project and start autosaving. */
export async function startProjects() {
  setKeeper({
    saveLabel: 'Save as .piskel',
    savedLabel: 'Saved on this device',
    save: downloadPiskel,
    openNew,
  })
  saved = useDoc.getState().sprite
  try {
    const last = localStorage.getItem(LAST_KEY)
    if (last) await openProject(last)
  } catch (error) {
    console.warn('Could not reopen the last project', error)
  }

  useDoc.subscribe((doc, previous) => {
    if (doc.sprite === previous.sprite || doc.sprite === saved) return
    if (useSaveStatus.getState().status === 'saved') useSaveStatus.setState({ status: 'saving' })
    clearTimeout(timer)
    timer = setTimeout(flush, SAVE_DELAY)
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush()
  })
  // Ask the browser not to evict artwork under storage pressure.
  void navigator.storage?.persist?.()
}
