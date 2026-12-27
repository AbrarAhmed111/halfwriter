import { stands as bothStand, turnsOf } from '@/check/conflicts'
import { askPart, readings } from '@/check/reading'
import { notify, notifyDone } from '@/components/ui/toast'
import { readThrough, stampOf } from '@/memory/chunks'
import { library } from '@/store/librarySlice'
import store from '@/store/store'
import { usableOf, type Made } from '@/utils/ais'
import { scenesOf, toParagraphs } from '@/utils/text'
import type { Project, Scene } from '@/utils/types'
import { WriterError } from '@/utils/writer'
import { isMeant, readAnswer, sameFinding } from './answer'
import { contextOf, linesOf, SIZES } from './gather'
import { blankReview, type Finding, type Kept, type Review } from './types'

const { dispatch, getState } = store
const storyOf = (id: string): Project | undefined => getState().library.projects[id]
const reviewOf = (id: string) => storyOf(id)?.review ?? blankReview

const reviews = readings('review:')
export const stopReview = reviews.stop
/** Where the desk keeps how far a reading is. */
export const progressKey = reviews.key

const stamps = new WeakMap<Scene, string>()
const stampFor = (scene: Scene) => {
  const stamp = stamps.get(scene) ?? stampOf(scene.html)
  stamps.set(scene, stamp)
  return stamp
}

/** Scenes that are new or different since they were last read. */
export const unreadIn = (project: Project) =>
  scenesOf(project).filter(s => stampFor(s) !== project.review?.read[s.id] && toParagraphs(s.html).length > 0)

/** Whether the words a finding is about are still there. */
export const stands = (project: Project, { at, against }: Finding) =>
  bothStand(project, { earlier: against ?? at, now: at })

const sizeNow = () => {
  const { ais, desk: { prefs } } = getState()
  const [first] = usableOf(ais, [prefs.models.analysis, prefs.models.writing, ...prefs.order], prefs.localOnly)
  return first?.start ? SIZES.own : SIZES.online
}

/** The parts still to be read. */
export const turnsLeft = (project: Project, everything = false) =>
  turnsOf(project, sizeNow(), everything ? undefined : new Set(unreadIn(project).map(s => s.id)))

const put = (project: string, change: Partial<Review>) => dispatch(library.reviewSet({ project, change }))

/** Only a finished book can have left something open, so its last scene is read once more for that. */
export function setFinished(project: Project, finished: boolean) {
  const last = scenesOf(project).filter(s => project.review?.read[s.id]).pop()
  const { [last?.id ?? '']: _, ...read } = project.review?.read ?? {}
  put(project.id, { finished, ...(finished && { read }) })
}

/**
 * Has the AI read the book as an editor would, in order, with what it knows from the other parts. Only scenes that
 * changed are read again. What is found is kept after every part, so a reading that stops goes on where it was.
 */
export async function reviewBook(id: string, { everything = false } = {}) {
  const story = storyOf(id)
  if (!story || reviews.busy(id)) return
  if (everything) put(id, { read: {}, facts: [] })

  await reviews.run(id, async signal => {
    const size = sizeNow()
    const turns = turnsLeft(storyOf(id)!)
    if (!turns.length) return
    reviews.say(id, 0, turns.length)
    const unread = new Set(turns.flatMap(t => [...t.scenes.values()]))
    const stamped = new Map(unreadIn(storyOf(id)!).map(s => [s.id, stampFor(s)]))
    await readThrough(story)
    const lines = await linesOf(story)
    if (signal.aborted) return

    // What was said about the old text of these scenes. It stays on the page until they were read again.
    const old = new Set(reviewOf(id).findings.filter(f => f.status === 'open').map(f => f.id))
    const there = new Set(scenesOf(story).map(s => s.id))
    // A scene that changed may not hold the answer anymore.
    const facts: Kept[] = reviewOf(id).facts.filter(f => there.has(f.scene) && !unread.has(f.scene))
      .map(({ closed, ...f }) => (closed && there.has(closed) && !unread.has(closed) ? { ...f, closed } : f))
    let lost = 0
    let found = 0
    let ai: Made | undefined

    for (const [i, turn] of turns.entries()) {
      const now = storyOf(id)
      if (!now) return
      reviews.say(id, i, turns.length)
      const last = i === turns.length - 1
      const known = [...facts]
      const { context, refs } = contextOf(now, reviewOf(id), turn, known, lines, last, size)
      const show = (text: string, by?: Made) => {
        const project = storyOf(id)
        if (!project || signal.aborted) return
        const { findings } = reviewOf(id)
        const fresh: Finding[] = []
        for (const f of readAnswer(text, project, turn, refs).findings) {
          const same = findings.find(o => o.status !== 'gone' && sameFinding(o, f))
          if (same) old.delete(same.id)
          else if (!isMeant(project, f) && !(f.loose && !last) && !fresh.some(o => sameFinding(o, f)))
            fresh.push({ ...f, ...(by && { ai: by }) })
        }
        if (!fresh.length) return
        found += fresh.length
        put(id, { findings: [...findings, ...fresh] })
      }
      const made = await askPart({ task: 'review', context }, { project: id, signal, show })
      const read = storyOf(id)
      if (!made || !read) return
      const answer = readAnswer(made.text, read, turn, refs)
      if (!answer.clear) throw new WriterError('Your co-writer gave no clear answer. Try again, or pick another AI in Settings.')
      // Without its last line, there may have been more. This part is read again next time.
      if (made.cut || !answer.done) throw new WriterError('Your co-writer stopped before it was done. Read again to go on from there.')
      ai = made.ai
      lost += answer.lost

      for (const { ref, scene } of answer.closed) {
        const at = facts.findIndex(f => f.id === known[Number(ref.slice(1)) - 1]?.id)
        if (at >= 0) facts[at] = { ...facts[at], closed: scene }
      }
      facts.push(...answer.facts)
      // A long scene can go on in the next part.
      const later = new Set(turns.slice(i + 1).flatMap(t => [...t.scenes.values()]))
      const ended = new Set([...turn.scenes.values()].filter(s => !later.has(s)))
      const { read: stampsNow, findings } = reviewOf(id)
      put(id, {
        facts: [...facts],
        read: {
          ...Object.fromEntries(Object.entries(stampsNow).filter(([s]) => there.has(s))),
          ...Object.fromEntries([...ended].map(s => [s, stamped.get(s) ?? ''])),
        },
        // Said about the old text and not again, or about an ending that has now been read.
        findings: findings.filter(f => !old.has(f.id) || !(f.loose ? last : ended.has(f.at.scene)) || f.status !== 'open'),
        at: Date.now(),
        lost,
        ...(ai && { ai }),
      })
    }
    if (found) notify(`Read your book. ${found} new ${found === 1 ? 'thought' : 'thoughts'} to look at`)
    else if (lost) notify('Read your book. Some of what was found couldn’t be shown')
    else notifyDone('Read your book. Nothing new to say')
  })
}
