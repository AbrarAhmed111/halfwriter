import store from '@/store/store'
import { library } from '@/store/librarySlice'
import { chaptersOf, countWords, toPlain } from '@/utils/text'
import type { Chapter, Project } from '@/utils/types'
import { compose } from '@/utils/writer'
import { stampOf } from './chunks'

const textOf = (chapter: Chapter) => chapter.scenes.map(s => toPlain(s.html)).join('\n\n* * *\n\n')
/** The most the server takes at once. A longer chapter loses its middle, never how it ends. */
const MOST = 59_000
export const shortened = (text: string) =>
  text.length <= MOST ? text : `${text.slice(0, MOST / 2)}\n[…]\n${text.slice(-MOST / 2)}`

/** Below this there is nothing to sum up. */
const SHORT = 80

/** Chapters without a summary, or with one made from a text that has changed since. One the author wrote is left alone. */
export const wantSummary = (project: Project) =>
  chaptersOf(project).filter(c => {
    const text = textOf(c)
    return countWords(text) >= SHORT && (c.summary ? Boolean(c.summaryOf) && c.summaryOf !== stampOf(text) : true)
  })

/** Has the writer's AI sum up those chapters, one at a time. Far chapters are remembered by these alone. */
export async function summarise(project: string, onStep: (left: number) => void, signal: AbortSignal) {
  const story = () => store.getState().library.projects[project]
  const all = wantSummary(story())
  for (const [i, { id, title }] of all.entries()) {
    onStep(all.length - i)
    const chapter = story() && chaptersOf(story()).find(c => c.id === id)
    if (!chapter) continue
    const text = textOf(chapter)
    const made = await compose(
      { task: 'summary', text: shortened(`Chapter: ${title}\n\n${text}`) },
      { project, sample: () => '', onText: () => {}, signal },
    )
    if (!made || !story()) return
    const summary = made.text.replace(/\s+/g, ' ').trim()
    if (summary && !made.sample)
      store.dispatch(library.chapterEdited({ project, chapter: id, change: { summary, summaryOf: stampOf(text) } }))
  }
  onStep(0)
}
