import { notify, notifyDone, notifyOops } from '@/components/ui/toast'
import { isOwn, readsOf } from '@/ledger/run'
import { readThrough, wordsStamp } from '@/memory/chunks'
import { makeEdits } from '@/memory/edits'
import { startOf } from '@/memory/window'
import { library } from '@/store/librarySlice'
import { living, type Said } from '@/store/livingSlice'
import store from '@/store/store'
import { scenesOf, uid } from '@/utils/text'
import type { Meeting, NoteUpdate, Project } from '@/utils/types'
import { compose, WriterError, type Turn } from '@/utils/writer'
import { basisOf, letsSlip, nearby, prepare, ROOM } from './known'
import { batchesOf, readUpdates, refusalOf, SIZES } from './notice'

const { dispatch, getState } = store
const storyOf = (id: string): Project | undefined => getState().library.projects[id]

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
  if (story) dispatch(library.updatesFound({ project: id, updates: [], stamps: Object.fromEntries(scenesOf(story).map(s => [s.id, wordsStamp(s)])) }))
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

/** Stands for a person at a moment, with what they may know there. */
export const meetKey = (project: string, { told: _, ...meeting }: Meeting) => `${project}/${JSON.stringify(meeting)}`

/** Stops the answer on its way in. What came already stays. */
export const stopMeet = (key: string) => running.get(key)?.abort()

/** Ends a talk. Nobody remembers it, unless the author asked for that with `recallMeet`. */
export function leaveMeet() {
  const { meet } = getState().living
  if (!meet) return
  stopMeet(meet.key)
  dispatch(living.meetSet(undefined))
}

/** Exchanges of a talk that are sent along, at least. */
const RECENT = 20

const historyOf = (lines: Said[]): Turn[] => {
  const turns = lines.flatMap((line, i) => {
    const reply = lines[i + 1]
    if (line.from !== 'you' || reply?.from !== 'them' || reply.failed || !reply.text) return []
    return [{ role: 'user' as const, content: line.text }, { role: 'assistant' as const, content: reply.text.slice(0, 20_000) }]
  })
  return turns.slice(startOf(turns.length / 2, RECENT) * 2)
}

/** Whether an answer tells what they can't know in words of its own. Only asked when it comes near, and silent when it can't be. */
async function leaks(story: Project, mind: Parameters<typeof nearby>[1], asked: string, answer: string, signal: AbortSignal) {
  const dark = nearby(story, mind, asked, answer)
  if (!dark.length) return
  const context = [
    `<unknown>\n${dark.map((d, i) => `${i + 1}. ${d.text.replace(/\s+/g, ' ').slice(0, 400)}`).join('\n')}\n</unknown>`,
    `<said>\n${asked.slice(-3_000)}\n</said>`,
    `<answer>\n${answer}\n</answer>`,
  ].join('\n\n')
  try {
    const made = await compose({ task: 'leak', context }, { project: story.id, signal, onText: () => {} })
    const found = /"leak"\s*:\s*"?(\d+)/.exec(made?.text ?? '')
    return found ? dark[Number(found[1]) - 1]?.text : undefined
  } catch {
    // The answer stands without a second look.
  }
}

/** Keeps what was said with someone, for their next talk, in place of what was kept of this one `before`. Returns how to take it back. */
export function recallMeet(id: string, meeting: Meeting, scene: string, before?: string) {
  const { meet } = getState().living
  const lines = meet?.key === meetKey(id, meeting) ? meet.lines : []
  const said = lines.flatMap((l, i) => {
    const reply = lines[i + 1]
    return l.from === 'you' && reply?.from === 'them' && !reply.failed && !reply.slip && reply.text
      ? [{ from: 'you' as const, text: l.text }, { from: 'them' as const, text: reply.text }] : []
  })
  if (!said.length) return
  const talk = { id: before ?? uid('talk'), who: meeting.who, at: Date.now(), scene, lines: said.slice(-20).map(l => ({ ...l, text: l.text.slice(0, 1_200) })) }
  dispatch(library.recalled({ project: id, talk }))
  return { id: talk.id, undo: () => void dispatch(library.recallDropped({ project: id, ids: [talk.id] })) }
}

/** Asks a character something. They get only what they can know at that moment, worked out before any AI is asked. */
export async function askThem(id: string, meeting: Meeting, text: string) {
  const story = storyOf(id)
  const person = story?.entities.find(e => e.id === meeting.who)
  const key = meetKey(id, meeting)
  if (!story || !person || running.has(key) || !text.trim()) return
  const { meet } = getState().living
  const history = historyOf(meet?.key === key ? meet.lines : [])
  const reply = uid('said')
  dispatch(living.said({ key, lines: [{ id: uid('said'), from: 'you', text: text.trim() }, { id: reply, from: 'them', text: '' }] }))
  const show = (change: Partial<Said>) => dispatch(living.lineSet({ key, id: reply, change }))
  const { stop, unsubscribe } = watched(id)
  running.set(key, stop)
  let soFar = ''
  try {
    await readThrough(story)
    // What was asked just before says what a short question is about.
    const about = [...history.slice(-2).map(t => t.content), text].join('\n')
    const { context, read, mind } = prepare(story, readsOf(id), person, meeting, about, isOwn() ? ROOM.own : ROOM.online)
    const made = await compose(
      { task: 'meet', context, text: text.trim(), history, read },
      { project: id, signal: stop.signal, onText: (said, ai) => show({ text: (soFar = said), ...(ai && { ai }) }) },
    )
    if (!made) return show(soFar ? { cut: true } : { failed: true, text: 'You stopped this.' })
    const given = [context, read.pieces.find(p => p.id === 'voice')?.text].join('\n')
    const asked = [...history.map(t => t.content), text].join('\n')
    const slip = letsSlip(story, mind, given, asked, made.text)
    const basis = basisOf(story, person.id, mind, text, made.text)
    show({ text: made.text, ...(made.cut && { cut: true }), ...(slip && { slip }), ...(basis.length && { basis }), ...(made.ai && { ai: made.ai }) })
    if (slip || made.cut) return
    const told = await leaks(story, mind, [asked, meeting.told].filter(Boolean).join('\n'), made.text, stop.signal)
    if (told) show({ slip: told })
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
    dispatch(living.quiet(key))
  }
}
