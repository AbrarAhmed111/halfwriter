import { emptyProject } from '@/data'
import { blankDraft, settle, type Draft } from './learn'
import { textBlocks, toBook, type Block, type Book } from './manuscript'
import { findNames } from './names'
import { countWords, toParagraphs } from './text'
import type { Project } from './types'

export interface Found extends Draft {
  title: string
  author: string
  /** The picture on the front, as a data address. */
  art?: string
  words: number
}

function found(book: Book): Found {
  const paragraphs = book.parts
    .flatMap(p => p.chapters)
    .flatMap(c => c.scenes)
    .flatMap(s => toParagraphs(s.html))
  const draft: Found = {
    ...blankDraft(),
    title: book.title,
    author: book.author,
    parts: book.parts,
    words: countWords(paragraphs.join(' ')),
    entities: findNames(paragraphs),
  }
  settle(draft)
  return draft
}

/** Splits Markdown or plain text into chapters and scenes, and lists its names. */
export const parseManuscript = (file: string, text: string): Found =>
  found(toBook(file, textBlocks(text)))

/** The same for a Word file, with its cover and the writer's name. */
export async function parseWord(file: File): Promise<Found> {
  const { coverFrom, readDocx } = await import('./docx')
  const { blocks, title, author, pictures } = await readDocx(file)
  const result = found(toBook(file.name, blocks, { title, author }))
  const heading = (b: Block) => Boolean(b.level && b.text)
  const story = blocks.findIndex(heading)
  // Without headings, only what stands above the first lines can be a cover.
  const end = story < 0 ? blocks.findIndex(b => b.text) : story
  result.art = await coverFrom(pictures.filter(p => p.before <= end).map(p => p.file))
  return result
}

/** The finished story, without the names the writer unticked. */
export function toProject(found: Found, id: string, dropped: string[]): Project {
  const { title, author, art, words, parts, genre, events, threads } = found
  const base = emptyProject(id, title.trim() || 'Untitled story', genre || 'Imported')
  const chapters = parts.flatMap(p => p.chapters)
  const gone = new Set(found.entities.filter(e => dropped.includes(e.name)).map(e => e.id))
  const lost = new Set(found.entities.filter(e => gone.has(e.id)).map(e => e.name))
  const stay = (ids: string[]) => ids.filter(i => !gone.has(i))
  return {
    ...base,
    ...(author.trim() && { author: author.trim() }),
    ...(art && { art }),
    target: Math.max(80_000, Math.ceil(words / 10_000) * 10_000),
    planned: Math.max(30, chapters.length),
    parts: parts.length
      ? parts.map(p => ({
          ...p,
          chapters: p.chapters.map(c => ({
            ...c,
            scenes: c.scenes.map(s => ({
              ...s,
              who: stay(s.who),
              place: lost.has(s.place) ? '' : s.place,
            })),
          })),
        }))
      : base.parts,
    current: chapters[chapters.length - 1]?.scenes.slice(-1)[0]?.id ?? base.current,
    entities: found.entities.filter(e => !gone.has(e.id)),
    events: events.map(e => ({ ...e, who: stay(e.who) })),
    threads,
  }
}
