import type { Follows, Project } from '@/utils/types'

/** Points a story at books that moved to another id. */
export function rehome(story: Project, ids: Map<string, string>): Project {
  const { follows } = story
  if (!follows) return story
  const to = (id: string) => ids.get(id) ?? id
  const key = (k: string) => {
    const at = k.indexOf('/')
    return `${to(k.slice(0, at))}${k.slice(at)}`
  }
  const moved: Follows = { ...follows, book: to(follows.book), ...(follows.apart && { apart: follows.apart.map(key) }) }
  return {
    ...story,
    follows: moved,
    entities: story.entities.map(e => (e.from ? { ...e, from: e.from.map(l => ({ ...l, book: to(l.book) })) } : e)),
  }
}
