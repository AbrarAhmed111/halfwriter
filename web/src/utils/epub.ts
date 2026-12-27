import { nanoid } from '@reduxjs/toolkit'
import type { Manuscript } from './export'
import { languageOf, rightToLeft } from './language'
import { letters, plain, readHtml, xml, type Node } from './prose'
import { zip } from './zip'

export const EPUB_TYPE = 'application/epub+zip'

const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n'

const CSS = `body { margin: 5%; line-height: 1.5; }
h1, h2, h3, h4, h5, h6 { line-height: 1.25; text-align: center; page-break-after: avoid; break-after: avoid; }
h1 { margin: 3em 0 2em; }
p { margin: 0; text-indent: 1.5em; }
h1 + p, h2 + p, hr + p, section > p:first-child, blockquote > p:first-child, li > p { text-indent: 0; }
blockquote { margin: 1em 1.5em; }
hr { width: 20%; margin: 1.5em auto; border: 0; border-top: 1px solid; }
.title { margin-top: 30%; }
.by { text-align: center; text-indent: 0; }
.cover { margin: 0; text-align: center; }
.cover img { max-width: 100%; max-height: 100%; }
`

/** A scene as an e-book wants it: every tag closed, and headings under the one of the chapter. */
const page = (nodes: Node[], down: number): string =>
  nodes
    .map(n => {
      if (typeof n === 'string') return xml(letters(n))
      const { name, attrs, kids } = n
      if (name === 'br' || name === 'hr') return `<${name}/>`
      const inside = page(kids, down)
      // Empty paragraphs are only there for space, and a list with nothing in it isn't allowed.
      if (!inside.replace(/<br\/>/g, '').trim() && !/^(?:strong|em|u|s)$/.test(name)) return ''
      const tag = /^h\d$/.test(name) ? `h${Math.min(6, Number(name[1]) + down)}` : name
      return `<${tag}${attrs}>${inside}</${tag}>`
    })
    .join('')

/** A quote or a page holds paragraphs, so words standing loose become one. */
const wrapped = (nodes: Node[]): Node[] => {
  const out: Node[] = []
  let loose: Node[] = []
  const settle = () => {
    if (loose.length) out.push({ name: 'p', attrs: '', kids: loose })
    loose = []
  }
  for (const n of nodes) {
    if (typeof n === 'string' || /^(?:strong|em|u|s|br)$/.test(n.name)) loose.push(n)
    else {
      settle()
      out.push(n.name === 'blockquote' ? { ...n, kids: wrapped(n.kids) } : n)
    }
  }
  settle()
  return out
}

/** The cover, taken out of its data address. */
function pictureOf(art = '') {
  const [, kind, data] = art.match(/^data:image\/(jpeg|png|gif|webp);base64,([A-Za-z0-9+/=\s]+)$/) ?? []
  if (!data) return undefined
  try {
    return {
      name: `cover.${kind === 'jpeg' ? 'jpg' : kind}`,
      type: `image/${kind}`,
      data: Uint8Array.from(atob(data), c => c.charCodeAt(0)),
    }
  } catch {
    return undefined
  }
}

/** The story as an EPUB 3 e-book. */
export async function toEpub(book: Manuscript, art?: string): Promise<Blob> {
  const { title, author, sceneTitles, chapters } = book
  const language = languageOf(chapters.flatMap(c => c.scenes.flatMap(s => s.lines.map(plain))).join('\n') || title)
  const rtl = rightToLeft(language)
  const picture = pictureOf(art)

  const lang = language ? ` lang="${language}" xml:lang="${language}"` : ''
  const sheet = (name: string, body: string) =>
    `${HEAD}<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"${lang}${rtl ? ' dir="rtl"' : ''}><head><meta charset="utf-8"/><title>${xml(name)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body>${body}</body></html>`

  const pages: { id: string; name: string; body: string; scenes?: string[] }[] = []
  if (picture)
    pages.push({
      id: 'cover',
      name: title,
      body: `<section epub:type="cover" class="cover"><img src="${picture.name}" alt="${xml(`Cover of ${title}`)}"/></section>`,
    })
  pages.push({
    id: 'title',
    name: title,
    body: `<section epub:type="titlepage"><h1 class="title">${xml(title)}</h1>${author ? `<p class="by">${xml(author)}</p>` : ''}</section>`,
  })
  const front = pages.length
  chapters.forEach(({ no, heading, scenes }) => {
    const text = scenes.map((s, i) => {
      const name = sceneTitles ? `<h2 id="scene-${i + 1}">${xml(s.title)}</h2>` : i ? '<hr/>' : ''
      return name + page(wrapped(readHtml(s.html)), sceneTitles ? 2 : 1)
    })
    pages.push({
      id: `chapter-${no}`,
      name: heading,
      body: `<section epub:type="chapter"><h1>${xml(heading)}</h1>${text.join('')}</section>`,
      scenes: sceneTitles ? scenes.map(s => s.title) : [],
    })
  })

  // Contents can't be empty, so a story without chapters lists its title page.
  const listed = pages.length > front ? pages.slice(front) : pages.slice(front - 1)
  const contents = listed
    .map(({ id, name, scenes }) => {
      const under = scenes?.map((s, i) => `<li><a href="${id}.xhtml#scene-${i + 1}">${xml(s) || i + 1}</a></li>`).join('')
      return `<li><a href="${id}.xhtml">${xml(name)}</a>${under ? `<ol>${under}</ol>` : ''}</li>`
    })
    .join('')
  const nav = sheet(
    title,
    `<nav epub:type="toc" id="toc"><h1>${xml(title)}</h1><ol>${contents}</ol></nav>`,
  )

  const opf = `${HEAD}<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="book">halfwriter-${nanoid()}</dc:identifier><dc:title>${xml(title)}</dc:title>${author ? `<dc:creator>${xml(author)}</dc:creator>` : ''}<dc:language>${language ?? 'und'}</dc:language><meta property="dcterms:modified">${new Date().toISOString().slice(0, 19)}Z</meta>${picture ? '<meta name="cover" content="cover-image"/>' : ''}</metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="style" href="style.css" media-type="text/css"/>${picture ? `<item id="cover-image" href="${picture.name}" media-type="${picture.type}" properties="cover-image"/>` : ''}${pages
    .map(({ id }) => `<item id="${id}" href="${id}.xhtml" media-type="application/xhtml+xml"/>`)
    .join('')}</manifest><spine${rtl ? ' page-progression-direction="rtl"' : ''}>${pages.map(({ id }) => `<itemref idref="${id}"/>`).join('')}</spine></package>`

  return zip(
    [
      ['mimetype', EPUB_TYPE],
      [
        'META-INF/container.xml',
        `${HEAD}<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
      ],
      ['OEBPS/package.opf', opf],
      ['OEBPS/nav.xhtml', nav],
      ['OEBPS/style.css', CSS],
      ...(picture ? [[`OEBPS/${picture.name}`, picture.data] as [string, Uint8Array]] : []),
      ...pages.map(({ id, name, body }): [string, string] => [`OEBPS/${id}.xhtml`, sheet(name, body)]),
    ],
    EPUB_TYPE,
    true,
  )
}
