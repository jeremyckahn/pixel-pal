import { beforeEach, describe, expect, it } from 'vitest'
import { pack } from '../core/color.ts'
import { spriteFromCels } from '../core/sprite.ts'
import { parsePiskel, serializePiskel } from '../io/piskel.ts'
import { decodePng } from '../io/png.ts'
import { commitCel, toggleFrameHidden, undo } from './doc.ts'
import { handleHostMessage } from './embed.ts'
import { startSession } from './session.ts'
import { useSaveStatus } from './saveStatus.ts'

const RED = pack(255, 0, 0, 255)
const BLUE = pack(0, 0, 255, 90)
const solid = (color: number) => new Uint32Array(4).fill(color)
const piskel = serializePiskel(spriteFromCels('hero', 2, 2, [solid(RED), solid(BLUE)], 12))

const open = (text = piskel) =>
  handleHostMessage({ type: 'pixel-pal:open', id: 'a', name: 'hero', piskel: text })
const save = async () => {
  const answer = await handleHostMessage({ type: 'pixel-pal:save', id: 'b' })
  if (answer?.type !== 'pixel-pal:saved') throw new Error(JSON.stringify(answer))
  return answer
}

startSession()

describe('embedding', () => {
  beforeEach(async () => {
    expect(await open()).toEqual({ type: 'pixel-pal:opened', id: 'a' })
  })

  it('returns the file and a one-row PNG with exact pixels', async () => {
    const saved = await save()
    expect(saved).toMatchObject({ id: 'b', width: 2, height: 2, frames: 2 })
    expect((await parsePiskel(saved.piskel)).layers[0].cels).toEqual([solid(RED), solid(BLUE)])
    expect(decodePng(saved.png)).toEqual({
      width: 4,
      height: 2,
      pixels: Uint32Array.of(RED, RED, BLUE, BLUE, RED, RED, BLUE, BLUE),
    })
  })

  it('leaves skipped frames out of the PNG but keeps them in the file', async () => {
    toggleFrameHidden(1)
    const saved = await save()
    expect(saved.frames).toBe(1)
    expect((await parsePiskel(saved.piskel)).frameIds).toHaveLength(2)
  })

  it('saves edits', async () => {
    commitCel(solid(BLUE))
    expect(decodePng((await save()).png)!.pixels[0]).toBe(BLUE)
    undo()
    expect(decodePng((await save()).png)!.pixels[0]).toBe(RED)
  })

  it('refuses to save after a failed open, so files cannot be mixed up', async () => {
    expect(await open('nonsense')).toEqual({
      type: 'pixel-pal:error',
      id: 'a',
      message: "This isn't a valid .piskel file.",
    })
    expect(await handleHostMessage({ type: 'pixel-pal:save', id: 'b' })).toEqual({
      type: 'pixel-pal:error',
      id: 'b',
      message: 'No file is open.',
    })
  })

  it('waits for an open in progress before saving', async () => {
    const [, saved] = await Promise.all([
      open(serializePiskel(spriteFromCels('other', 1, 1, [Uint32Array.of(BLUE)], 12))),
      save(),
    ])
    expect(saved).toMatchObject({ width: 1, height: 1, frames: 1 })
  })

  it('is saved right after opening', () => {
    expect(useSaveStatus.getState().status).toBe('saved')
  })

  it('ignores messages that are not for it', async () => {
    for (const data of [null, 'hi', {}, { type: 'pixel-pal:save' }, { type: 'other', id: 'x' }])
      expect(await handleHostMessage(data)).toBeNull()
  })
})
