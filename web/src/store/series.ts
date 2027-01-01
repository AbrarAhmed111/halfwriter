import type { Chapter, Follows, Project, Stand, Way } from '@/utils/types'

type Books = Record<string, Project>
type Linked = Pick<Project, 'id' | 'follows'>
export interface Related<T = Stand> {
  book: Project
  way: T
}

/** Where a book stands to another of its series. One that comes after the last book comes after all of them. */
export const wayTo = (follows: Follows, book: string): Stand =>
  book === follows.book ? follows.way : (follows.rest?.[book] ?? follows.way)

/** Which side of the other book a chapter is on. */
export const sideOf = (way: Stand, past: boolean): Way => (way === 'both' ? (past ? 'before' : 'after') : way)

export const goesBothWays = (follows?: Follows) =>
  Boolean(follows && [follows.way, ...Object.values(follows.rest ?? {})].includes('both'))

/** Whether a chapter is set before the other book. The mark only counts in a story that goes both ways. */
export const isPast = (project: Project, chapter?: Chapter) => Boolean(chapter?.past && goesBothWays(project.follows))

/** The book this one belongs with, the one that belongs with, and so on. */
export function relatedBooks({ id, follows }: Linked, books: Books): Related[] {
  const found: Related[] = []
  const seen = new Set([id])
  for (let next = follows; next && !seen.has(next.book); ) {
    const book = books[next.book]
    if (!book) break
    seen.add(book.id)
    found.push({ book, way: wayTo(follows!, book.id) })
    next = book.follows
  }
  return found
}

/** A book with every book it builds on, in the order they were written. */
export const seriesOf = (book: Project, books: Books) => [...relatedBooks(book, books).map(r => r.book).reverse(), book]

/** Books a story can be connected to: the last of each series, and none that would go round in a circle. */
export function connectable(books: Books, project?: Project) {
  const open = Object.values(books).filter(
    b => b.id !== project?.id && (!b.binned || b.id === project?.follows?.book) && !(project && relatedBooks(b, books).some(r => r.book.id === project.id)),
  )
  const inner = new Set(open.flatMap(b => relatedBooks(b, books).map(r => r.book.id)))
  return open
    .filter(b => !inner.has(b.id) || b.id === project?.follows?.book)
    .sort((a, b) => b.editedAt - a.editedAt)
}

/** Points a story at books that moved to another id. */
export function rehome(story: Project, ids: Map<string, string>): Project {
  const { follows } = story
  if (!follows) return story
  const to = (id: string) => ids.get(id) ?? id
  const key = (k: string) => {
    const at = k.indexOf('/')
    return `${to(k.slice(0, at))}${k.slice(at)}`
  }
  const moved: Follows = {
    ...follows,
    book: to(follows.book),
    ...(follows.rest && { rest: Object.fromEntries(Object.entries(follows.rest).map(([k, way]) => [to(k), way])) }),
    ...(follows.apart && { apart: follows.apart.map(key) }),
  }
  return {
    ...story,
    follows: moved,
    entities: story.entities.map(e => (e.from ? { ...e, from: e.from.map(l => ({ ...l, book: to(l.book) })) } : e)),
  }
}
