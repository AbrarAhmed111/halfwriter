import { lastChapter } from '@/review/clues'
import { shiftDay, wordsOn } from './days'
import { chaptersOf, chapterWords, ending, locate, plansOf, projectWords, toParagraphs } from './text'
import type { Entity, Issue, Plan, Project, Thread } from './types'

/** The most of anything Home shows. It is a place to start from, not a list to work through. */
const MOST = 3
const FACES = 4

export type Loose = { kind: 'issue'; issue: Issue } | { kind: 'question'; thread: Thread; last: number }

/** What waits in a story: what doesn't match first, then the questions that were left alone the longest. */
export function looseEnds(project: Project): { shown: Loose[]; issues: number; questions: number } {
  const issues = project.issues.filter(i => i.status === 'open')
  const threads = project.threads
    .filter(t => t.status !== 'resolved' && !t.unclear)
    .map(thread => ({ kind: 'question' as const, thread, last: lastChapter(project, thread) }))
    // One that no page mentions yet can't have been forgotten.
    .sort((a, b) => (a.last || Infinity) - (b.last || Infinity) || 0)
  // A question keeps a place, however many mismatches there are.
  const room = threads.length ? MOST - 1 : MOST
  const first = issues.slice(0, room).map(issue => ({ kind: 'issue' as const, issue }))
  return { shown: [...first, ...threads.slice(0, MOST - first.length)], issues: issues.length, questions: threads.length }
}

/** What is planned from the next chapter on. `empty` is the next chapter's number when nothing is planned for it. */
export function comingUp(project: Project): { empty?: number; plans: Plan[] } {
  const chapters = chaptersOf(project)
  const written = chapters.reduce((last, c, i) => (chapterWords(c) > 0 ? i + 1 : last), 0)
  if (!written) return { plans: [] }
  const next = written + 1
  const plans = plansOf(project).filter(p => p.status !== 'rejected' && p.kind !== 'secret' && (!p.chapter || p.chapter >= next))
  const empty = plans.some(p => p.chapter === next) || (project.planned > 0 && next > project.planned) ? undefined : next
  return { empty, plans: plans.slice(0, empty ? MOST - 1 : MOST) }
}

/** The last seven days, today last. Nothing when none of them has words. */
export function weekOf(project: Pick<Project, 'days'>, today: string) {
  const days = Array.from({ length: 7 }, (_, i) => shiftDay(today, i - 6)).map(day => ({ day, words: Math.max(0, wordsOn(project, day)) }))
  return days.some(d => d.words) ? days : []
}

/** Where the writer stopped: the place, its last lines and who is there. */
export function stoppedAt(project: Project): { place: ReturnType<typeof locate>; lines: string[]; people: Entity[] } {
  const place = locate(project, project.current)
  return {
    place,
    lines: place && projectWords(project) ? ending(toParagraphs(place.scene.html)) : [],
    people: project.entities.filter(e => e.kind === 'character' && place?.scene.who.includes(e.id)).slice(0, FACES),
  }
}
