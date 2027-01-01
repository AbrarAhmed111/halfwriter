import { notify, notifyDone } from '@/components/ui/toast'
import { isSame, remember, stampOf, wordsStamp } from '@/memory/chunks'
import { findWords, ready } from '@/memory/search'
import { library } from '@/store/librarySlice'
import store from '@/store/store'
import { usableOf, type Made } from '@/utils/ais'
import { scenesOf, toPlain } from '@/utils/text'
import type { Project } from '@/utils/types'
import { WriterError } from '@/utils/writer'
import { contextOf, notesFor, readAnswer, sameIssue, SIZES, stands, turnsOf, type Known, type Turn } from './conflicts'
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

/** Scenes that are new or different since the last check. */
export const touched = (project: Project) =>
  scenesOf(project).filter(s => toPlain(s.html).trim() && !isSame(project.checked?.read?.[s.id], s)).map(s => s.id)

/** Whether enough is the same that only the rest needs to be read. After a big rewrite, all of it is read anew. */
export const canReadLess = (project: Project) => {
  const now = project.checked?.read ? touched(project).length : 0
  return now > 0 && now <= scenesOf(project).length / 3
}

/** Passages elsewhere that share the most with a part, word for word, so a change is held against the pages themselves. */
function alike(project: Project, turn: Turn, room: number): Known[] {
  const inside = new Set(turn.scenes.values())
  const others = remember(project).chunks.filter(c => c.kind === 'prose' && !inside.has(c.source))
  let left = room
  return findWords(others, turn.text, 25).flatMap(({ chunk }) => {
    const text = chunk.body.replace(/\s*\n\s*/g, ' ').slice(0, 900)
    if ((left -= text.length) < 0) return []
    return [{ text, scene: chunk.source, quote: chunk.body.split('\n')[0].slice(0, 80) }]
  })
}

/**
 * Has the writer's AI read the whole story for things that can't both be true. Each one is
 * put on the page as soon as it is found. It goes on while the writer is on another page. With `changed`, only what is
 * different since the last check is read, and with `only`, just those scenes. Both are held against the rest.
 */
export async function checkStory(id: string, { changed = false, only }: { changed?: boolean; only?: string[] } = {}) {
  const story = storyOf(id)
  if (!story || checks.busy(id)) return
  const { ais, desk: { prefs } } = getState()
  const [first] = usableOf(ais, [prefs.models.analysis, prefs.models.writing, ...prefs.order], prefs.localOnly)
  const size = first?.start ? SIZES.own : SIZES.online
  const part = story.checked?.read && (only ?? (changed ? touched(story) : undefined))
  const turns = turnsOf(story, size, part && new Set(part))
  if (!turns.length) return

  await checks.run(id, async signal => {
    const stamp = proseStamp(story)
    const reading = new Map(scenesOf(story).filter(s => !part || part.includes(s.id)).map(s => [s.id, wordsStamp(s)]))
    const same = new Set(scenesOf(story).filter(s => !reading.has(s.id) && isSame(story.checked?.read?.[s.id], s)).map(s => s.id))
    const kept: Known[] = part ? (story.checked?.known ?? []).filter(k => same.has(k.scene)) : []
    if (part) await ready(story)
    let ai: Made | undefined
    let lost = 0
    for (const [i, turn] of turns.entries()) {
      checks.say(id, i, turns.length)
      const notes = notesFor(storyOf(id)!, turn, size)
      const known = part ? [...kept, ...alike(story, turn, size.known / 2)] : kept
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
      kept.push(...answer.known)
      lost += answer.lost
    }
    const now = storyOf(id)
    if (!now) return
    // Words that are gone can't be in anyone's way anymore.
    now.issues
      .filter(i => i.status === 'open' && !stands(now, i))
      .forEach(i => dispatch(library.issueSet({ project: id, id: i.id, status: 'fixed' })))
    const there = new Set(scenesOf(now).map(s => s.id))
    const before = part ? story.checked?.read ?? {} : {}
    const read = Object.fromEntries([...Object.entries(before), ...reading].filter(([s]) => there.has(s)))
    // Only some of what changed was read, so the rest still counts as changed.
    const all = scenesOf(story).every(s => !toPlain(s.html).trim() || isSame(read[s.id], s))
    dispatch(library.storyChecked({ project: id, checked: { at: Date.now(), stamp: all ? stamp : story.checked?.stamp ?? '', read, known: kept.slice(-400), ...(lost && { lost }), ...(ai && { ai }) } }))
    const open = storyOf(id)!.issues.filter(i => i.status === 'open').length
    const what = part ? 'Read what changed.' : 'Read your whole story.'
    if (open) notify(`${what} ${open} ${open === 1 ? 'thing doesn’t' : 'things don’t'} match`)
    else if (lost) notify(`${what} Some of what was found couldn’t be shown`)
    else notifyDone(`${what} Nothing stood out`)
  })
}
