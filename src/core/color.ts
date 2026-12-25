/**
 * Colors are packed little-endian RGBA integers (0xAABBGGRR), so a Uint32Array
 * of them can share memory with canvas ImageData. Alpha 0 is always stored as 0.
 */
export type Color = number

export const TRANSPARENT: Color = 0

export interface Hsv {
  h: number
  s: number
  v: number
}

export const pack = (r: number, g: number, b: number, a = 255): Color =>
  a === 0 ? 0 : ((a << 24) | (b << 16) | (g << 8) | r) >>> 0

export const unpack = (c: Color): [number, number, number, number] => [
  c & 255,
  (c >>> 8) & 255,
  (c >>> 16) & 255,
  c >>> 24,
]

const hex2 = (n: number) => n.toString(16).padStart(2, '0')

/** `#rrggbb`, or `#rrggbbaa` when the color is translucent. */
export function toHex(c: Color): string {
  const [r, g, b, a] = unpack(c)
  return `#${hex2(r)}${hex2(g)}${hex2(b)}${a === 255 ? '' : hex2(a)}`
}

export function fromHex(text: string): Color | null {
  let hex = text.trim().replace(/^#/, '')
  if (!/^[0-9a-f]+$/i.test(hex)) return null
  if (hex.length === 3 || hex.length === 4) hex = [...hex].map(d => d + d).join('')
  if (hex.length !== 6 && hex.length !== 8) return null
  const byte = (i: number) => parseInt(hex.slice(i, i + 2), 16)
  return pack(byte(0), byte(2), byte(4), hex.length === 8 ? byte(6) : 255)
}

/** Source-over compositing of `src` (scaled by `opacity`) onto `dst`. */
export function blend(dst: Color, src: Color, opacity = 1): Color {
  const sa = ((src >>> 24) / 255) * opacity
  if (sa <= 0) return dst
  if (sa >= 1) return src
  const da = dst >>> 24 === 255 ? 1 : (dst >>> 24) / 255
  const outA = sa + da * (1 - sa)
  const mix = (shift: number) =>
    Math.round((((src >>> shift) & 255) * sa + ((dst >>> shift) & 255) * da * (1 - sa)) / outA)
  return pack(mix(0), mix(8), mix(16), Math.round(outA * 255))
}

export function toHsv(c: Color): Hsv {
  const [r, g, b] = unpack(c).map(n => n / 255)
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  let h = 0
  if (d > 0) {
    if (max === r) h = ((g - b) / d + 6) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
  }
  return { h: h * 60, s: max === 0 ? 0 : d / max, v: max }
}

export function fromHsv({ h, s, v }: Hsv, alpha = 255): Color {
  const f = (n: number) => {
    const k = (n + h / 60) % 6
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255)
  }
  return pack(f(5), f(3), f(1), alpha)
}

/** Shift lightness in HSL space by `amount` (-1..1), leaving alpha alone. */
export function lighten(c: Color, amount: number): Color {
  const [r, g, b, a] = unpack(c)
  if (a === 0) return c
  const max = Math.max(r, g, b) / 255
  const min = Math.min(r, g, b) / 255
  const l = (max + min) / 2
  const nextL = Math.max(0, Math.min(1, l + amount))
  const chroma = 1 - Math.abs(2 * l - 1)
  const nextChroma = 1 - Math.abs(2 * nextL - 1)
  const scale = chroma < 1e-6 ? 0 : nextChroma / chroma
  const f = (n: number) =>
    Math.max(0, Math.min(255, Math.round((nextL + (n / 255 - l) * scale) * 255)))
  return pack(f(r), f(g), f(b), a)
}
