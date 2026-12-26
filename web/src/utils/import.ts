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

export const sampleManuscript = `# The Salt Letters

## Low Water

The first letter came up with the tide, folded small and sealed with candle wax, and Wren Abbot thought it was a razor clam until she stepped on it.

She read it standing in the mud. It was addressed to her aunt. Her aunt had been dead since March, and the ink had not run.

* * *

At the net loft Halden was mending the same net he had been mending all week. Wren put the letter on the bench in front of him.

"That's Ines's hand," said Halden. He did not touch it. "Where did you get that?"

"Skerry Point," said Wren.

He got up and shut the door, and only then did he look at it again.

## The Postmaster

There had been no post from Skerry Point in nineteen years. Mr Tull said so twice, once to Wren and once to the wall behind her.

"Letters go in at Carrow," said Tull. "They come out at Carrow. That's all I know about letters."

Wren asked him who had the key before he did. Tull straightened his stamps. He had a great many stamps, and it took him some time.

## Ines

Ines had taught her to swim, to swear and to gut a mackerel, in that order. She had never once mentioned Skerry Point. Wren went through the house in Carrow drawer by drawer, looking for the place where not mentioning it had left a mark.

* * *

It was in the tea caddy. Nineteen stubs of candle wax, and a tide table for the coming year with one night circled.

Halden came to the back door without knocking. "Don't go," he said. He was looking at the tide table and not at Wren. "Whatever she's asking you for. She asked me first."

## The Causeway

At low water you could walk from Carrow to Skerry Point in forty minutes, if you left on time and did not stop to look at anything.

Wren left on time. Halfway across she turned round, and there was a light in the net loft, and Halden standing in front of it with his hand up. She could not tell whether he was waving or counting.
`
