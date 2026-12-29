import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SavedSprite } from '../api.ts'
import { pack } from '../core/color.ts'
import { spriteFromCels } from '../core/sprite.ts'
import { parsePiskel, serializePiskel } from '../io/piskel.ts'
import { decodePng, encodePng } from '../io/png.ts'
import { commitCel, undo, useDoc } from './doc.ts'
import { keeper } from './keeper.ts'
import {
  close,
  connect,
  hasUnsavedChanges,
  open,
  save,
  startSession,
  subscribe,
  take,
} from './session.ts'

const RED = pack(255, 0, 0, 255)
const GLASS = pack(10, 200, 30, 90)
const solid = (color: number) => new Uint32Array(4).fill(color)
const piskel = serializePiskel(spriteFromCels('hero', 2, 2, [solid(RED)], 12))

startSession()

describe('a session with a host', () => {
  const received: SavedSprite[] = []
  let disconnect = () => {}

  beforeEach(async () => {
    received.length = 0
    disconnect = connect(sprite => void received.push(sprite))
    await open({ name: 'hero', piskel })
  })
  afterEach(() => disconnect())

  it('hands a save to the host and to the caller', async () => {
    commitCel(solid(GLASS))
    const saved = await save()
    expect(received).toEqual([saved])
    expect(decodePng(saved.png)!.pixels).toEqual(solid(GLASS))
  })

  it('opens an image with its exact pixels, translucent ones too', async () => {
    await open({ name: 'glass', image: encodePng(solid(GLASS), 2, 2) })
    expect(useDoc.getState().sprite.name).toBe('glass')
    const saved = await save()
    expect((await parsePiskel(saved.piskel)).layers[0].cels).toEqual([solid(GLASS)])
  })

  it('refuses an image that is too large, and then has no file open', async () => {
    const image = encodePng(new Uint32Array(1025), 1025, 1)
    await expect(open({ name: 'wide', image })).rejects.toThrow('at most 1024 × 1024')
    await expect(save()).rejects.toThrow('No file is open.')
    expect(received).toEqual([])
  })

  it('knows about unsaved changes, and tells', async () => {
    const seen: boolean[] = []
    const stop = subscribe(() => seen.push(hasUnsavedChanges()))
    expect(hasUnsavedChanges()).toBe(false)
    commitCel(solid(GLASS))
    expect(seen.at(-1)).toBe(true)
    undo()
    expect(seen.at(-1)).toBe(false)
    commitCel(solid(GLASS))
    await save()
    expect(seen.at(-1)).toBe(false)
    stop()
    const count = seen.length
    commitCel(solid(RED))
    expect(seen).toHaveLength(count)
  })

  it('stays unsaved when the host cannot take the sprite', async () => {
    disconnect()
    disconnect = connect(() => Promise.reject(new Error('Disk full')))
    commitCel(solid(GLASS))
    await expect(save()).rejects.toThrow('Disk full')
    expect(hasUnsavedChanges()).toBe(true)
    // One failure doesn't block what comes next.
    await open({ name: 'hero', piskel })
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('counts edits made while the host was saving as unsaved', async () => {
    disconnect()
    disconnect = connect(async () => commitCel(solid(RED)))
    commitCel(solid(GLASS))
    await save()
    expect(hasUnsavedChanges()).toBe(true)
  })

  it('needs a host to save to, but keeps the drawing without one', async () => {
    commitCel(solid(GLASS))
    disconnect()
    await expect(save()).rejects.toThrow('not on the page')
    expect(hasUnsavedChanges()).toBe(true)
    disconnect = connect(sprite => void received.push(sprite))
    await save()
    expect(received).toHaveLength(1)
  })

  it('allows one host at a time', () => {
    expect(() => connect(() => {})).toThrow('only be one')
  })

  it('has nothing to save after closing', async () => {
    commitCel(solid(GLASS))
    await close()
    expect(hasUnsavedChanges()).toBe(false)
    await expect(take()).rejects.toThrow('No file is open.')
  })

  it('keeps sprites made from the menu out of the gallery', async () => {
    const save = vi.fn()
    disconnect()
    disconnect = connect(save)
    await keeper().openNew(spriteFromCels('new', 2, 2, [solid(RED)]))
    // It replaces the drawing in the open file, once the user saves it there.
    expect(hasUnsavedChanges()).toBe(true)
    expect(save).not.toHaveBeenCalled()
  })
})
