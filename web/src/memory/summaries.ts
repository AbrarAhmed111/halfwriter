import store from '@/store/store'
import { library } from '@/store/librarySlice'
import { chaptersOf, countWords, locate, toPlain } from '@/utils/text'
import type { Chapter, Project, Scene } from '@/utils/types'
import { compose } from '@/utils/writer'
import { stampOf } from './chunks'
import { keepUp } from './keep-up'

interface Text {
  text: string
  words: number
  stamp: string
}
const texts = new WeakMap<Chapter['scenes'], Text>()
/** The text of a chapter. Kept, because this is asked for all of a book after every change to one page. */
function textOf({ scenes }: Chapter) {
  let known = texts.get(scenes)
  if (!known) {
    const text = scenes.map(s => toPlain(s.html)).join('\n\n* * *\n\n')
    texts.set(scenes, (known = { text, words: countWords(text), stamp: stampOf(text) }))
  }
  return known
}
/** The most the server takes at once. A longer chapter loses its middle, never how it ends. */
const MOST = 59_000
export const shortened = (text: string) =>
  text.length <= MOST ? text : `${text.slice(0, MOST / 2)}\n[…]\n${text.slice(-MOST / 2)}`

/** Below this there is nothing to sum up. */
const SHORT = 80

/** Chapters without a summary, or with one made from a text that has changed since. One the author wrote is left alone. */
export const wantSummary = (project: Project) =>
  chaptersOf(project).filter(c => {
    const { words, stamp } = textOf(c)
    return words >= SHORT && (c.summary ? Boolean(c.summaryOf) && c.summaryOf !== stamp : true)
  })

/** About how many words the writer's AI would have to read for them. */
export const wordsToRead = (chapters: Chapter[]) => chapters.reduce((n, c) => n + Math.min(textOf(c).words, MOST / 5), 0)

/**
 * Whether to ask the author if summaries may be kept up to date. Asked once for each story: it spends their tokens,
 * and a book of one chapter has no use for them.
 */
export const mayAsk = (project: Project) =>
  project.summaries === undefined && chaptersOf(project).filter(c => textOf(c).words >= SHORT).length > 1 && wantSummary(project).length > 0

/** Has the writer's AI sum up those chapters, one at a time. Far chapters are remembered by these alone. */
export async function summarise(
  project: string,
  onStep: (left: number) => void,
  signal: AbortSignal,
  /** Leaves out chapters that are better summed up later. */
  now: (chapter: Chapter) => boolean = () => true,
) {
  const story = () => store.getState().library.projects[project]
  const find = (id: string) => story() && chaptersOf(story()).find(c => c.id === id)
  const all = wantSummary(story()).filter(now)
  for (const [i, { id, title }] of all.entries()) {
    onStep(all.length - i)
    const chapter = find(id)
    if (!chapter) continue
    const { text, stamp } = textOf(chapter)
    const made = await compose(
      { task: 'summary', text: shortened(`Chapter: ${title}\n\n${text}`) },
      { project, onText: () => {}, signal },
    )
    if (!made) return
    const summary = made.text.replace(/\s+/g, ' ').trim()
    const then = find(id)
    // The author may have written one meanwhile, and theirs stays.
    if (summary && !made.cut && then && then.summary === chapter.summary && then.summaryOf === chapter.summaryOf)
      store.dispatch(library.chapterEdited({ project, chapter: id, change: { summary, summaryOf: stamp } }))
  }
  onStep(0)
}

/** Keeps a story's summaries up to date for as long as it is open, once the author has agreed. Returns how to stop it. */
export const keepSummaries = (project: string) =>
  keepUp(project, {
    name: 'summaries',
    // An AI that reads every scene sums them up on the way, so nothing is paid for twice.
    on: p => p.summaries === 'auto' && p.reading !== 'auto',
    parts: p => chaptersOf(p).map(c => ({ id: c.id, of: c.scenes })),
    open: p => locate(p, p.current)?.chapter.id,
    wanted: p => wantSummary(p).map(c => c.id),
    run: (due, signal) => summarise(project, () => {}, signal, c => due(c.id)),
  })

/** Sums up chapters from what was noted of their scenes, where a summary is wanted and every scene has been read. */
export function sumUp(project: Project, of: (scene: Scene) => string | undefined) {
  return wantSummary(project).flatMap(c => {
    const all = c.scenes.filter(s => toPlain(s.html).trim()).map(of)
    const summary = all.every(Boolean) ? all.join(' ').trim() : ''
    return summary ? [{ id: c.id, change: { summary, summaryOf: textOf(c).stamp } }] : []
  })
}
