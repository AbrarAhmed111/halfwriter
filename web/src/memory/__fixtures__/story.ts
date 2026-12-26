import { emptyProject } from '@/data'
import { toHtml } from '@/utils/text'
import type { Chapter, Entity, EntityKind, Project } from '@/utils/types'

export const entry = (kind: EntityKind, name: string, summary: string, more: Partial<Entity> = {}): Entity => ({
  id: name.split(' ')[0].toLowerCase(), kind, name, aliases: [], role: '', summary, traits: [], appears: [], ...more,
})

const filler = (n: number) =>
  `The tide came in for day ${n} and the ferry timetable was changed again by somebody in an office who had never seen a ferry.`

const scene = (id: string, title: string, paragraphs: string[], who: string[] = []) => ({
  id, title, html: toHtml(paragraphs), words: paragraphs.join(' ').split(/\s+/).length, who, place: '', status: 'drafting',
})

/** Forty planned chapters, twelve written. John dies in 40, Mara did it, and readers learn that in 35. */
export function novel(more: Partial<Project> = {}): Project {
  const base = emptyProject('novel', 'The Long Tide', 'Mystery')
  const blank = base.parts[0].chapters[0]
  const chapters = Array.from({ length: 12 }, (_, i) => {
    const n = i + 1
    const paragraphs =
      n === 2
        ? ['John met Mara on the harbour steps. She was mending a net and did not look up.', '“You’re late,” said Mara. “I’m John,” he said.']
        : n === 5
          ? ['The kitchen was cold.', 'John put the letter on the table. Mara read it twice and folded it small.', 'Neither of them mentioned the harbour.']
          : n === 8
            ? ['Old Fenn polished the lighthouse lamp and talked to the gulls.', filler(8)]
            : [filler(n), filler(n + 100)]
    return {
      ...blank, id: `c${n}`, title: `Day ${n}`, summary: `Summary of day ${n}.`,
      scenes: [{ ...blank.scenes[0], ...scene(`c${n}s1`, `Morning ${n}`, paragraphs, n === 5 ? ['john', 'mara'] : []) }],
    } as Chapter
  })
  return {
    ...base,
    parts: [{ ...base.parts[0], chapters }],
    current: 'c5s1',
    planned: 45,
    entities: [
      entry('character', 'John Hale', 'A harbour pilot who cannot swim.', { wants: 'To be forgiven by his brother.', relationships: [{ to: 'mara', verb: 'is in love with', since: 'Chapter 2' }] }),
      entry('character', 'Mara Voss', 'Mends nets and keeps accounts.', { speech: 'Short sentences. Never answers a question directly.' }),
      entry('character', 'Fenn', 'Keeps the lighthouse.'),
      entry('faction', 'Guild of Salt', 'Taxes every catch in the northern ports.'),
    ],
    plans: [
      { id: 'death', text: 'John drowns off the harbour wall', kind: 'death', chapter: 40, who: ['john'] },
      { id: 'culprit', text: 'Mara cut the rope that would have saved John', kind: 'secret', chapter: 40, reveal: 35, who: ['mara', 'john'], knows: [{ who: 'mara' }, { who: 'fenn', from: 20 }] },
      { id: 'maybe', text: 'Fenn inherits a bakery in Lisbon', kind: 'event', status: 'proposed', chapter: 30, who: ['fenn'] },
      { id: 'no', text: 'John has a twin', kind: 'twist', status: 'rejected', who: ['john'] },
    ],
    decisions: [{ id: 'd1', text: 'The sea never speaks', reason: 'Too magical', date: 'May 1' }],
    ...more,
  }
}

/** The same story, too long to be sent whole. */
export function longer(): Project {
  const project = novel()
  const [part] = project.parts
  const words = Array.from({ length: 4_000 }, (_, i) => `gravel${i % 300}`)
  const pad = toHtml(Array.from({ length: 40 }, (_, i) => words.slice(i * 100, i * 100 + 100).join(' ')))
  const chapters = part.chapters.map(c => (c.id === 'c12' ? { ...c, scenes: [{ ...c.scenes[0], html: pad }] } : c))
  return { ...project, parts: [{ ...part, chapters }] }
}
