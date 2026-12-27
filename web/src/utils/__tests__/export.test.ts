import { describe, expect, it } from '@jest/globals'
import { DOMParser } from '@xmldom/xmldom'
import { emptyProject } from '@/data'
import { readDocx } from '../docx'
import { toEpub } from '../epub'
import { manuscriptOf, toMarkdown, toText, type Choice } from '../export'
import { languageOf } from '../language'
import { toBook } from '../manuscript'
import type { Chapter, Project } from '../types'
import { toWord } from '../word'
import { unzip } from '../zip'

Object.assign(global, { DOMParser })

const chapter = (n: number, title: string, scenes: [string, string][], more: Partial<Chapter> = {}): Chapter => ({
  id: `c${n}`, title, summary: '', goal: 0, ...more,
  scenes: scenes.map(([name, html], i) => ({
    id: `c${n}s${i}`, title: name, html, words: 1, place: '', who: [], when: '', status: 'done',
  })),
})
/** One white dot. */
const DOT = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg=='

const story = (more: Partial<Project> = {}): Project => ({
  ...emptyProject('tide', 'Salt & <Tide>', 'Mystery'),
  author: 'Zoë “Zed” Ångström',
  art: `data:image/png;base64,${DOT}`,
  parts: [
    {
      id: 'p1', title: 'Part one',
      chapters: [
        chapter(1, 'Low Water', [
          ['The harbour', '<h2>A letter</h2><p>She said the tide was <em>never</em> <strong>late</strong>, and he was not so sure.<br>Next line.</p><p></p><blockquote><p>Dear Wren,</p><p>come &amp; see &lt;me&gt;.</p></blockquote><hr><p>After.</p>'],
          ['The loft', '<p>Ünï çödé, Привет, 日本語, 🌊.</p><ol start="3"><li><p>Rope</p></li><li><p>Wax</p><ul><li><p>red</p></li></ul></li></ol>'],
        ]),
        chapter(2, 'Put away', [['Gone', '<p>Archived words.</p>']], { archived: true }),
        chapter(3, 'Chapter two', [['Night', '<p><strong><em>Both</em></strong>, <u>under</u> and <s>struck</s>.</p>']]),
        chapter(4, 'Dawn', [['End', '<p>Last.</p>']]),
      ],
    },
  ],
  ...more,
})
const every: Choice = { from: 1, to: 3, sceneTitles: false }
const one = (html: string) =>
  toMarkdown(story({ parts: [{ id: 'p', title: '', chapters: [chapter(1, 'X', [['s', html]])] }] }), every)
    .split('## 1. X\n\n')[1]
    .slice(0, -1)

const open = async (file: Blob) => {
  const read = unzip(new Uint8Array(await file.arrayBuffer()))
  const text = async (name: string) => new TextDecoder().decode((await read(name)) ?? undefined)
  /** Fails on anything that isn't well formed, as a reader would. */
  const xml = async (name: string) => {
    const wrong: string[] = []
    const note = (m: string) => void wrong.push(m)
    const doc = new DOMParser({ errorHandler: { warning: note, error: note, fatalError: note } })
      .parseFromString(await text(name), 'application/xml')
    expect(wrong).toEqual([])
    return doc
  }
  return { read, text, xml }
}
const tags = (doc: Document, name: string) => Array.from(doc.getElementsByTagName(name))

describe('Markdown', () => {
  it('keeps headings, italics, bold, line breaks, quotes, lists and dividers', () => {
    expect(toMarkdown(story(), { ...every, to: 2 })).toBe(`# Salt & \\<Tide>

by Zoë “Zed” Ångström

## 1. Low Water

#### A letter

She said the tide was *never* **late**, and he was not so sure.${'  '}
Next line.

> Dear Wren,
>
> come & see \\<me>.

* * *

After.

* * *

Ünï çödé, Привет, 日本語, 🌊.

3. Rope

4. Wax

    - red

## Chapter two

***Both***, <u>under</u> and ~~struck~~.
`)
  })
  it('names the scenes when asked, and keeps to the chapters asked for', () => {
    const text = toMarkdown(story(), { from: 3, to: 3, sceneTitles: true })
    expect(text).toContain('## 3. Dawn\n\n### End\n\nLast.')
    expect(text).not.toContain('Low Water')
  })
  it('does not let the writer’s own signs turn into formatting', () => {
    expect(one('<p>2 * 3 * 4 and snake_case_name [x](y)</p>')).toBe('2 \\* 3 \\* 4 and snake\\_case\\_name \\[x](y)')
    expect(one('<p># not a heading</p><p>1. not a list</p><p>- nor this</p><p>-5 degrees</p>')).toBe(
      '\\# not a heading\n\n1\\. not a list\n\n\\- nor this\n\n-5 degrees',
    )
  })
  it('puts signs where they count', () => {
    expect(one('<p>a<em> b </em>c</p>')).toBe('a *b* c')
    expect(one('<p><em>“Go,”</em>she said</p>')).toBe('<em>“Go,”</em>she said')
    expect(one('<p><em>a</em><strong>b</strong></p>')).toBe('*a*<strong>b</strong>')
    expect(one('<p><strong>a <em>b</em></strong></p>')).toBe('**a *b***')
  })
  it('takes a typed divider for a divider', () => {
    expect(one('<p>a</p><p>***</p><p>b</p>')).toBe('a\n\n* * *\n\nb')
  })
})

describe('plain text', () => {
  it('has the words without signs', () => {
    const text = toText(story(), every)
    expect(text).toContain('late, and he was not so sure.\nNext line.\n\n    Dear Wren,\n\n    come & see <me>.\n\n#\n\nAfter.')
    expect(text).toContain('3. Rope\n\n4. Wax\n\n    - red')
    expect(text).not.toMatch(/\*|Archived/)
  })
})

describe('Word', () => {
  it('opens again with its headings, formatting and letters', async () => {
    const { blocks, title, author } = await readDocx(await toWord(manuscriptOf(story(), every)))
    expect([title, author]).toEqual(['Salt & <Tide>', 'Zoë “Zed” Ångström'])
    expect(blocks.filter(b => b.level !== undefined).map(b => [b.level, b.text])).toEqual([
      [0, 'Salt & <Tide>'], [1, '1. Low Water'], [4, 'A letter'], [1, 'Chapter two'], [1, '3. Dawn'],
    ])
    const html = blocks.map(b => b.html)
    expect(html).toContain('She said the tide was <em>never</em> <strong>late</strong>, and he was not so sure.<br>Next line.')
    expect(html).toContain('come &amp; see &lt;me&gt;.')
    expect(html).toContain('Ünï çödé, Привет, 日本語, 🌊.')
    expect(html).toContain('<strong><em>Both</em></strong>, under and struck.')
    expect(blocks.filter(b => b.text === '#')).toHaveLength(2)
  })
  it('comes back in as the same chapters and scenes', async () => {
    const { blocks, title, author } = await readDocx(await toWord(manuscriptOf(story(), { ...every, from: 2, sceneTitles: true })))
    const book = toBook('tide.docx', blocks, { title, author })
    expect([book.title, book.author]).toEqual(['Salt & <Tide>', 'Zoë “Zed” Ångström'])
    expect(book.parts.flatMap(p => p.chapters).map(c => [c.title, c.scenes.map(s => s.title)])).toEqual([
      ['Chapter two', ['Night']], ['3. Dawn', ['End']],
    ])
  })
  it('has real styles, a page for each chapter, and every part it names', async () => {
    const { read, xml } = await open(await toWord(manuscriptOf(story(), every)))
    const styles = await xml('word/styles.xml')
    const byId = new Map(tags(styles, 'w:style').map(s => [s.getAttribute('w:styleId'), s]))
    expect(byId.get('Heading1')!.getElementsByTagName('w:pageBreakBefore')).toHaveLength(1)
    const document = await xml('word/document.xml')
    const used = tags(document, 'w:pStyle').map(s => s.getAttribute('w:val'))
    expect(used.filter(s => s === 'Quote')).toHaveLength(2)
    expect(used.every(s => byId.has(s))).toBe(true)
    // Two lists, and the numbered one starts where the writer's did.
    const numbers = await xml('word/numbering.xml')
    const known = tags(numbers, 'w:num').map(n => n.getAttribute('w:numId'))
    expect(tags(document, 'w:numId').map(n => n.getAttribute('w:val'))).toEqual(['1', '1', '2'])
    expect(known).toEqual(['1', '2'])
    expect(tags(numbers, 'w:startOverride').map(n => n.getAttribute('w:val'))).toEqual(['3'])
    for (const part of tags(await xml('[Content_Types].xml'), 'Override'))
      expect(await read(part.getAttribute('PartName')!.slice(1))).not.toBeNull()
    for (const name of ['word/header1.xml', 'word/settings.xml', 'docProps/core.xml', 'docProps/app.xml', '_rels/.rels', 'word/_rels/document.xml.rels'])
      await xml(name)
  })
})

describe('e-book', () => {
  const book = (more: Partial<Project> = {}, choice = every) => {
    const from = story(more)
    return toEpub(manuscriptOf(from, choice), from.art)
  }
  it('starts with its kind, uncompressed, so readers know it', async () => {
    const bytes = Buffer.from(await (await book()).arrayBuffer())
    expect(bytes.readUInt16LE(8)).toBe(0)
    expect(bytes.subarray(30, 58).toString()).toBe('mimetypeapplication/epub+zip')
  })
  it('says what it is, and has every file it lists', async () => {
    const { read, text, xml } = await open(await book())
    expect(await text('META-INF/container.xml')).toContain('full-path="OEBPS/package.opf"')
    const opf = await xml('OEBPS/package.opf')
    expect(tags(opf, 'dc:title')[0].textContent).toBe('Salt & <Tide>')
    expect(tags(opf, 'dc:creator')[0].textContent).toBe('Zoë “Zed” Ångström')
    expect(tags(opf, 'dc:language')[0].textContent).toBe('en')
    const items = tags(opf, 'item')
    for (const item of items) expect(await read(`OEBPS/${item.getAttribute('href')}`)).not.toBeNull()
    const ids = items.map(i => i.getAttribute('id'))
    expect(tags(opf, 'itemref').map(i => i.getAttribute('idref'))).toEqual(['cover', 'title', 'chapter-1', 'chapter-2', 'chapter-3'])
    expect(ids).toEqual(expect.arrayContaining(['cover', 'title', 'chapter-1', 'chapter-3']))
    const cover = items.find(i => i.getAttribute('properties') === 'cover-image')!
    expect(Buffer.from((await read(`OEBPS/${cover.getAttribute('href')}`))!).toString('base64')).toBe(DOT)
  })
  it('keeps the words and their formatting', async () => {
    const { text, xml } = await open(await book())
    await xml('OEBPS/chapter-1.xhtml')
    const page = await text('OEBPS/chapter-1.xhtml')
    expect(page).toContain('<h3>A letter</h3><p>She said the tide was <em>never</em> <strong>late</strong>, and he was not so sure.<br/>Next line.</p><blockquote><p>Dear Wren,</p><p>come &amp; see &lt;me&gt;.</p></blockquote><hr/><p>After.</p><hr/>')
    expect(page).toContain('Ünï çödé, Привет, 日本語, 🌊.')
    expect(page).toContain('<ol start="3"><li><p>Rope</p></li><li><p>Wax</p><ul><li><p>red</p></li></ul></li></ol>')
  })
  it('lists its chapters, and scenes when they have names', async () => {
    const { xml } = await open(await book({}, { from: 2, to: 3, sceneTitles: true }))
    const links = tags(await xml('OEBPS/nav.xhtml'), 'a').map(a => [a.getAttribute('href'), a.textContent])
    expect(links).toEqual([
      ['chapter-2.xhtml', 'Chapter two'], ['chapter-2.xhtml#scene-1', 'Night'],
      ['chapter-3.xhtml', '3. Dawn'], ['chapter-3.xhtml#scene-1', 'End'],
    ])
    expect(tags(await xml('OEBPS/chapter-2.xhtml'), 'h2')[0].getAttribute('id')).toBe('scene-1')
  })
  it('does without a writer, a cover it can’t use, or any chapters', async () => {
    const { xml } = await open(await book({ author: undefined, art: 'https://example.com/a.png', parts: [] }))
    const opf = await xml('OEBPS/package.opf')
    expect(tags(opf, 'dc:creator')).toHaveLength(0)
    expect(tags(opf, 'item').map(i => i.getAttribute('id'))).toEqual(['nav', 'style', 'title'])
    expect(tags(await xml('OEBPS/nav.xhtml'), 'li')).toHaveLength(1)
  })
})

describe('odd text', () => {
  it('leaves out what XML can’t hold, and never lets a tag through', async () => {
    const odd = story({
      title: 'A\u0000B\ud800',
      parts: [{ id: 'p', title: '', chapters: [chapter(1, '"]]><x>', [['s', '<p onclick="x()">a\u0001b<script>alert(1)</script><img src=x onerror=y> 1 < 2</p>loose<p>&#x41;&#0;&bogus;']])] }],
    })
    const word = await open(await toWord(manuscriptOf(odd, every)))
    expect((await word.xml('word/document.xml')).documentElement.textContent).toContain('ab 1 < 2')
    const epub = await open(await toEpub(manuscriptOf(odd, every)))
    await epub.xml('OEBPS/package.opf')
    await epub.xml('OEBPS/nav.xhtml')
    await epub.xml('OEBPS/chapter-1.xhtml')
    expect(await epub.text('OEBPS/chapter-1.xhtml')).toContain('<p>ab 1 &lt; 2</p><p>loose</p><p>A&amp;bogus;</p>')
  })
  it('sets Arabic from right to left', async () => {
    const arabic = story({ parts: [{ id: 'p', title: '', chapters: [chapter(1, 'الباب', [['s', '<p>كان البحر هادئا في تلك الليلة.</p>']])] }] })
    const epub = await open(await toEpub(manuscriptOf(arabic, every)))
    expect(await epub.text('OEBPS/chapter-1.xhtml')).toContain('lang="ar" xml:lang="ar" dir="rtl"')
    const word = await open(await toWord(manuscriptOf(arabic, every)))
    expect(await word.text('word/styles.xml')).toContain('<w:bidi/>')
  })
  it('tells languages apart, and says nothing when it can’t', () => {
    expect(languageOf('Elle était dans le jardin avec les enfants, et il ne disait pas un mot.')).toBe('fr')
    expect(languageOf('Він пішов до моря і більше не повернувся їсти.')).toBe('uk')
    expect(languageOf('海は静かだった。')).toBe('ja')
    expect(languageOf('Zzyzx qwrt.')).toBeUndefined()
  })
})
