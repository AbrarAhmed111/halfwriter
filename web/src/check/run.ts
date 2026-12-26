import { notify, notifyDone, notifyOops } from '@/components/ui/toast'
import { stampOf } from '@/memory/chunks'
import { desk } from '@/store/deskSlice'
import { library } from '@/store/librarySlice'
import store from '@/store/store'
import { usableOf, type Made } from '@/utils/ais'
import { scenesOf } from '@/utils/text'
import type { Project } from '@/utils/types'
import { compose, WriterError } from '@/utils/writer'
import { contextOf, readAnswer, sameIssue, SIZES, stands, turnsOf, type Known } from './conflicts'

const { dispatch, getState } = store
const storyOf = (id: string): Project | undefined => getState().library.projects[id]

const running = new Map<string, AbortController>()
export const stopCheck = (project: string) => running.get(project)?.abort()

/** Changes whenever any of the prose does. */
export const proseStamp = (project: Project) =>
  stampOf(scenesOf(project).map(s => `${s.id}\n${s.html}`).join('\n'))

/**
 * Has the writer's AI read the whole story for things that can't both be true. Each one is
 * put on the page as soon as it is found. It goes on while the writer is on another page.
 */
export async function checkStory(id: string) {
  const story = storyOf(id)
  if (!story || running.has(id)) return
  const { ais, desk: { prefs } } = getState()
  const [first] = usableOf(ais, [prefs.models.analysis, prefs.models.writing, ...prefs.order], prefs.localOnly)
  const size = first?.start ? SIZES.own : SIZES.online
  const turns = turnsOf(story, size)
  if (!turns.length) return

  const stop = new AbortController()
  const { signal } = stop
  running.set(id, stop)
  const user = getState().memory.owner
  // Another writer sat down, or the story is gone.
  const unsubscribe = store.subscribe(() => {
    if (getState().memory.owner !== user || !storyOf(id)) stop.abort()
  })
  const stamp = proseStamp(story)
  const known: Known[] = []
  let ai: Made | undefined
  let lost = 0
  try {
    for (const [i, turn] of turns.entries()) {
      dispatch(desk.checkSet({ project: id, check: { done: i, total: turns.length } }))
      const show = (text: string, by?: Made) => {
        const now = storyOf(id)
        if (!now || signal.aborted) return
        const issues = readAnswer(text, now, turn, known).issues.filter(
          (issue, n, all) =>
            !now.issues.some(old => old.status !== 'fixed' && sameIssue(old, issue)) &&
            all.findIndex(other => sameIssue(other, issue)) === n,
        )
        if (issues.length) dispatch(library.issuesFound({ project: id, issues: issues.map(x => ({ ...x, ...(by && { ai: by }) })) }))
      }
      let read = 0
      const made = await compose(
        { task: 'conflicts', context: contextOf(storyOf(id)!, turn, known, i === turns.length - 1, size) },
        {
          project: id,
          signal,
          onText: (soFar, by) => {
            const upTo = soFar.lastIndexOf('\n') + 1
            // Shorter than before means another AI took over and starts from the top.
            if (upTo > read) show(soFar.slice(0, upTo), by)
            read = upTo
          },
        },
      )
      if (!made || signal.aborted) return
      ai = made.ai
      show(made.text, ai)
      const answer = readAnswer(made.text, story, turn, known)
      // The facts come last, so once there are some, every conflict was written down.
      if (made.cut && !answer.known.length) throw new WriterError('Your co-writer stopped before it was done. Check again to look for more.')
      if (!answer.clear) throw new WriterError('Your co-writer gave no clear answer. Try again, or pick another AI in Settings.')
      known.push(...answer.known)
      lost += answer.lost
    }
    const now = storyOf(id)
    if (!now) return
    // Words that are gone can't be in anyone's way anymore.
    now.issues
      .filter(i => i.status === 'open' && !stands(now, i))
      .forEach(i => dispatch(library.issueSet({ project: id, id: i.id, status: 'fixed' })))
    dispatch(library.storyChecked({ project: id, checked: { at: Date.now(), stamp, ...(lost && { lost }), ...(ai && { ai }) } }))
    const open = storyOf(id)!.issues.filter(i => i.status === 'open').length
    if (open) notify(`Read your whole story. ${open} ${open === 1 ? 'thing doesn’t' : 'things don’t'} match`)
    else if (lost) notify('Read your whole story. Some of what was found couldn’t be shown')
    else notifyDone('Read your whole story. Nothing stood out')
  } catch (error) {
    if (signal.aborted) return
    if (!(error instanceof WriterError)) console.error('The story could not be checked:', error)
    notifyOops(error instanceof WriterError ? error.message : 'Something went wrong. Try again.')
  } finally {
    unsubscribe()
    running.delete(id)
    dispatch(desk.checkSet({ project: id }))
  }
}
