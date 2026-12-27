import { notify, notifyDone } from '@/components/ui/toast'
import { stampOf, wordsStamp } from '@/memory/chunks'
import { library } from '@/store/librarySlice'
import store from '@/store/store'
import { usableOf, type Made } from '@/utils/ais'
import { scenesOf } from '@/utils/text'
import type { Project } from '@/utils/types'
import { WriterError } from '@/utils/writer'
import { contextOf, notesFor, readAnswer, sameIssue, SIZES, stands, turnsOf, type Known } from './conflicts'
import { askPart, readings } from './reading'

const { dispatch, getState } = store
const storyOf = (id: string): Project | undefined => getState().library.projects[id]

const checks = readings()
export const stopCheck = checks.stop

/** Changes whenever any of the words do. */
export const proseStamp = (project: Project) =>
  stampOf(scenesOf(project).map(s => `${s.id}\n${wordsStamp(s)}`).join('\n'))

/** Whether the story still reads as it did. Older stamps were made of the pages with their looks, and still count. */
export const isSameProse = (stamp: string, project: Project) =>
  stamp === proseStamp(project) || stamp === stampOf(scenesOf(project).map(s => `${s.id}\n${s.html}`).join('\n'))

/**
 * Has the writer's AI read the whole story for things that can't both be true. Each one is
 * put on the page as soon as it is found. It goes on while the writer is on another page.
 */
export async function checkStory(id: string) {
  const story = storyOf(id)
  if (!story || checks.busy(id)) return
  const { ais, desk: { prefs } } = getState()
  const [first] = usableOf(ais, [prefs.models.analysis, prefs.models.writing, ...prefs.order], prefs.localOnly)
  const size = first?.start ? SIZES.own : SIZES.online
  const turns = turnsOf(story, size)
  if (!turns.length) return

  await checks.run(id, async signal => {
    const stamp = proseStamp(story)
    const known: Known[] = []
    let ai: Made | undefined
    let lost = 0
    for (const [i, turn] of turns.entries()) {
      checks.say(id, i, turns.length)
      const notes = notesFor(storyOf(id)!, turn, size)
      const show = (text: string, by?: Made) => {
        const now = storyOf(id)
        if (!now || signal.aborted) return
        const issues = readAnswer(text, now, turn, known, notes).issues.filter(
          (issue, n, all) =>
            !now.issues.some(old => old.status !== 'fixed' && sameIssue(old, issue)) &&
            all.findIndex(other => sameIssue(other, issue)) === n,
        )
        if (issues.length) dispatch(library.issuesFound({ project: id, issues: issues.map(x => ({ ...x, ...(by && { ai: by }) })) }))
      }
      const context = contextOf(storyOf(id)!, turn, known, i === turns.length - 1, size, notes)
      const made = await askPart({ task: 'conflicts', context }, { project: id, signal, show })
      if (!made) return
      ai = made.ai
      const answer = readAnswer(made.text, story, turn, known, notes)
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
  })
}
