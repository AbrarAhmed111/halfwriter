import type { Block } from './manuscript'

/** What a Word file holds, before anyone decides what is a chapter. */
export interface WordFile {
  blocks: Block[]
  /** From the file's own details, which Word fills in by itself. Not always right. */
  title: string
  author: string
  /** Pictures in the order they appear, and the block each one stands before. */
  pictures: { before: number; file: Blob }[]
}

/** Something wrong with the file itself. */
export class BadFile extends Error {}

/** Reads one file out of the zip. Word files are zips. */
type Unzip = (name: string) => Promise<Uint8Array | null>

function unzip(bytes: Uint8Array): Unzip {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  // The list of files is found from the end, after which only a short comment may follow.
  let end = bytes.length - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new BadFile('Not a zip')
  const files = new Map<string, { method: number; size: number; at: number }>()
  let at = view.getUint32(end + 16, true)
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new BadFile('Broken zip')
    const name = view.getUint16(at + 28, true)
    files.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)), {
      method: view.getUint16(at + 10, true),
      size: view.getUint32(at + 20, true),
      at: view.getUint32(at + 42, true),
    })
    at += 46 + name + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }
  return async name => {
    const file = files.get(name)
    if (!file) return null
    const start =
      file.at + 30 + view.getUint16(file.at + 26, true) + view.getUint16(file.at + 28, true)
    const data = bytes.slice(start, start + file.size)
    if (file.method === 0) return data
    if (file.method !== 8) throw new BadFile('Unknown compression')
    const open = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    return new Uint8Array(await new Response(open).arrayBuffer())
  }
}

const WORD = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const LINKS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

const all = (node: Document | Element, name: string) =>
  Array.from(node.getElementsByTagNameNS('*', name)) as Element[]
const kids = (node: Element) =>
  Array.from(node.childNodes).filter((n): n is Element => n.nodeType === 1)
const kid = (node: Element | undefined, name: string) =>
  node && kids(node).find(k => k.localName === name)
const val = (node: Element | undefined, name = 'val') => node?.getAttributeNS(WORD, name) ?? ''
/** Bold and italic are on when named, unless they say otherwise. */
const on = (node: Element | undefined) => Boolean(node) && !/^(0|false|off)$/.test(val(node))

/** What each style stands for: 0 is the book's title, 1 the biggest heading. */
function styleLevels(styles: Document | null) {
  const found = new Map<string, Element>()
  if (styles) for (const s of all(styles, 'style')) found.set(val(s, 'styleId'), s)
  const levelOf = (id: string, tries = 5): number | undefined => {
    const style = found.get(id)
    if (!style || !tries) return undefined
    // Word keeps these names in English, whatever language it runs in.
    const name = val(kid(style, 'name'))
    if (/^title$/i.test(name)) return 0
    const heading = name.match(/^heading (\d)$/i)
    if (heading) return Number(heading[1])
    const outline = val(kid(kid(style, 'pPr'), 'outlineLvl'))
    if (outline) return Number(outline) < 9 ? Number(outline) + 1 : undefined
    return levelOf(val(kid(style, 'basedOn')), tries - 1)
  }
  return (id: string) => levelOf(id)
}

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Hidden, or a second copy of something kept for older versions of Word. */
const SKIP = new Set(['Fallback', 'del', 'moveFrom', 'instrText', 'pPr', 'rPr'])

export async function readDocx(file: Blob): Promise<WordFile> {
  const open = unzip(new Uint8Array(await file.arrayBuffer()))
  const xml = async (name: string) => {
    const data = await open(name)
    return (
      data && new DOMParser().parseFromString(new TextDecoder().decode(data), 'application/xml')
    )
  }
  const [body, styles, links, details] = await Promise.all([
    xml('word/document.xml'),
    xml('word/styles.xml'),
    xml('word/_rels/document.xml.rels'),
    xml('docProps/core.xml'),
  ])
  if (!body) throw new BadFile('Not a Word file')

  const targets = new Map(
    links
      ? all(links, 'Relationship').map(l => [l.getAttribute('Id'), l.getAttribute('Target')!])
      : [],
  )
  const level = styleLevels(styles)
  const blocks: Block[] = []
  const shown: { before: number; name: string }[] = []

  const paragraph = (p: Element) => {
    const props = kid(p, 'pPr')
    const style = val(kid(props, 'pStyle'))
    // The table of contents repeats every heading.
    if (/^(TOC|Verzeichnis|TM|TDC|Sommario)\d/i.test(style)) return
    const outline = val(kid(props, 'outlineLvl'))
    const block: Block = { text: '', html: '' }
    const at = blocks.push(block) - 1
    const walk = (node: Element, bold: boolean, italic: boolean) => {
      for (const n of kids(node)) {
        const name = n.localName
        if (SKIP.has(name)) continue
        // A text box inside the paragraph holds paragraphs of its own.
        if (name === 'p') paragraph(n)
        else if (name === 'r') {
          const run = kid(n, 'rPr')
          if (!on(kid(run, 'vanish'))) walk(n, on(kid(run, 'b')), on(kid(run, 'i')))
        } else if (name === 't') {
          const text = n.textContent ?? ''
          block.text += text
          let html = escape(text)
          if (italic) html = `<em>${html}</em>`
          if (bold) html = `<strong>${html}</strong>`
          block.html += html
        } else if (name === 'tab' || name === 'noBreakHyphen') {
          const text = name === 'tab' ? ' ' : '-'
          block.text += text
          block.html += text
        } else if (name === 'br' && !val(n, 'type')) {
          block.text += '\n'
          block.html += '<br>'
        } else if (name === 'blip' || name === 'imagedata') {
          const target = targets.get(n.getAttributeNS(LINKS, name === 'blip' ? 'embed' : 'id'))
          if (target) {
            shown.push({
              before: at,
              name: target.replace(/^\//, '').replace(/^(?!word\/)/, 'word/'),
            })
            block.picture = true
          }
        } else walk(n, bold, italic)
      }
    }
    walk(p, false, false)
    block.text = block.text.trim()
    block.html = block
      .html!.replace(/<\/strong><strong>/g, '')
      .replace(/<\/em><em>/g, '')
      .replace(/^(?:\s|<br>)+|(?:\s|<br>)+$/g, '')
    block.level = outline ? (Number(outline) < 9 ? Number(outline) + 1 : undefined) : level(style)
    block.centred = val(kid(props, 'jc')) === 'center'
  }
  // Text boxes are reached through the paragraph that holds them.
  const visit = (node: Element) => {
    for (const n of kids(node)) {
      if (n.localName === 'p') paragraph(n)
      else if (!SKIP.has(n.localName)) visit(n)
    }
  }
  visit(body.documentElement)

  const pictures = []
  const seen = new Set<string>()
  for (const { before, name } of shown) {
    if (seen.has(name)) continue
    seen.add(name)
    const data = await open(name)
    if (data) pictures.push({ before, file: new Blob([data as BlobPart]) })
  }
  const detail = (name: string) => (details && all(details, name)[0]?.textContent?.trim()) || ''
  return { blocks, title: detail('title'), author: detail('creator'), pictures }
}

/** Shelf size. The stories are saved whole each time, so a cover has to stay small. */
const WIDE = 480
const TALL = 720

/** The picture on the front of the book, small enough to keep with the story. */
export async function coverFrom(pictures: Blob[]): Promise<string | undefined> {
  const drawn = (
    await Promise.all(pictures.map(p => createImageBitmap(p).catch(() => null)))
  ).filter((p): p is ImageBitmap => Boolean(p))
  // Ornaments are small or wide. A cover is neither.
  const best = drawn
    .filter(p => p.width >= 200 && p.height >= p.width * 0.9)
    .sort((a, b) => b.width * b.height - a.width * a.height)[0]
  if (!best) return undefined
  const scale = Math.min(1, WIDE / best.width, TALL / best.height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(best.width * scale)
  canvas.height = Math.round(best.height * scale)
  const pen = canvas.getContext('2d')
  if (!pen) return undefined
  pen.fillStyle = '#fff'
  pen.fillRect(0, 0, canvas.width, canvas.height)
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(best, 0, 0, canvas.width, canvas.height)
  drawn.forEach(p => p.close())
  return canvas.toDataURL('image/jpeg', 0.82)
}
