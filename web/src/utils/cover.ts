/** Shelf size. The stories are saved whole each time, so a cover has to stay small. */
const WIDE = 480
const TALL = 720

/** The middle of a picture, in the shape of a book. */
export function bookShape(width: number, height: number) {
  const w = Math.min(width, (height * WIDE) / TALL)
  const h = Math.min(height, (width * TALL) / WIDE)
  return { x: (width - w) / 2, y: (height - h) / 2, w, h }
}

/** Draws a picture, or a part of it, small enough to keep with the story. */
export function shrink(
  picture: ImageBitmap,
  { x, y, w, h } = { x: 0, y: 0, w: picture.width, h: picture.height },
): string | undefined {
  const scale = Math.min(1, WIDE / w, TALL / h)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * scale))
  canvas.height = Math.max(1, Math.round(h * scale))
  const pen = canvas.getContext('2d')
  if (!pen) return undefined
  pen.fillStyle = '#fff'
  pen.fillRect(0, 0, canvas.width, canvas.height)
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(picture, x, y, w, h, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.82)
}

/** A picture the writer chose as the cover. Undefined when it can't be opened. */
export async function coverOf(file: Blob): Promise<string | undefined> {
  const picture = await createImageBitmap(file).catch(() => null)
  if (!picture) return undefined
  const art = shrink(picture, bookShape(picture.width, picture.height))
  picture.close()
  return art
}
