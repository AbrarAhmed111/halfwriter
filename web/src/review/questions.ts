import { readings } from '@/check/reading'
import { notify, notifyDone } from '@/components/ui/toast'
import { library } from '@/store/librarySlice'
import store from '@/store/store'
import type { Made } from '@/utils/ais'
import type { Find } from '@/utils/learn'
import { readStory } from '@/utils/reading'
import { chaptersOf } from '@/utils/text'
import type { Project } from '@/utils/types'

const { dispatch, getState } = store
const storyOf = (id: string): Project | undefined => getState().library.projects[id]

const all = readings('questions ')
export const questionsKey = all.key
export const stopQuestions = all.stop

/** Has an AI read the pages for what they leave open. Only questions are kept of what it notices, and they can be taken back. */
export const findQuestions = (id: string) =>
  all.run(id, async signal => {
    const story = storyOf(id)
    if (!story) return
    all.say(id, 0, 1)
    const before = new Set(story.threads.map(t => t.id))
    const finds: Find[] = []
    let ai: Made | undefined
    // Chapters that were put away have no number, so they are left out here too.
    const parts = story.parts.map(p => ({ ...p, chapters: p.chapters.filter(c => !c.archived) }))
    await readStory(
      { parts },
      (found, by) => {
        finds.push(...found.filter(f => f.kind === 'question'))
        ai = by ?? ai
      },
      signal,
    )
    const now = storyOf(id)
    if (signal.aborted || !now) return
    // A chapter that came or went meanwhile would put every question in the wrong place.
    if (chaptersOf(now).map(c => c.id).join() !== chaptersOf(story).map(c => c.id).join())
      return notify('Your chapters changed while I was reading. Try again')
    dispatch(library.learned({ project: id, finds, dropped: [], ai }))
    const fresh = storyOf(id)!.threads.filter(t => !before.has(t.id))
    if (!fresh.length) return notify('Your pages leave nothing open that I could find')
    notifyDone(`Found ${fresh.length} ${fresh.length === 1 ? 'question' : 'questions'}`, () =>
      dispatch(library.recordsPut({ project: id, puts: fresh.map(t => ({ list: 'threads' as const, id: t.id, was: t })) })),
    )
  })
