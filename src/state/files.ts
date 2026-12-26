import { zipSync } from 'fflate'
import { useDoc, dropFloating } from './doc.ts'
import { embedded, saveToHost } from './embed.ts'
import { openNew } from './projects.ts'
import { toast, toastError, useUi } from './ui.ts'
import type { Pixels } from '../core/raster.ts'
import { compositeFrame, MAX_SIZE, playableFrames, spriteFromCels } from '../core/sprite.ts'
import { scale } from '../core/transform.ts'
import { decodeGif, encodeGif } from '../io/gif.ts'
import { parsePiskel, serializePiskel } from '../io/piskel.ts'
import { encodePng } from '../io/png.ts'
import { packSheet } from '../io/sheet.ts'

export type ExportFormat = 'piskel' | 'gif' | 'sheet' | 'png' | 'zip'

export interface ExportOptions {
  format: ExportFormat
  scale: number
  columns: number
  loop: boolean
  /** Also write frame coordinates next to a sprite sheet. */
  json: boolean
}

export const ACCEPTED_FILES = '.piskel,image/png,image/gif,image/webp,image/jpeg,image/bmp'

const baseName = (file: File) => file.name.replace(/\.[^.]+$/, '') || 'Untitled'

export async function openFile(file: File) {
  try {
    if (/\.piskel$/i.test(file.name)) {
      await openNew(await parsePiskel(await file.text(), baseName(file)))
    } else if (file.type === 'image/gif') {
      const gif = decodeGif(await file.arrayBuffer())
      if (gif.width > MAX_SIZE || gif.height > MAX_SIZE)
        throw new Error(`Sprites can be at most ${MAX_SIZE} × ${MAX_SIZE} pixels.`)
      await openNew(spriteFromCels(baseName(file), gif.width, gif.height, gif.frames, gif.fps))
    } else if (file.type.startsWith('image/')) {
      useUi.setState({ pendingImage: file, dialog: null, panel: null })
      return
    } else {
      throw new Error('Pixel Pal opens .piskel files and images.')
    }
    useUi.setState({ dialog: null, panel: null })
    toast(`Opened ${file.name}`)
  } catch (error) {
    toastError(error)
  }
}

/** Must be called from a click or key press for the file picker to open. */
export function pickFile() {
  const input = document.createElement('input')
  input.type = 'file'
  // Phones often gray out extensions they don't know, so don't filter there.
  if (!matchMedia('(pointer: coarse)').matches) input.accept = ACCEPTED_FILES
  input.onchange = () => {
    input.remove()
    if (input.files?.[0]) void openFile(input.files[0])
  }
  input.oncancel = () => input.remove()
  // A detached input could be garbage-collected while its picker is open.
  input.hidden = true
  document.body.append(input)
  input.click()
}

const safeName = (name: string) => name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, '-').trim() || 'sprite'

export function buildExport(options: ExportOptions): File[] {
  dropFloating()
  const { sprite, frame } = useDoc.getState()
  const name = safeName(sprite.name)
  if (options.format === 'piskel')
    return [new File([serializePiskel(sprite)], `${name}.piskel`, { type: 'application/json' })]

  const width = sprite.width * options.scale
  const height = sprite.height * options.scale
  const render = (index: number): Pixels => {
    const pixels = compositeFrame(sprite, index)
    return options.scale === 1
      ? pixels
      : scale(pixels, sprite.width, sprite.height, width, height)
  }
  const png = (bytes: Uint8Array<ArrayBuffer>, fileName: string) =>
    new File([bytes], fileName, { type: 'image/png' })

  if (options.format === 'png')
    return [png(encodePng(render(frame), width, height), `${name}.png`)]

  const frames = playableFrames(sprite).map(render)
  if (options.format === 'gif') {
    const bytes = encodeGif(frames, { width, height, fps: sprite.fps, loop: options.loop })
    return [new File([bytes], `${name}.gif`, { type: 'image/gif' })]
  }
  if (options.format === 'zip') {
    const digits = String(frames.length - 1).length
    const entries = frames.map((pixels, i) => [
      `${name}-${String(i).padStart(digits, '0')}.png`,
      encodePng(pixels, width, height),
    ])
    const bytes = zipSync(Object.fromEntries(entries), { level: 0 }) as Uint8Array<ArrayBuffer>
    return [new File([bytes], `${name}.zip`, { type: 'application/zip' })]
  }

  const columns = Math.max(1, Math.min(frames.length, options.columns))
  const sheet = packSheet(frames, width, height, columns)
  const files = [png(encodePng(sheet.pixels, sheet.width, sheet.height), `${name}.png`)]
  if (options.json) {
    // The common "hash" layout understood by Phaser, PixiJS and friends.
    const box = { w: width, h: height }
    const duration = Math.round(1000 / Math.max(sprite.fps, 0.1))
    const atlas = {
      frames: Object.fromEntries(
        frames.map((_, i) => [
          `${name}-${i}`,
          {
            frame: { x: (i % columns) * width, y: Math.floor(i / columns) * height, ...box },
            rotated: false,
            trimmed: false,
            spriteSourceSize: { x: 0, y: 0, ...box },
            sourceSize: box,
            duration,
          },
        ]),
      ),
      meta: {
        app: 'Pixel Pal',
        image: `${name}.png`,
        format: 'RGBA8888',
        size: { w: sheet.width, h: sheet.height },
        scale: String(options.scale),
      },
    }
    const text = JSON.stringify(atlas, null, 2)
    files.push(new File([text], `${name}.json`, { type: 'application/json' }))
  }
  return files
}

export function download(files: File[]) {
  for (const file of files) {
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = file.name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
}

/** What Ctrl S does: hand the file to the page we're embedded in, or download it. */
export function save() {
  if (embedded) return saveToHost()
  download(buildExport({ format: 'piskel', scale: 1, columns: 1, loop: true, json: false }))
}
