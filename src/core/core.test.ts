import { describe, expect, it } from 'vitest'
import { blend, fromHex, fromHsv, lighten, pack, toHex, toHsv } from './color.ts'
import { formatPalette, parsePalette, PRESET_PALETTES } from './palettes.ts'
import * as R from './raster.ts'
import { PAL_COLORS, PAL_FRAMES } from './sample.ts'
import { floatingMask, lift, stamp, transformFloating } from './selection.ts'
import * as S from './sprite.ts'
import { Stroke, type StrokeOptions } from './stroke.ts'
import * as T from './transform.ts'

const RED = pack(255, 0, 0)
const BLUE = pack(0, 0, 255)

/** Draw with `plot` and return rows of # and . */
function draw(w: number, h: number, fn: (plot: (x: number, y: number) => void) => void) {
  const grid = Array.from({ length: h }, () => Array(w).fill('.'))
  fn((x, y) => {
    grid[y][x] = '#'
  })
  return grid.map(r => r.join(''))
}
const show = (px: ArrayLike<number>, w: number) =>
  Array.from({ length: px.length / w }, (_, y) =>
    Array.from({ length: w }, (_, x) => (px[y * w + x] ? '#' : '.')).join(''),
  )
const parse = (rows: string[], on = 1) =>
  Uint32Array.from([...rows.join('')].map(c => (c === '.' ? 0 : c === '#' ? on : c.charCodeAt(0))))

describe('color', () => {
  it('round-trips hex and hsv', () => {
    for (const hex of ['#ff7a59', '#000000', '#ffffff', '#12345678', '#3b5dc9'])
      expect(toHex(fromHex(hex)!)).toBe(hex)
    expect(fromHex('#f80')).toBe(fromHex('ff8800'))
    expect(fromHex('nope')).toBeNull()
    for (const p of PRESET_PALETTES) for (const c of p.colors) expect(fromHsv(toHsv(c))).toBe(c)
  })
  it('blends source-over', () => {
    expect(blend(BLUE, RED)).toBe(RED)
    expect(blend(BLUE, 0)).toBe(BLUE)
    expect(blend(BLUE, RED, 0.5)).toBe(pack(128, 0, 128))
    expect(blend(0, pack(10, 20, 30, 128))).toBe(pack(10, 20, 30, 128))
  })
  it('shades without touching alpha or transparent pixels', () => {
    expect(lighten(0, 0.1)).toBe(0)
    expect(lighten(pack(100, 100, 100, 50), 0.1) >>> 24).toBe(50)
    expect(lighten(RED, 1)).toBe(pack(255, 255, 255))
    expect(lighten(RED, -1)).toBe(pack(0, 0, 0))
  })
})

describe('palettes', () => {
  it('has complete presets', () => {
    expect(PRESET_PALETTES.map(p => p.colors.length)).toEqual([16, 16, 32, 32, 4, 8])
  })
  it('reads .hex and .gpl', () => {
    const { colors } = PRESET_PALETTES[0]
    expect(parsePalette(formatPalette(colors))).toEqual(colors)
    expect(parsePalette('GIMP Palette\nName: x\n#c 1\n255 0 0\tred\n  0   0 255 blue')).toEqual([
      RED,
      BLUE,
    ])
  })
})

describe('raster', () => {
  it('draws rects and ellipses', () => {
    expect(draw(4, 3, p => R.rect(3, 2, 0, 0, false, p))).toEqual(['####', '#..#', '####'])
    expect(draw(5, 5, p => R.ellipse(0, 0, 4, 4, false, p))).toEqual([
      '.###.',
      '#...#',
      '#...#',
      '#...#',
      '.###.',
    ])
  })
  it('keeps ellipses inside their box, symmetric and touching all sides', () => {
    for (let w = 1; w <= 24; w++)
      for (let h = 1; h <= 24; h++)
        for (const filled of [true, false]) {
          const px = new Uint32Array(w * h)
          R.ellipse(0, 0, w - 1, h - 1, filled, (x, y) => {
            if (x < 0 || y < 0 || x >= w || y >= h) throw new Error(`${w}x${h} at ${x},${y}`)
            px[y * w + x] = 1
          })
          expect(T.contentBounds([px], w, h)).toEqual({ x: 0, y: 0, width: w, height: h })
          expect(T.flipX(px, w, h)).toEqual(px)
          expect(T.flipY(px, w, h)).toEqual(px)
        }
  })
  it('fills contiguous or matching pixels', () => {
    const px = parse(['..#.', '..#.'])
    expect(show(R.matchMask(px, 4, 2, 0, 0, true), 4)).toEqual(['##..', '##..'])
    expect(show(R.matchMask(px, 4, 2, 0, 0, false), 4)).toEqual(['##.#', '##.#'])
  })
  it('fills lassos', () => {
    const mask = R.polygonMask(5, 5, [
      [0, 0],
      [4, 0],
      [4, 4],
    ])
    expect(show(mask, 5)).toEqual(['#####', '.####', '..###', '...##', '....#'])
  })
  it('removes L corners from freehand paths', () => {
    expect(
      R.pixelPerfect([
        [0, 0],
        [1, 0],
        [1, 1],
        [2, 1],
        [2, 2],
      ]),
    ).toEqual([
      [0, 0],
      [1, 1],
      [2, 2],
    ])
  })
})

describe('transform', () => {
  const px = parse(['ab', 'cd', 'ef'])
  it('rotates and flips', () => {
    expect(T.rotate(px, 2, 3, true)).toEqual(parse(['eca', 'fdb']))
    expect(T.rotate(T.rotate(px, 2, 3, true), 3, 2, false)).toEqual(px)
    expect(T.flipX(px, 2, 3)).toEqual(parse(['ba', 'dc', 'fe']))
    expect(T.flipY(px, 2, 3)).toEqual(parse(['ef', 'cd', 'ab']))
  })
  it('shifts with and without wrapping', () => {
    expect(T.shift(px, 2, 3, 1, 0, false)).toEqual(parse(['.a', '.c', '.e']))
    expect(T.shift(px, 2, 3, -1, 1, true)).toEqual(parse(['fe', 'ba', 'dc']))
    expect(T.shift(px, 2, 3, 9, 9, false)).toEqual(new Uint32Array(6))
  })
  it('scales with nearest neighbor', () => {
    expect(T.scale(parse(['ab']), 2, 1, 4, 2)).toEqual(parse(['aabb', 'aabb']))
  })
})

describe('stroke', () => {
  const options: StrokeOptions = {
    tool: 'pen',
    color: RED,
    altColor: 0,
    size: 1,
    filled: false,
    contiguous: true,
    pixelPerfect: false,
    constrain: false,
    darken: false,
    mirrorX: false,
    mirrorY: false,
    mask: null,
  }
  const run = (o: Partial<StrokeOptions>, points: R.Point[], w = 5, base?: R.Pixels) => {
    const s = new Stroke(base ?? new Uint32Array(w * w), w, w, { ...options, ...o }, points[0])
    points.slice(1).forEach(p => s.move(p))
    return s
  }
  it('mirrors any brush size symmetrically', () => {
    for (const size of [1, 2, 3, 4]) {
      const { pixels } = run({ mirrorX: true, mirrorY: true, size }, [[2, 3], [4, 6]], 12)
      expect(T.flipX(pixels, 12, 12)).toEqual(pixels)
      expect(T.flipY(pixels, 12, 12)).toEqual(pixels)
    }
  })
  it('does not compound translucency within a stroke', () => {
    const c = pack(255, 0, 0, 100)
    expect(run({ color: c }, [[0, 0], [2, 0], [0, 0]]).pixels[1]).toBe(c)
  })
  it('respects the selection mask', () => {
    const mask = R.rectMask(5, 5, [0, 0], [1, 1])
    expect(show(run({ tool: 'fill', mask }, [[0, 0]]).pixels, 5).slice(0, 3)).toEqual([
      '##...',
      '##...',
      '.....',
    ])
  })
  it('redraws shapes from scratch and constrains them', () => {
    const s = run({ tool: 'line', constrain: true }, [[0, 0], [0, 4], [4, 1]])
    expect(show(s.pixels, 5)).toEqual(['#####', '.....', '.....', '.....', '.....'])
  })
  it('knows when nothing changed', () => {
    expect(run({ tool: 'eraser' }, [[0, 0]]).changed).toBe(false)
    expect(run({}, [[0, 0]]).changed).toBe(true)
  })
})

describe('selection', () => {
  const base = parse(['ab.', 'cd.', '..#'], 9)
  const mask = R.rectMask(3, 3, [0, 0], [1, 0])
  it('lifts, moves and stamps', () => {
    const f = lift(base, mask, 3, 3)!
    expect(stamp(f, 3, 3)).toEqual(base)
    expect(stamp({ ...f, x: 1, y: 2 }, 3, 3)).toEqual(parse(['...', 'cd.', '.ab'], 9))
    expect(show(floatingMask({ ...f, x: 2, y: 0 }, 3, 3), 3)).toEqual(['..#', '...', '...'])
  })
  it('survives leaving the canvas and coming back', () => {
    const f = lift(base, mask, 3, 3)!
    expect(stamp({ ...f, x: -50 }, 3, 3)).toEqual(parse(['...', 'cd.', '..#'], 9))
    expect(stamp({ ...f, x: 0 }, 3, 3)).toEqual(base)
  })
  it('rotates back to where it started after four turns', () => {
    let f = lift(base, mask, 3, 3)!
    for (let i = 0; i < 4; i++) f = transformFloating(f, i % 2 ? 'rotateCcw' : 'rotateCw')
    expect(stamp(f, 3, 3).filter(Boolean).length).toBe(5)
  })
})

describe('sprite', () => {
  const base = S.setCel(S.createSprite('t', 2, 1), 0, 0, Uint32Array.of(RED, 0))
  it('shares unchanged cels', () => {
    const two = S.insertFrame(base, 1)
    const edited = S.setCel(two, 0, 1, Uint32Array.of(BLUE, BLUE))
    expect(edited.layers[0].cels[0]).toBe(base.layers[0].cels[0])
    expect(two.layers[0].cels[1]).toEqual(new Uint32Array(2))
  })
  it('keeps hidden frames attached when reordering and deleting', () => {
    let s = S.insertFrame(S.insertFrame(base, 1), 2)
    s = S.toggleFrameHidden(s, 0)
    s = S.moveFrame(s, 0, 2)
    expect(S.playableFrames(s)).toEqual([0, 1])
    s = S.removeFrame(s, 2)
    expect(s.hiddenFrameIds).toEqual([])
  })
  it('merges down without changing the picture', () => {
    const top = { ...S.createLayer('top', [Uint32Array.of(BLUE, BLUE)]), opacity: 0.5 }
    const s = S.insertLayer(base, 1, top)
    const merged = S.mergeDown(s, 1)
    expect(merged.layers).toHaveLength(1)
    expect(S.compositeFrame(merged, 0)).toEqual(S.compositeFrame(s, 0))
  })
  it('hides layers', () => {
    expect(S.compositeFrame(S.updateLayer(base, 0, { visible: false }), 0)).toEqual(
      new Uint32Array(2),
    )
  })
})

it('has well-formed mascot art', () => {
  for (const frame of PAL_FRAMES) {
    expect(frame).toHaveLength(16)
    for (const row of frame) {
      expect(row).toHaveLength(16)
      for (const c of row) expect(c === '.' || c in PAL_COLORS).toBe(true)
    }
  }
})
