import type { Chapter, Part, Scene } from './types'
import { countWords, toHtml, uid } from './text'

/** One paragraph of a file, or a picture or line standing where one would be. */
export interface Block {
  text: string
  /** The same words with their italics and bold, where the file had any. */
  html?: string
  /** 0 is the title of the book, 1 the biggest heading, then smaller ones. */
  level?: number
  centred?: boolean
  picture?: boolean
}

export interface Book {
  title: string
  author: string
  parts: Part[]
  /** Blocks before the first heading, where covers and names are found. */
  front: Block[]
}

const COUNT =
  '(?:\\d+|[ivxlc]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ]\\w+)?|the (?:first|second|third|last|end))'
/** “Chapter 4: The Door”, but not “Part of him wanted to stay.” */
const NUMBERED = new RegExp(
  `^(chapter|part|book|act)\\s+${COUNT}\\b(?:\\s*[:.–—-]\\s*(.{0,80})|\\s+(\\p{Lu}.{0,60}[^.,;]))?$`,
  'iu',
)
const NAMED = /^(prologue|epilogue|interlude|conclusion|afterword)(?:\s*[:.–—-]\s*.{0,80})?$/i
const NUMERAL = /^(?:m{0,3}(?:cm|cd|d?c{0,3})(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})|\d{1,3})\.?$/i
const BREAK = /^(?:\*\s*\*\s*\*|\*{1,}|-{3,}|#|~{3,}|[–—]|[•·⁂❦§]+)$/
const CONTENTS = /^(?:table of )?contents$/i
const RIGHTS = /©|\(c\)\s*\d{4}|copyright|all rights reserved|\bisbn\b/i

const bare = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\d]+/gu, ' ')
    .trim()

/** Headings typed in capitals, set the way the rest of the app writes titles. */
function calm(title: string) {
  const text = title.replace(/\s+/g, ' ').trim()
  if (text.length < 4 || text !== text.toUpperCase() || text === text.toLowerCase()) return text
  const small = new Set('a an and at by for from in of on or the to with'.split(' '))
  return text
    .split(' ')
    .map((word, i) => {
      const low = word.toLowerCase()
      if (i && small.has(low)) return low
      if (word.length > 1 && NUMERAL.test(word)) return word
      return low.replace(/\p{L}/u, c => c.toUpperCase())
    })
    .join(' ')
}

/** Plain text or Markdown, one block a line. */
export function textBlocks(text: string): Block[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const heading = line.match(/^(#{1,6})\s+(.+)$/)
      return heading ? { text: heading[2].trim(), level: heading[1].length } : { text: line }
    })
}

/** Files without real headings often still say “Chapter 1” on a line of its own. */
function markHeadings(blocks: Block[]): Block[] {
  if (blocks.some(b => b.level && b.text)) return blocks
  return blocks.map(b => {
    const numbered = b.text.match(NUMBERED)
    if (numbered) return { ...b, level: /^(part|book|act)$/i.test(numbered[1]) ? 1 : 2 }
    return NAMED.test(b.text) ? { ...b, level: 2 } : b
  })
}

const PERSON =
  /^\p{Lu}[\p{L}.’'-]*(?:\s+(?:(?:de|van|von|bin|al|la|le|der|den)\s+)*\p{Lu}[\p{L}.’'-]*){1,4}$/u
/** What Word writes when nobody told it a name. */
const NOBODY =
  /^(?:user|admin|administrator|owner|author|microsoft|windows|office|python-docx|unknown|hp|dell|lenovo|acer|asus|pc)\b/i

/** The writer's name, as printed on the first pages, else as the file has it. */
export function authorOf(front: Block[], saved = '') {
  const lines = front.flatMap(b => b.text.split('\n')).map(l => l.trim())
  for (const line of lines) {
    const by = line
      .match(/^(?:(?:written|a novel|a story|a book)\s+)?by[:\s]+(.{3,60})$/i)?.[1]
      .trim()
    if (by && PERSON.test(by)) return by
  }
  for (const [i, line] of lines.entries())
    if (/^(?:written )?by:?$/i.test(line) && PERSON.test(lines[i + 1] ?? '')) return lines[i + 1]
  for (const line of lines) {
    const right = line
      .match(
        /(?:©|\(c\)|copyright)[\s©\d,–-]*(?:by\s+)?(.{3,60}?)(?:[.,]|\s+all rights.*)?$/i,
      )?.[1]
      .trim()
    if (right && PERSON.test(right)) return right
  }
  return NOBODY.test(saved) ? '' : saved.trim()
}

/** Splits a file into parts, chapters and scenes. */
export function toBook(file: string, given: Block[], saved = { title: '', author: '' }): Book {
  let blocks = markHeadings(given)
  const heading = (b: Block) => Boolean(b.level && b.text)
  const printed = blocks.find(b => b.level === 0 && b.text)?.text
  blocks = blocks.filter(b => b.level !== 0 || !b.text)

  // One big heading above all the others is the name of the book.
  let title = printed ?? ''
  const first = blocks.findIndex(heading)
  const top = first < 0 ? 0 : Math.min(...blocks.filter(heading).map(b => b.level!))
  if (
    first >= 0 &&
    blocks[first].level === top &&
    blocks.filter(b => heading(b) && b.level === top).length === 1 &&
    blocks.some(b => heading(b) && b.level! > top) &&
    !NUMBERED.test(blocks[first].text)
  ) {
    title ||= blocks[first].text
    blocks = blocks.filter((_, i) => i !== first)
  }

  const start = blocks.findIndex(heading)
  const front = start < 0 ? blocks.slice(0, 12) : blocks.slice(0, start)
  const author = authorOf(front, saved.author)
  const name = file
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .trim()
  if (!title && saved.title) {
    const wanted = bare(saved.title)
    // Word keeps the title of whatever file this one was copied from, so it has to show up here too.
    if (
      wanted &&
      (bare(name).includes(wanted) || bare(front.map(b => b.text).join(' ')).includes(wanted))
    )
      title = saved.title
  }
  title = calm(title || name)

  // Title page, rights and contents are not part of the story. Anything else stays.
  if (start > 0) {
    const text = front.map(b => b.text).join(' ')
    const known = new Set([title, author, `by ${author}`].map(bare))
    const cover =
      (countWords(text) < 600 && (RIGHTS.test(text) || front.some(b => CONTENTS.test(b.text)))) ||
      front.every(b => !b.text || BREAK.test(b.text) || known.has(bare(b.text)))
    if (cover) blocks = blocks.slice(start)
  }

  const levels = [...new Set(blocks.filter(heading).map(b => b.level!))].sort()
  const chaptersOnTop = blocks.some(b => b.level === levels[0] && /^chapter\b/i.test(b.text))
  const partLevel = levels.length > 1 && !chaptersOnTop ? levels[0] : 0
  const chapterLevel = levels[partLevel ? 1 : 0] ?? 1

  interface Open {
    title: string
    /** Made for text that came before any chapter of its part. */
    loose?: boolean
    scenes: { title: string; blocks: Block[] }[]
  }
  const parts: { title: string; chapters: Open[] }[] = []
  const chapter = (name: string, loose = false) => {
    if (!parts.length) parts.push({ title: '', chapters: [] })
    const open: Open = { title: name, loose, scenes: [{ title: '', blocks: [] }] }
    parts[parts.length - 1].chapters.push(open)
    return open
  }
  const lastChapter = () => parts[parts.length - 1]?.chapters.slice(-1)[0]

  /** “IV” or “PART TWO” on the lines above a heading belongs to the heading. */
  const dropLabel = () => {
    const scenes = lastChapter()?.scenes
    while (scenes) {
      const lines = scenes[scenes.length - 1].blocks
      if (!lines.length) {
        // An ornament under the label had already started another scene.
        if (scenes.length < 2) return
        scenes.pop()
        continue
      }
      const { text, centred } = lines[lines.length - 1]
      const label =
        NUMERAL.test(text) ||
        NUMBERED.test(text) ||
        (centred && (NAMED.test(text) || (text === text.toUpperCase() && /^\p{L}+$/u.test(text))))
      if (!label) return
      lines.pop()
    }
  }

  for (const block of blocks) {
    const { text } = block
    if (heading(block)) {
      dropLabel()
      const name = calm(text)
      if (block.level === partLevel) parts.push({ title: name, chapters: [] })
      else if (block.level! <= chapterLevel) {
        const label = name.match(NUMBERED)
        chapter((label && (label[2] || label[3])) || name)
      } else (lastChapter() ?? chapter('Chapter one')).scenes.push({ title: name, blocks: [] })
      continue
    }
    if (!text && !block.picture) continue
    const open =
      lastChapter() ??
      (text
        ? chapter(
            parts[parts.length - 1]?.title || (levels.length ? 'Opening' : 'Chapter one'),
            true,
          )
        : undefined)
    if (!open) continue
    const scene = open.scenes[open.scenes.length - 1]
    if (!text || BREAK.test(text)) {
      if (scene.blocks.length) open.scenes.push({ title: '', blocks: [] })
    } else scene.blocks.push(block)
  }

  // “The End” is not a scene of its own.
  const final = lastChapter()?.scenes
  while (final?.length) {
    const { blocks: lines } = final[final.length - 1]
    if (lines.length && /^[\s–—*-]*(?:the )?end[\s–—*.-]*$/i.test(lines[lines.length - 1].text))
      lines.pop()
    if (lines.length || final.length < 2) break
    final.pop()
  }

  for (const part of parts) {
    // A place and date under the name of a part opens its first chapter.
    const [opening, next] = part.chapters
    if (part.title && opening?.loose && next) {
      const lines = opening.scenes.flatMap(s => s.blocks)
      if (countWords(lines.map(b => b.text).join(' ')) < 60) {
        next.scenes[0].blocks.unshift(...lines)
        part.chapters.shift()
      }
    }
    part.chapters = part.chapters.filter(c => !CONTENTS.test(c.title))
  }

  const scene = (from: Open['scenes'][number], i: number): Scene => {
    const words = countWords(from.blocks.map(b => b.text).join(' '))
    return {
      id: uid('scene'),
      title: from.title || `Scene ${i + 1}`,
      html: from.blocks.map(b => (b.html ? `<p>${b.html}</p>` : toHtml([b.text]))).join(''),
      words,
      place: '',
      who: [],
      when: '',
      status: words ? 'done' : 'outline',
    }
  }
  const finished = parts
    .map(
      (part, p): Part => ({
        id: uid('part'),
        title: part.title || (parts.length > 1 ? 'Opening' : `Part ${p ? p + 1 : 'one'}`),
        chapters: part.chapters.map((c): Chapter => {
          const scenes = c.scenes.filter(s => s.blocks.length)
          return {
            id: uid('chapter'),
            title: c.title,
            summary: '',
            goal: 2400,
            scenes: (scenes.length ? scenes : c.scenes.slice(0, 1)).map(scene),
          }
        }),
      }),
    )
    .filter(part => part.chapters.length)

  return { title, author, parts: finished, front }
}
