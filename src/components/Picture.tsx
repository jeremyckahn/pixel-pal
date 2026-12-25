import { useEffect, useRef } from 'react'
import { fromHex } from '../core/color.ts'
import type { Pixels } from '../core/raster.ts'
import { PAL, PAL_COLORS } from '../core/sample.ts'
import { compositeFrame, type Sprite } from '../core/sprite.ts'
import { toCanvas } from '../io/image.ts'

/** Shows one frame, flattened, or a single layer of it. */
export function Picture(props: { sprite: Sprite; frame: number; layer?: number }) {
  const { sprite, frame, layer } = props
  const ref = useRef<HTMLCanvasElement>(null)
  const { width, height } = sprite
  const drawn = useRef('')
  const seen = useRef<unknown[]>([])
  useEffect(() => {
    // Sprites change identity on every edit; only repaint if this frame did.
    const deps =
      layer === undefined
        ? sprite.layers.flatMap(l => [l.cels[frame], l.visible, l.opacity])
        : [sprite.layers[layer].cels[frame]]
    const size = `${width}x${height}`
    if (size === drawn.current && deps.length === seen.current.length && deps.every((d, i) => d === seen.current[i]))
      return
    drawn.current = size
    seen.current = deps
    const pixels: Pixels =
      layer === undefined ? compositeFrame(sprite, frame) : sprite.layers[layer].cels[frame]
    toCanvas(pixels, width, height, ref.current!)
  }, [sprite, frame, layer, width, height])
  return <canvas ref={ref} className="picture" aria-hidden />
}

const rects = PAL.flatMap((row, y) => [...row].map((c, x) => ({ c, x, y }))).filter(
  ({ c }) => c !== '.' && fromHex(PAL_COLORS[c]),
)

export function Logo() {
  return (
    <svg className="logo" viewBox="0 1 16 15" shapeRendering="crispEdges" aria-hidden>
      {rects.map(({ c, x, y }) => (
        <rect key={`${x},${y}`} x={x} y={y} width="1.02" height="1.02" fill={`#${PAL_COLORS[c]}`} />
      ))}
    </svg>
  )
}
