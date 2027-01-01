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
  most = { w: WIDE, h: TALL },
): string | undefined {
  const scale = Math.min(1, most.w / w, most.h / h)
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

/** Twice the biggest size a portrait is shown at. */
const FACE = 160

/** A picture the writer chose for someone in the story: the middle of it, or the top of a tall one, where a face is. */
export async function portraitOf(file: Blob): Promise<string | undefined> {
  const picture = await createImageBitmap(file).catch(() => null)
  if (!picture) return undefined
  const { width, height } = picture
  const side = Math.min(width, height)
  const art = shrink(picture, { x: (width - side) / 2, y: (height - side) / 4, w: side, h: side }, { w: FACE, h: FACE })
  picture.close()
  return art
}

/** From the biggest letters to the smallest, with how many lines of each there is room for above the circles. */
const SIZES = [
  { size: 26, most: 4 },
  { size: 22, most: 5 },
  { size: 18, most: 7 },
  { size: 15, most: 9 },
]
/** The room for a line, in the cover's own units. */
const LINE = 164

/** About how wide a word is in bold letters one unit high. Letters of some scripts are square. */
const widthOf = (text: string) =>
  [...text].reduce((sum, c) => sum + (c > '\u2e80' ? 1.02 : /[mwMW—]/.test(c) ? 0.86 : /[iljtfr.,:;’'!| ]/.test(c) ? 0.34 : /[A-Z]/.test(c) ? 0.68 : 0.57), 0)

/** Sets a title on a cover: as big as it goes, and only ever broken between words when there is a way. */
export function titleLines(title: string): { size: number; lines: string[] } {
  const words = title.trim().split(/\s+/)
  for (const { size, most } of SIZES) {
    const fits = (text: string) => widthOf(text) * size <= LINE
    const last = size === SIZES[SIZES.length - 1].size
    if (!last && !words.every(fits)) continue
    const lines: string[] = []
    for (const word of words) {
      const now = lines[lines.length - 1]
      if (now !== undefined && fits(`${now} ${word}`)) lines[lines.length - 1] = `${now} ${word}`
      else if (fits(word)) lines.push(word)
      else {
        // No size is small enough for this one, as in a language that writes without spaces.
        let line = ''
        for (const c of word) {
          if (!fits(line + c)) {
            lines.push(line)
            line = ''
          }
          line += c
        }
        lines.push(line)
      }
    }
    if (lines.length <= most) return { size, lines }
    if (last) return { size, lines: [...lines.slice(0, most - 1), `${lines[most - 1].slice(0, -1).trimEnd()}…`] }
  }
  return { size: 15, lines: [title] }
}
