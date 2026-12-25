import { decodePng, type Image } from './png.ts'

export async function decodeImage(blob: Blob): Promise<Image> {
  const exact = decodePng(new Uint8Array(await blob.arrayBuffer()))
  if (exact) return exact
  const bitmap = await createImageBitmap(blob).catch(() => {
    throw new Error('That image could not be read.')
  })
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(bitmap, 0, 0)
  const { data, width, height } = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
  bitmap.close()
  return { width, height, pixels: new Uint32Array(data.buffer as ArrayBuffer) }
}

export function toCanvas(
  pixels: Uint32Array<ArrayBuffer>,
  width: number,
  height: number,
  canvas = document.createElement('canvas'),
): HTMLCanvasElement {
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  const bytes = new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength)
  canvas.getContext('2d')!.putImageData(new ImageData(bytes, width, height), 0, 0)
  return canvas
}
