import { describe, expect, it } from 'vitest'
import { pack } from '../core/color.ts'
import * as S from '../core/sprite.ts'
import { decodeGif, encodeGif } from './gif.ts'
import { parsePiskel, serializePiskel } from './piskel.ts'
import { decodePng, encodePng } from './png.ts'
import { packSheet, sliceSheet } from './sheet.ts'

const noise = (w: number, h: number, opaque = false) =>
  Uint32Array.from({ length: w * h }, () => {
    const [r, g, b, a] = crypto.getRandomValues(new Uint8Array(4))
    return pack(r, g, b, opaque ? 255 : a)
  })
const pictures = (s: S.Sprite) => s.layers.map(l => l.cels)

describe('png', () => {
  it('round-trips every pixel exactly, translucent ones included', () => {
    const pixels = noise(13, 7)
    expect(decodePng(encodePng(pixels, 13, 7))).toEqual({ width: 13, height: 7, pixels })
  })
  it('declines files it does not understand', () => {
    expect(decodePng(Uint8Array.of(1, 2, 3))).toBeNull()
  })
})

it('packs and slices sheets', () => {
  const frames = [noise(4, 3), noise(4, 3), noise(4, 3)]
  const sheet = packSheet(frames, 4, 3, 2)
  expect([sheet.width, sheet.height]).toEqual([8, 6])
  expect(sliceSheet(sheet, 4, 3).slice(0, 3)).toEqual(frames)
})

describe('gif', () => {
  const options = { width: 6, height: 5, fps: 10, loop: true }
  it('is lossless for pixel-art color counts', () => {
    const frames = [noise(6, 5, true), noise(6, 5, true)]
    frames[1][3] = 0
    const gif = decodeGif(encodeGif(frames, options).buffer)
    expect(gif).toEqual({ width: 6, height: 5, fps: 10, frames })
  })
  it('falls back to quantizing and keeps transparency', () => {
    const frame = noise(40, 40, true)
    frame[0] = 0
    const gif = decodeGif(encodeGif([frame], { ...options, width: 40, height: 40 }).buffer)
    expect(gif.frames[0][0]).toBe(0)
    expect(gif.frames[0].filter(c => c === 0)).toHaveLength(1)
  })
})

describe('piskel format', () => {
  it('round-trips everything it stores', async () => {
    let s = S.spriteFromCels('Döner 🐉', 5, 4, [noise(5, 4), noise(5, 4), noise(5, 4)], 8)
    s = { ...s, description: 'hello' }
    s = S.insertLayer(s, 1, {
      ...S.createLayer('Top', [noise(5, 4), noise(5, 4), noise(5, 4)]),
      opacity: 0.4,
      visible: false,
    })
    s = S.toggleFrameHidden(s, 1)
    const back = await parsePiskel(serializePiskel(s))
    expect(pictures(back)).toEqual(pictures(s))
    expect(S.playableFrames(back)).toEqual([0, 2])
    expect(back).toMatchObject({ name: s.name, description: 'hello', fps: 8, width: 5, height: 4 })
    expect(back.layers.map(l => [l.name, l.opacity, l.visible])).toEqual([
      ['Layer 1', 1, true],
      ['Top', 0.4, false],
    ])
  })
  it('writes the exact structure Piskel expects', () => {
    const file = JSON.parse(serializePiskel(S.createSprite('x', 2, 2)))
    expect(file.modelVersion).toBe(2)
    const layer = JSON.parse(file.piskel.layers[0])
    expect(layer).toMatchObject({ name: 'Layer 1', opacity: 1, frameCount: 1 })
    expect(layer.chunks[0].layout).toEqual([[0]])
    expect(layer.chunks[0].base64PNG).toMatch(/^data:image\/png;base64,/)
  })
  it('splits long animations into several chunks', async () => {
    const s = S.spriteFromCels('x', 1024, 1, Array.from({ length: 20 }, () => noise(1024, 1)))
    const text = serializePiskel(s)
    expect(JSON.parse(JSON.parse(text).piskel.layers[0]).chunks).toHaveLength(3)
    expect(pictures(await parsePiskel(text))).toEqual(pictures(s))
  })
  it('reads grid layouts and unchunked strips', async () => {
    const frames = [noise(2, 2), noise(2, 2), noise(2, 2), noise(2, 2)]
    const png = (columns: number) => {
      const sheet = packSheet(frames, 2, 2, columns)
      const bytes = encodePng(sheet.pixels, sheet.width, sheet.height)
      return `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`
    }
    const wrap = (layer: object) =>
      JSON.stringify({
        modelVersion: 2,
        piskel: { width: 2, height: 2, layers: [JSON.stringify(layer)] },
      })
    const strip = await parsePiskel(wrap({ name: 'a', frameCount: 4, base64PNG: png(4) }))
    expect(strip.layers[0].cels).toEqual(frames)
    const chunks = [{ layout: [[0, 2], [1, 3]], base64PNG: png(2) }]
    const grid = await parsePiskel(wrap({ name: 'a', frameCount: 4, chunks }))
    expect(grid.layers[0].cels).toEqual(frames)
  })
  it('reads v0 and v1 pixel grids', async () => {
    const grid = [['#ff0000', 'TRANSPARENT'], ['rgba(0, 0, 255, 1)', '#0f0']]
    const expected = Uint32Array.of(pack(255, 0, 0), pack(0, 0, 255), 0, pack(0, 255, 0))
    const v0 = await parsePiskel(JSON.stringify([grid]))
    expect(v0.layers[0].cels).toEqual([expected])
    const layer = JSON.stringify({ name: 'a', frameCount: 1, frames: [JSON.stringify(grid)] })
    const v1 = await parsePiskel(
      JSON.stringify({ modelVersion: 1, piskel: { width: 2, height: 2, layers: [layer] } }),
    )
    expect(v1.layers[0].cels).toEqual([expected])
  })
  it('rejects junk with a readable message', async () => {
    for (const junk of ['nope', '{}', 'null', '[]', '{"piskel":{"width":0,"height":1,"layers":["{}"]}}'])
      await expect(parsePiskel(junk)).rejects.toThrow(/valid \.piskel/)
  })
})
