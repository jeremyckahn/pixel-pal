import { unzlibSync, zlibSync } from 'fflate'

/**
 * A small PNG codec. Going through a canvas would premultiply alpha and
 * silently alter translucent colors; this keeps every pixel exact.
 */

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10]

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n
})

function crc32(bytes: Uint8Array): number {
  let c = ~0
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8)
  return ~c >>> 0
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + 12)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

export function encodePng(
  pixels: Uint32Array<ArrayBuffer>,
  width: number,
  height: number,
): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength)
  const stride = width * 4
  const raw = new Uint8Array((stride + 1) * height)
  for (let y = 0; y < height; y++)
    raw.set(bytes.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1)

  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header.set([8, 6, 0, 0, 0], 8) // 8-bit RGBA, not interlaced

  const parts = [
    Uint8Array.from(SIGNATURE),
    chunk('IHDR', header),
    chunk('IDAT', zlibSync(raw)),
    chunk('IEND', new Uint8Array()),
  ]
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

export interface Image {
  width: number
  height: number
  pixels: Uint32Array<ArrayBuffer>
}

/** Decodes plain 8-bit RGBA PNGs (what canvases emit); null for anything else. */
export function decodePng(bytes: Uint8Array): Image | null {
  if (!SIGNATURE.every((b, i) => bytes[i] === b)) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const width = view.getUint32(16)
  const height = view.getUint32(20)
  if (bytes[24] !== 8 || bytes[25] !== 6 || bytes[28] !== 0) return null

  const data: Uint8Array[] = []
  for (let at = 8; at + 12 <= bytes.length; ) {
    const length = view.getUint32(at)
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8))
    // Color-managed images are the browser's job.
    if (type === 'gAMA' || type === 'iCCP') return null
    if (type === 'IDAT') data.push(bytes.subarray(at + 8, at + 8 + length))
    at += length + 12
  }
  const packed = new Uint8Array(data.reduce((n, d) => n + d.length, 0))
  data.reduce((offset, d) => (packed.set(d, offset), offset + d.length), 0)

  const stride = width * 4
  const raw = unzlibSync(packed)
  if (raw.length < (stride + 1) * height) throw new Error('This PNG is incomplete.')
  const out = new Uint8Array(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x
      const left = x >= 4 ? out[i - 4] : 0
      const up = y > 0 ? out[i - stride] : 0
      const corner = x >= 4 && y > 0 ? out[i - stride - 4] : 0
      let predicted = 0
      if (filter === 1) predicted = left
      else if (filter === 2) predicted = up
      else if (filter === 3) predicted = (left + up) >> 1
      else if (filter === 4) {
        const p = left + up - corner
        const [pl, pu, pc] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)]
        predicted = pl <= pu && pl <= pc ? left : pu <= pc ? up : corner
      }
      out[i] = raw[y * (stride + 1) + 1 + x] + predicted
    }
  }
  const pixels = new Uint32Array(out.buffer)
  // Fully transparent pixels are always stored as 0.
  for (let i = 0; i < pixels.length; i++) if (pixels[i] >>> 24 === 0) pixels[i] = 0
  return { width, height, pixels }
}
