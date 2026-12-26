import type { Made } from './ais'
import { nameTest } from './names'
import { toParagraphs, uid } from './text'
import type {
  Entity,
  EntityKind,
  Project,
  StoryEvent,
  ThreadStatus,
} from './types'

/** The parts of a story that reading it can fill in. */
export type Draft = Pick<
  Project,
  'parts' | 'entities' | 'events' | 'threads' | 'genre'
>

export const blankDraft = (): Draft => ({
  parts: [],
  entities: [],
  events: [],
  threads: [],
  genre: '',
})

/** One thing the co-writer noticed, a line of its reply. Nothing in it can be trusted to be there. */
export type Find = { kind: string } & Record<string, unknown>

const KINDS: Record<string, EntityKind> = {
  person: 'character',
  place: 'location',
  thing: 'item',
  group: 'faction',
  rule: 'lore',
}
const SEASONS = ['Winter', 'Spring', 'Summer', 'Autumn'] as const
const STATUSES: ThreadStatus[] = ['active', 'unresolved', 'dormant', 'resolved']

const line = (value: unknown, max = 600) =>
  typeof value === 'string'
    ? value.replace(/\s+/g, ' ').trim().slice(0, max)
    : ''
const list = (value: unknown, max = 8) =>
  Array.isArray(value)
    ? value
        .map(v => line(v, 80))
        .filter(Boolean)
        .slice(0, max)
    : []
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const namesOf = (e: Pick<Entity, 'name' | 'aliases' | 'from'>) => [
  e.name,
  ...e.aliases,
  ...(e.from ?? []).flatMap(l => [l.name, ...l.aliases]),
]

const chaptersIn = (draft: Draft) =>
  draft.parts.flatMap(p => p.chapters).filter(c => !c.archived)

/** Reads a reply, one find a line. Skips what isn't one. */
export function readFinds(text: string): Find[] {
  return text.split('\n').flatMap(l => {
    const from = l.indexOf('{')
    const to = l.lastIndexOf('}')
    if (from < 0 || to < from) return []
    try {
      const find = JSON.parse(l.slice(from, to + 1))
      return find && typeof find.kind === 'string' ? [find] : []
    } catch {
      return []
    }
  })
}

/** Notes which chapters and scenes each entry is in. Changes the draft it is given. */
export function settle(draft: Draft, only: Entity[] = draft.entities) {
  const tests = only.map(entity => ({
    entity,
    test: nameTest(namesOf(entity)),
  }))
  const places = draft.entities
    .filter(e => e.kind === 'location')
    .map(e => ({ name: e.name, test: new RegExp(nameTest(namesOf(e)), 'gu') }))
  const chapters = chaptersIn(draft)
  tests.forEach(({ entity }) => (entity.appears = []))
  chapters.forEach((chapter, c) => {
    for (const scene of chapter.scenes) {
      const text = toParagraphs(scene.html).join('\n')
      for (const { entity, test } of tests) {
        const here = test.test(text)
        if (here && entity.appears[entity.appears.length - 1] !== c + 1)
          entity.appears.push(c + 1)
        if (entity.kind !== 'character')
          scene.who = scene.who.filter(id => id !== entity.id)
        else if (here && !scene.who.includes(entity.id))
          scene.who.push(entity.id)
      }
      if (scene.place) continue
      const most = places
        .map(p => ({ name: p.name, times: text.match(p.test)?.length ?? 0 }))
        .sort((a, b) => b.times - a.times)[0]
      if (most?.times) scene.place = most.name
    }
  })
}

/**
 * Adds what the co-writer noticed. Changes the draft it is given. Fills gaps and adds
 * entries, but `mine` keeps everything the writer may have edited since. `ai` is who noticed.
 */
export function learn(
  draft: Draft,
  finds: Find[],
  {
    dropped = [],
    mine = false,
    ai,
  }: { dropped?: string[]; mine?: boolean; ai?: Made } = {},
) {
  const chapters = chaptersIn(draft)
  const chapterNo = (value: unknown) => {
    const n = Number(value)
    return Number.isInteger(n) && n >= 1 && n <= chapters.length ? n : 0
  }
  const find = (names: string[]) =>
    draft.entities.find(e => namesOf(e).some(n => names.some(m => same(n, m))))
  const changed = new Set<Entity>()

  for (const f of finds) {
    const kind = Object.hasOwn(KINDS, f.kind) ? KINDS[f.kind] : undefined
    if (kind) {
      const name = line(f.name, 80)
      if (!name) continue
      const names = [name, ...list(f.aliases)].filter(
        (n, i, all) => all.findIndex(m => same(m, n)) === i,
      )
      if (names.some(n => dropped.some(d => same(d, n)))) continue
      const by = ai && { ai }
      let entity =
        find([name]) ?? (kind === 'character' ? find(names) : undefined)
      const role = line(f.role, 80)
      const summary = line(f.summary)
      if (!entity) {
        entity = {
          id: uid(kind),
          kind,
          name,
          aliases: [],
          role,
          summary,
          traits: list(f.traits),
          appears: [],
          ...by,
        }
        draft.entities.push(entity)
        entity = draft.entities[draft.entities.length - 1]
      } else if (!mine) {
        entity.kind = kind
        entity.role = role || entity.role
        entity.summary = summary || entity.summary
        entity.traits = list(f.traits)
        Object.assign(entity, by)
      } else {
        // What the writer wrote stays theirs, so only a gap that gets filled counts.
        if ((!entity.role && role) || (!entity.summary && summary))
          Object.assign(entity, by)
        entity.role ||= role
        entity.summary ||= summary
        if (!entity.traits.length) entity.traits = list(f.traits)
      }
      for (const n of names) if (!find([n])) entity.aliases.push(n)
      changed.add(entity)
    } else if (f.kind === 'story') {
      if (!draft.genre || draft.genre === 'Imported')
        draft.genre = line(f.genre, 40)
    } else if (f.kind === 'chapter') {
      const chapter = chapters[chapterNo(f.n) - 1]
      if (chapter && !chapter.summary) chapter.summary = line(f.summary)
    } else if (f.kind === 'question') {
      const beats = (Array.isArray(f.beats) ? f.beats : [])
        .map(b => ({
          chapter: chapterNo(b?.chapter),
          text: line(b?.text, 200),
        }))
        .filter(b => b.chapter && b.text)
        .sort((a, b) => a.chapter - b.chapter)
      const name = line(f.name, 80)
      if (!name || !beats.length || draft.threads.some(t => same(t.name, name)))
        continue
      draft.threads.push({
        id: uid('thread'),
        name,
        question: line(f.question, 200),
        status: STATUSES.find(s => s === f.status) ?? 'active',
        beats,
        note: '',
        ...(ai && { ai }),
      })
    } else if (f.kind === 'event') {
      const title = line(f.title, 100)
      const season = SEASONS.find(s => same(s, line(f.season)))
      const chapter = chapterNo(f.chapter)
      // The timeline can only place what has a year, and stories don't always give one.
      if (!title || !season || !chapter || !Number.isInteger(f.year)) continue
      if (draft.events.some(e => same(e.title, title))) continue
      const event: StoryEvent = {
        id: uid('event'),
        title,
        detail: line(f.detail, 300),
        year: f.year as number,
        season,
        day: line(f.day, 40),
        chapter,
        who: list(f.who).flatMap(n => find([n])?.id ?? []),
        place: line(f.place, 80),
        ...(ai && { ai }),
      }
      draft.events.push(event)
    }
  }
  // The timeline reads them in story order.
  const when = (e: StoryEvent) => e.year * 4 + SEASONS.indexOf(e.season)
  draft.events.sort((a, b) => when(a) - when(b))
  if (changed.size) settle(draft, [...changed])
}
