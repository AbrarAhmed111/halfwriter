import { stampOf } from '@/memory/chunks'
import type { Section } from './types'

/** Something wrong with the file, in words for the writer. */
export class CannotRead extends Error {}

/** Reads one kind of file into text, with a # for each step down in its headings. Add a line here for a new kind. */
const readers: { test: RegExp; read: (file: File) => Promise<string> }[] = [
  { test: /\.(txt|md|markdown)$/i, read: file => file.text() },
  {
    test: /\.docx$/i,
    read: async file => {
      const { readDocx } = await import('@/utils/docx')
      const { blocks } = await readDocx(file)
      return blocks
        .filter(b => b.text)
        .map(b => (b.level === undefined ? b.text : `${'#'.repeat(Math.min(6, b.level + 1))} ${b.text.replace(/\s+/g, ' ')}`))
        .join('\n\n')
    },
  },
]
export const ACCEPT = '.txt,.md,.markdown,.docx'
/** What the account takes for one document: some eight hundred thousand words. */
const MOST = 5_000_000

export async function textOf(file: File): Promise<string> {
  const reader = readers.find(r => r.test.test(file.name))
  if (!reader)
    throw new CannotRead(
      /\.doc$/i.test(file.name)
        ? 'That’s an older kind of Word file. In Word, choose Save As and pick Word Document (.docx), then drop that file here.'
        : 'I can’t read that kind of file yet. Try a Word file (.docx) or a text file (.txt or .md), or paste the text.',
    )
  try {
    return clean(await reader.read(file))
  } catch (error) {
    console.error('The story bible could not be read:', error)
    throw new CannotRead('I couldn’t open that file. It may be damaged or locked with a password. Try saving a new copy, or paste the text.')
  }
}

/** The account can't store a null character, and half a letter breaks a request. */
export function clean(text: string) {
  const plain = text.replace(/^\uFEFF/, '').replace(/\0/g, '').replace(/\r\n?/g, '\n').toWellFormed().trim()
  if (plain.length > MOST) throw new CannotRead('That’s longer than I can take at once. Split it into two files.')
  return plain
}

/** Letters in one section at most. Small enough that a quote is easy to find again. */
const LONG = 2_400

const HASHES = /^(#{1,6})\s+(.+?)\s*#*$/
const BOLD = /^\*\*([^*]{1,90})\*\*:?$/
const RULE = /^(?:-{3,}|\*{3,}|_{3,}|={3,})$/

/** A line that looks like a heading in a file that has none marked: short, on its own, and no sentence. */
function looksLikeHeading(line: string, before: string | undefined, after: string | undefined) {
  if (line.length > 70 || !after?.trim() || /^[-*•\d]+[.)]?\s/.test(line) && !/^\d+(?:\.\d+)*[.)]?\s+\p{Lu}/u.test(line)) return false
  if (/^(?:chapter|part|act|book)\s+\S+/i.test(line) && !/[.!?]$/.test(line)) return true
  const alone = !before?.trim()
  if (alone && /^[^.!?]+:$/.test(line)) return true
  const letters = line.replace(/[^\p{L}]/gu, '')
  if (letters.length > 2 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()) return true
  return alone && !/[.!?,;:”"]$/.test(line) && line.split(/\s+/).length <= 8 && /^[\p{Lu}\d]/u.test(line)
}

/** Cuts a long text between paragraphs, or between sentences where a paragraph alone is too long. */
function pieces(text: string) {
  const parts = text.split(/\n+/).flatMap(p => (p.length <= LONG ? [p] : (p.match(/[\s\S]{1,2000}(?:[.!?…]["”’)]*\s+|\s+|$)/g) ?? [p])))
  const out: string[] = []
  let held = ''
  for (const part of parts) {
    if (held && held.length + part.length > LONG) {
      out.push(held)
      held = ''
    }
    held += (held ? '\n' : '') + part.trim()
  }
  return held ? [...out, held] : out
}

/** Splits a document where its headings are. Text without any is cut by length, so nothing is ever left out. */
export function sectionsOf(source: string): Section[] {
  const lines = source.split('\n').map(l => l.trim())
  const marked = lines.some(l => HASHES.test(l))
  const headings: { level: number; name: string }[] = []
  const sections: Section[] = []
  const seen = new Map<string, number>()
  let held: string[] = []

  const close = () => {
    const path = headings.map(h => h.name)
    for (const text of pieces(held.join('\n').replace(/\n{2,}/g, '\n').trim())) {
      const stamp = stampOf(`${path.join('\n')}\n\n${text}`)
      const again = seen.get(stamp) ?? 0
      seen.set(stamp, again + 1)
      sections.push({ id: again ? `${stamp}-${again + 1}` : stamp, path, text })
    }
    held = []
  }

  lines.forEach((line, i) => {
    if (RULE.test(line)) return
    const hashes = line.match(HASHES)
    const bold = line.match(BOLD)
    const found = hashes
      ? { level: hashes[1].length, name: hashes[2] }
      : bold
        ? { level: 7, name: bold[1] }
        : !marked && looksLikeHeading(line, lines[i - 1], lines[i + 1] || lines[i + 2])
          ? { level: /^\d+\.\d/.test(line) ? 2 : 1, name: line }
          : undefined
    if (!found) return void held.push(line)
    // A heading with nothing under it before the next one still names what follows.
    close()
    while (headings.length && headings[headings.length - 1].level >= found.level) headings.pop()
    headings.push({ level: found.level, name: found.name.replace(/\*\*|:$/g, '').trim() })
  })
  close()
  return sections
}

/** Groups what goes to the AI together: neighbours, up to about this many letters. */
export function packed<T>(items: T[], size: (item: T) => number, most: number, count = Infinity): T[][] {
  const out: T[][] = []
  let room = 0
  for (const item of items) {
    const needs = size(item)
    const last = out[out.length - 1]
    if (!last || needs > room || last.length >= count) {
      out.push([item])
      room = most - needs
    } else {
      last.push(item)
      room -= needs
    }
  }
  return out
}

/** Where in the document something stands, in words. */
export const placeOf = (section: Section | undefined) =>
  section?.path.length ? section.path.slice(-2).join(', ') : 'the opening'
