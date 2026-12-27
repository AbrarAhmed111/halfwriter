import { describe, expect, it } from '@jest/globals'
import { DOMParser } from '@xmldom/xmldom'
import { readDocx } from '../docx'
import { parseManuscript, toProject } from '../import'
import { learn, readFinds } from '../learn'
import { authorOf, toBook, type Block } from '../manuscript'

Object.assign(global, { DOMParser })

/** A zip that stores its files as they are, which is all the reader needs to be shown. */
function zip(files: Record<string, string>) {
  const chunks: Buffer[] = []
  const list: Buffer[] = []
  let at = 0
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(name.length, 26)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt32LE(data.length, 20)
    entry.writeUInt16LE(name.length, 28)
    entry.writeUInt32LE(at, 42)
    chunks.push(local, Buffer.from(name), data)
    list.push(entry, Buffer.from(name))
    at += 30 + name.length + data.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(files).length, 10)
  end.writeUInt32LE(at, 16)
  return new Blob([Buffer.concat([...chunks, ...list, end])])
}
const word = (body: string) =>
  zip({
    'word/document.xml': `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="mc"><w:body>${body}</w:body></w:document>`,
    'word/styles.xml':
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:styleId="berschrift1"><w:name w:val="heading 1"/></w:style><w:style w:styleId="Mine"><w:name w:val="Mine"/><w:basedOn w:val="berschrift1"/></w:style></w:styles>',
  })

describe('reading a Word file', () => {
  it('keeps italics and finds headings through their style, in any language', async () => {
    const { blocks } = await readDocx(
      word(
        '<w:p><w:pPr><w:pStyle w:val="Mine"/></w:pPr><w:r><w:t>Low Water</w:t></w:r></w:p>' +
          '<w:p><w:r><w:t xml:space="preserve">She &lt;ran&gt; </w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>fast</w:t></w:r></w:p>',
      ),
    )
    expect(blocks.map(b => [b.level, b.text])).toEqual([
      [1, 'Low Water'],
      [undefined, 'She <ran> fast'],
    ])
    expect(blocks[1].html).toBe('She &lt;ran&gt; <em>fast</em>')
  })
  it('leaves out deleted words and second copies', async () => {
    const { blocks } = await readDocx(
      word(
        '<w:p><w:r><w:t>Kept</w:t></w:r><w:del><w:r><w:delText>gone</w:delText></w:r></w:del>' +
          '<mc:Fallback><w:r><w:t>twice</w:t></w:r></mc:Fallback></w:p>',
      ),
    )
    expect(blocks.map(b => b.text)).toEqual(['Kept'])
  })
  it('refuses what is not a Word file', async () => {
    await expect(readDocx(new Blob(['hello']))).rejects.toThrow()
  })
})

describe('splitting a book', () => {
  const p = (text: string, more: Partial<Block> = {}): Block => ({ text, ...more })
  const book = toBook(
    'draft-3.docx',
    [
      p('The Long Tide', { centred: true }),
      p('Ada Quill', { centred: true }),
      p('Copyright © 2026 Ada Quill'),
      p('Contents'),
      p('PART ONE'),
      p('PART ONE', { centred: true }),
      p('Out', { level: 1 }),
      p('Carrow, 1920'),
      p('I', { centred: true }),
      p('THE FIRST DAY', { level: 2 }),
      p('It rained.'),
      p('', { picture: true }),
      p('It stopped.'),
      p('II', { centred: true }),
      p('NIGHT', { level: 2 }),
      p('Dark.'),
      p('', { picture: true }),
      p('PART TWO', { centred: true }),
      p('', { picture: true }),
      p('Back', { level: 1 }),
      p('III', { level: undefined }),
      p('DAWN', { level: 2 }),
      p('Light.'),
      p('', { picture: true }),
      p('— End —'),
    ],
    { title: 'The Long Tide', author: 'User' },
  )
  it('finds the title and the writer on the first pages', () => {
    expect([book.title, book.author]).toEqual(['The Long Tide', 'Ada Quill'])
  })
  it('makes parts, chapters and scenes, without the numbers above them', () => {
    expect(book.parts.map(x => [x.title, x.chapters.map(c => c.title)])).toEqual([
      ['Out', ['The First Day', 'Night']],
      ['Back', ['Dawn']],
    ])
    expect(book.parts[0].chapters[0].scenes.map(s => s.html)).toEqual([
      '<p>Carrow, 1920</p><p>It rained.</p>',
      '<p>It stopped.</p>',
    ])
    expect(book.parts[0].chapters[1].scenes[0].html).toBe('<p>Dark.</p>')
    expect(book.parts[1].chapters[0].scenes.map(s => s.html)).toEqual(['<p>Light.</p>'])
  })
  it('knows a typed heading from a sentence', () => {
    const { parts } = parseManuscript(
      'a.txt',
      'Chapter 1: Rain\nPart of him wanted to stay.\nChapter Two\nHe left.',
    )
    expect(parts[0].chapters.map(c => c.title)).toEqual(['Rain', 'Chapter Two'])
    expect(parts[0].chapters[0].scenes[0].html).toContain('Part of him')
  })
  it('keeps writing that comes before the first heading', () => {
    const { parts } = parseManuscript('a.txt', 'It began at sea.\n# One\nLand.\n# Two\nHome.')
    expect(parts.flatMap(x => x.chapters).map(c => c.scenes[0].html)).toContain(
      '<p>It began at sea.</p>',
    )
  })
  it('does not take a computer’s name for a writer’s', () => {
    expect(authorOf([], 'Microsoft Office User')).toBe('')
    expect(authorOf([{ text: 'by Ursula K. Le Guin' }], 'User')).toBe('Ursula K. Le Guin')
  })
})

describe('getting to know the people', () => {
  const text =
    'Among them lived a farmer named Thomas Hale, his wife Margaret, and their son, Kevin. Then Kevin left East Dundry.\n' +
    'That day Thomas said nothing. “Why?” asked Kevin. He came back to East Dundry in spring, and Kevin wept.\n' +
    'So Margaret waited, and Margaret looked at the road from East Dundry.'
  const found = parseManuscript('hale.txt', text)
  const by = (name: string) => found.entities.find(e => e.name === name)

  it('joins first names to full ones and tells people from places', () => {
    expect(by('Thomas Hale')).toMatchObject({
      kind: 'character',
      aliases: ['Thomas'],
      role: 'Farmer',
    })
    expect(by('Margaret')?.role).toBe('Wife')
    expect(by('East Dundry')?.kind).toBe('location')
    expect(by('Thomas')).toBeUndefined()
  })
  it('puts them in their scenes, and leaves out who was unticked', () => {
    const story = toProject(found, 'hale', ['Kevin'])
    const scene = story.parts[0].chapters[0].scenes[0]
    expect(scene.place).toBe('East Dundry')
    expect(scene.who).toEqual(expect.arrayContaining([by('Thomas Hale')!.id]))
    expect(scene.who).not.toContain(by('Kevin')!.id)
    expect(story.entities.some(e => e.name === 'Kevin')).toBe(false)
  })
  it('takes in what the AI noticed, and ignores what it got wrong', () => {
    const story = toProject(found, 'hale', [])
    story.entities.find(e => e.name === 'Margaret')!.summary = 'My own words.'
    const finds = readFinds(
      [
        '```json',
        '{"kind":"person","name":"Margaret","role":"Mother","summary":"Waits.","traits":["Patient"]}',
        '{"kind":"person","name":"Kevin","role":"Son"}',
        '{"kind":"thing","name":"The road","summary":"Leads out."}',
        '{"kind":"chapter","n":1,"summary":"Kevin leaves."}',
        '{"kind":"chapter","n":99,"summary":"No such chapter."}',
        '{"kind":"event","title":"He leaves","year":1920,"season":"Spring","chapter":1,"who":["Kevin","Nobody"]}',
        '{"kind":"event","title":"No year","season":"Spring","chapter":1}',
        '{"kind":"event","title":"No chapter","year":1920,"season":"Spring"}',
        '{"kind":"constructor","name":"x"}',
        '{"kind":"question","name":"Cut sho',
      ].join('\n'),
    )
    const ai = { provider: 'gemini' as const, model: 'gemini-2.5-flash-lite' }
    learn(story, finds, { mine: true, dropped: ['Kevin'], ai })
    expect(story.entities.find(e => e.name === 'Margaret')).toMatchObject({
      summary: 'My own words.',
      traits: ['Patient'],
    })
    expect(story.entities.find(e => e.name === 'The road')).toMatchObject({
      kind: 'item',
      appears: [1],
    })
    expect(story.parts[0].chapters[0].summary).toBe('Kevin leaves.')
    // Marked with who noticed it, so its icon can be shown.
    expect(story.entities.find(e => e.name === 'The road')?.ai).toEqual(ai)
    expect(story.events[0].ai).toEqual(ai)
    expect(story.events.map(e => [e.title, e.who.length])).toEqual([['He leaves', 1], ['No year', 0]])
    expect(story.threads).toEqual([])
  })
})
