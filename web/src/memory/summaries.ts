import { anyConnected } from '@/store/aisSlice'
import store from '@/store/store'
import { library } from '@/store/librarySlice'
import { chaptersOf, countWords, locate, toPlain } from '@/utils/text'
import type { Chapter, Project } from '@/utils/types'
import { compose } from '@/utils/writer'
import { stampOf } from './chunks'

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

/** A chapter that was left counts as finished sooner than the one that is open. */
const LEFT = 30_000
const OPEN = 10 * 60_000
/** After an AI couldn't do it, for whatever reason. */
const AGAIN = 10 * 60_000

/**
 * Keeps a story's summaries up to date for as long as it is open, once the author has agreed. Waits until writing
 * pauses, or the same chapter would be paid for again and again. Returns how to stop it.
 */
export function keepSummaries(project: string) {
  const control = new AbortController()
  /** When the text of each chapter last changed. */
  const changed = new Map<string, number>()
  let timer: ReturnType<typeof setTimeout> | undefined
  let busy = false
  let rest = 0
  let last: Project | undefined
  const story = () => store.getState().library.projects[project] as Project | undefined

  /** When a chapter may be summed up. */
  const due = (id: string) => {
    const now = story()
    const open = now && locate(now, now.current)?.chapter.id === id
    return Math.max(rest, (changed.get(id) ?? 0) + (open ? OPEN : LEFT))
  }
  const plan = () => {
    clearTimeout(timer)
    const now = story()
    if (busy || control.signal.aborted || now?.summaries !== 'auto' || !anyConnected(store.getState().ais)) return
    const wanted = wantSummary(now)
    if (wanted.length) timer = setTimeout(work, Math.max(1_000, Math.min(...wanted.map(c => due(c.id))) - Date.now()))
  }
  const work = async () => {
    busy = true
    const job = () => summarise(project, () => {}, control.signal, c => due(c.id) <= Date.now())
    try {
      // Two tabs with the same story would both pay for it.
      if (navigator.locks) await navigator.locks.request(`halfwriter-summaries-${project}`, { ifAvailable: true }, lock => (lock ? job() : void (rest = Date.now() + LEFT)))
      else await job()
    } catch (error) {
      console.error('Chapter summaries have to wait:', error)
      rest = Date.now() + AGAIN
    }
    busy = false
    // An AI that says nothing must not be asked without end.
    rest = Math.max(rest, Date.now() + 5_000)
    plan()
  }
  const look = () => {
    const now = story()
    if (now === last) return
    const first = !last
    const before = new Map(last ? chaptersOf(last).map(c => [c.id, c]) : [])
    if (now)
      for (const chapter of chaptersOf(now))
        if (before.get(chapter.id)?.scenes !== chapter.scenes) changed.set(chapter.id, first ? 0 : Date.now())
    last = now
    plan()
  }
  look()
  const unsubscribe = store.subscribe(look)
  return () => {
    control.abort()
    clearTimeout(timer)
    unsubscribe()
  }
}
