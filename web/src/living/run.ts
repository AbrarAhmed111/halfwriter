import { notify, notifyDone, notifyOops } from '@/components/ui/toast'
import { stampOf } from '@/memory/chunks'
import { makeEdits } from '@/memory/edits'
import { library } from '@/store/librarySlice'
import { living, type Said } from '@/store/livingSlice'
import store from '@/store/store'
import { usableOf } from '@/utils/ais'
import { scenesOf, uid } from '@/utils/text'
import type { NoteUpdate, Project } from '@/utils/types'
import { compose, WriterError, type Turn } from '@/utils/writer'
import { letsSlip, mindOf, ROOM } from './known'
import { batchesOf, readUpdates, refusalOf, SIZES } from './notice'

const { dispatch, getState } = store
const storyOf = (id: string): Project | undefined => getState().library.projects[id]

/** Whether the AI that would answer runs on the writer's own computer, and holds little at once. */
const isOwn = () => {
  const { ais, desk: { prefs } } = getState()
  return Boolean(usableOf(ais, [prefs.models.analysis, prefs.models.writing, ...prefs.order], prefs.localOnly)[0]?.start)
}

const running = new Map<string, AbortController>()
export const stopNotice = (project: string) => running.get(project)?.abort()

/** Stops work for a writer who left, or on a story that is gone. */
function watched(id: string) {
  const stop = new AbortController()
  const user = getState().memory.owner
  const unsubscribe = store.subscribe(() => {
    if (getState().memory.owner !== user || !storyOf(id)) stop.abort()
  })
  return { stop, unsubscribe }
}

const says = (error: unknown) => (error instanceof WriterError ? error.message : 'Something went wrong. Try again.')

/** Holds what is new on the pages against the notes. It only suggests: nothing in the notes changes here. */
export async function noticeStory(id: string) {
  const story = storyOf(id)
  if (!story || running.has(id)) return
  const batches = batchesOf(story, isOwn() ? SIZES.own : SIZES.online)
  if (!batches.length) return
  const { stop, unsubscribe } = watched(id)
  running.set(id, stop)
  let found = 0
  let lost = 0
  try {
    for (const [i, batch] of batches.entries()) {
      dispatch(living.noticeSet({ project: id, run: { done: i, total: batches.length } }))
      const made = await compose({ task: 'notice', context: batch.text }, { project: id, signal: stop.signal, onText: () => {} })
      const now = storyOf(id)
      if (!made || !now || stop.signal.aborted) return
      const answer = readUpdates(made.text, now, batch)
      if (!answer.clear && !answer.updates.length) throw new WriterError('Your co-writer gave no clear answer. Try again, or pick another AI in Settings.')
      found += answer.updates.length
      lost += answer.lost
      // A scene counts as read only when the answer was whole, and by the words that were sent.
      dispatch(library.updatesFound({
        project: id,
        updates: answer.updates.map(u => ({ ...u, ...(made.ai && { ai: made.ai }) })),
        ...(answer.clear && { stamps: batch.stamps }),
      }))
      if (!answer.clear) throw new WriterError('Your co-writer stopped before it was done. Look again for the rest.')
    }
    if (found) notify(`Found ${found} ${found === 1 ? 'thing' : 'things'} your notes could say`)
    else if (lost) notify('Read what is new. Some of what was found couldn’t be shown')
    else notifyDone('Your notes still match your story')
  } catch (error) {
    if (stop.signal.aborted) return
    if (!(error instanceof WriterError)) console.error('The notes could not be compared:', error)
    notifyOops(says(error))
  } finally {
    unsubscribe()
    running.delete(id)
    dispatch(living.noticeSet({ project: id }))
  }
}

/** Counts every page as read, for a writer whose notes are up to date already. */
export function startFromHere(id: string) {
  const story = storyOf(id)
  if (story) dispatch(library.updatesFound({ project: id, updates: [], stamps: Object.fromEntries(scenesOf(story).map(s => [s.id, stampOf(s.html)])) }))
}

/** Puts a suggestion into the notes. Returns how to take it back, or null when it no longer fits them. */
export function acceptUpdate(id: string, update: NoteUpdate): (() => void) | null {
  const story = storyOf(id)
  if (!story) return null
  let undo: (() => void) | undefined
  if (update.learns) {
    const entity = story.entities.find(e => e.id === update.who)
    if (!entity) return null
    dispatch(library.entityPut({ project: id, entity: { ...entity, learns: [...(entity.learns ?? []), update.learns] } }))
    undo = () => {
      const now = storyOf(id)?.entities.find(e => e.id === entity.id)
      const { text, chapter } = update.learns!
      if (now) dispatch(library.entityPut({ project: id, entity: { ...now, learns: now.learns?.filter(l => l.text !== text || l.chapter !== chapter) } }))
    }
  } else if (update.ask) undo = makeEdits(id, [update.ask as Record<string, unknown>], true).undo
  if (!undo) return null
  dispatch(library.updateSettled({ project: id, id: update.id }))
  return () => {
    undo()
    dispatch(library.updatesFound({ project: id, updates: [update] }))
  }
}

export function refuseUpdate(id: string, update: NoteUpdate) {
  dispatch(library.updateSettled({ project: id, id: update.id, refusal: refusalOf(update) }))
}

/** What this talk is kept under. Someone in chapter 3 isn't who they are in chapter 20. */
export const meetKey = (project: string, who: string, chapter: number, only?: number[]) =>
  `${project}/${who}/${only ? only.join('+') : chapter}`

export const stopMeet = (key: string) => running.get(key)?.abort()

const historyOf = (lines: Said[]): Turn[] =>
  lines.flatMap((line, i) => {
    const reply = lines[i + 1]
    if (line.from !== 'you' || reply?.from !== 'them' || reply.failed || !reply.text) return []
    return [{ role: 'user' as const, content: line.text }, { role: 'assistant' as const, content: reply.text }]
  }).slice(-40)

/** Asks a character something. They get only what they can know at the end of that chapter, from the pages of `only` if given. */
export async function askThem(id: string, who: string, chapter: number, text: string, only?: number[]) {
  const story = storyOf(id)
  const person = story?.entities.find(e => e.id === who)
  const key = meetKey(id, who, chapter, only)
  if (!story || !person || running.has(key) || !text.trim()) return
  const history = historyOf(getState().living.meets[key] ?? [])
  const reply = uid('said')
  dispatch(living.said({ key, lines: [{ id: uid('said'), from: 'you', text: text.trim() }, { id: reply, from: 'them', text: '' }] }))
  const show = (change: Partial<Said>) => dispatch(living.lineSet({ key, id: reply, change }))
  const { stop, unsubscribe } = watched(id)
  running.set(key, stop)
  let soFar = ''
  try {
    const { text: mind } = mindOf(story, person, chapter, isOwn() ? ROOM.own : ROOM.online, only)
    const when = `It is the end of chapter ${chapter}.${only ? ` You get only the pages of these chapters: ${only.join(', ')}.` : ''}`
    const made = await compose(
      { task: 'meet', context: `${when}\n\n${mind}`, text: text.trim(), history },
      { project: id, signal: stop.signal, onText: (said, ai) => show({ text: (soFar = said), ...(ai && { ai }) }) },
    )
    if (!made) return show(soFar ? { cut: true } : { failed: true, text: 'You stopped this.' })
    const slip = letsSlip(story, person, chapter, [text, ...history.map(t => t.content)].join('\n'), made.text)
    show({ text: made.text, ...(made.cut && { cut: true }), ...(slip && { slip }), ...(made.ai && { ai: made.ai }) })
  } catch (error) {
    if (!(error instanceof WriterError)) console.error('A character could not answer:', error)
    // What already came in stays.
    if (soFar) {
      show({ cut: true })
      notifyOops(says(error))
    } else show({ failed: true, text: says(error) })
  } finally {
    unsubscribe()
    running.delete(key)
  }
}
