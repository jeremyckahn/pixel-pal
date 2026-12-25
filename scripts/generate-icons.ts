/** Renders the app icons from the mascot art. Run with `npm run icons`. */
import { writeFileSync } from 'node:fs'
import { PAL, PAL_COLORS } from '../src/core/sample.ts'
import { encodePng } from '../src/io/png.ts'

const BACKGROUND = '2f5d62'
const packed = (hex: string) => {
  const n = parseInt(hex, 16)
  return (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0
}

/** `scale` is the size of one art pixel. */
function icon(file: string, size: number, scale: number, background: string | null) {
  const pixels = new Uint32Array(size * size).fill(background ? packed(background) : 0)
  const offset = Math.floor((size - 16 * scale) / 2)
  for (let y = 0; y < 16 * scale; y++)
    for (let x = 0; x < 16 * scale; x++) {
      const c = PAL[Math.floor(y / scale)][Math.floor(x / scale)]
      if (c !== '.') pixels[(y + offset) * size + x + offset] = packed(PAL_COLORS[c])
    }
  writeFileSync(new URL(`../public/${file}`, import.meta.url), encodePng(pixels, size, size))
}

icon('icon-192.png', 192, 12, null)
icon('icon-512.png', 512, 32, null)
// Maskable icons may be cropped to a circle 80% as wide.
icon('icon-maskable.png', 512, 22, BACKGROUND)
icon('apple-touch-icon.png', 180, 9, BACKGROUND)

const rects = PAL.flatMap((row, y) =>
  [...row].map((c, x) =>
    c === '.' ? '' : `<rect x="${x}" y="${y}" width="1" height="1" fill="#${PAL_COLORS[c]}"/>`,
  ),
).join('')
writeFileSync(
  new URL('../public/icon.svg', import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">${rects}</svg>\n`,
)
