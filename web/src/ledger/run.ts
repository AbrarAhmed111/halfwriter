import { sumUp } from '@/memory/summaries'
import { keepUp } from '@/memory/keep-up'
import { isSame, wordsStamp } from '@/memory/chunks'
import { library } from '@/store/librarySlice'
import { reads } from '@/store/readsSlice'
import store from '@/store/store'
import { usableOf } from '@/utils/ais'
import { SAMPLE } from '@/utils/storage'
import { chaptersOf, countWords, toPlain } from '@/utils/text'
import type { Project } from '@/utils/types'
import { compose, WriterError } from '@/utils/writer'
import { asksFor, joinReads, readScene, SIZES, unreadScenes, type Answer } from './read'
import { shelfFor } from './shelf'
import type { Reads, SceneRead } from './types'

const { dispatch, getState } = store
const storyOf = (id: string): Project | undefined => getState().library.projects[id]
const NONE: Reads = {}
export const readsOf = (id: string): Reads => getState().reads.of[id] ?? NONE

/** Whether the AI that would answer runs on the writer's own computer, and holds little at once. */
export const isOwn = () => {
  const { ais, desk: { prefs } } = getState()
  return Boolean(usableOf(ais, [prefs.models.analysis, prefs.models.writing, ...prefs.order], prefs.localOnly)[0]?.start)
}

const fetching = new Map<string, Promise<void>>()
/** Fetches what was read before, once. Throws when it can't be reached: reading it all again would be paid for twice. */
export function loadReads(id: string): Promise<void> {
  const { owner } = getState().memory
  if (getState().reads.of[id] || owner === undefined) return Promise.resolve()
  const key = `${owner}/${id}`
  const known = fetching.get(key)
  if (known) return known
  const now = (async () => {
    const all = await (await shelfFor(owner)).all(id)
    // The sample story comes with its own. What was read here since counts more.
    if (id === SAMPLE) all.unshift(...(await import('@/sample/story')).sampleReads())
    if (getState().memory.owner === owner) dispatch(reads.fetched({ project: id, reads: Object.fromEntries(all.map(r => [r.scene, r])) }))
  })().finally(() => fetching.delete(key))
  fetching.set(key, now)
  return now
}

/** About how many words an AI would read for the scenes nobody has read yet. */
export const wordsToRead = (project: Project, of: Reads) => unreadScenes(project, of).reduce((n, s) => n + countWords(toPlain(s.html)), 0)

/**
 * Has an AI read those scenes, one at a time and in the order of the book, so that each can lean on the ones before.
 * What is done stays when it stops.
 */
export async function readStory(id: string, signal: AbortSignal, due: (scene: string) => boolean = () => true) {
  const { owner } = getState().memory
  if (owner === undefined || !storyOf(id)) return
  await loadReads(id)
  const wanted = unreadScenes(storyOf(id)!, readsOf(id)).filter(s => due(s.id)).map(s => s.id)
  if (!wanted.length) return
  const shelf = await shelfFor(owner)
  let done = 0
  const say = (more: { busy: boolean; problem?: string }) => {
    if (getState().memory.owner === owner) dispatch(reads.runSet({ project: id, run: { done, total: wanted.length, ...more } }))
  }
  try {
    for (const scene of wanted) {
      say({ busy: true })
      const story = storyOf(id)
      const found = story && unreadScenes(story, readsOf(id)).find(s => s.id === scene)
      if (!story || signal.aborted) return
      // Changed again, taken out or read in another tab meanwhile.
      if (!found) {
        done++
        continue
      }
      const stamp = wordsStamp(found)
      const parts: Answer['read'][] = []
      let ai: SceneRead['ai']
      for (const ask of asksFor(story, readsOf(id), found, isOwn() ? SIZES.own : SIZES.online)) {
        const made = await compose({ task: 'scene', context: ask.text }, { project: id, signal, onText: () => {} })
        if (!made || signal.aborted || getState().memory.owner !== owner) return
        const answer = readScene(made.text, story, scene, ask)
        // Half a record would pass for the whole one.
        if (!answer.clear) throw new WriterError(`HalfWriter didn’t finish reading “${found.title}”. We’ll try again later.`)
        parts.push(answer.read)
        ai = made.ai
      }
      const read: SceneRead = { ...joinReads(parts), stamp, at: Date.now(), ...(ai && { ai }) }
      dispatch(reads.put({ project: id, read }))
      await shelf.put(id, read).catch(error => console.error('What was read is only here for now:', error))
      done++
      const now = storyOf(id)
      if (now?.summaries === 'auto')
        for (const { id: chapter, change } of sumUp(now, s => {
          const r = readsOf(id)[s.id]
          return r && isSame(r.stamp, s) ? r.summary : undefined
        })) dispatch(library.chapterEdited({ project: id, chapter, change }))
    }
    say({ busy: false })
  } catch (error) {
    if (signal.aborted) return
    say({ busy: false, problem: error instanceof WriterError ? error.message : 'We couldn’t reach your account.' })
    throw error
  } finally {
    if (signal.aborted) dispatch(reads.runSet({ project: id }))
  }
}

/** Keeps the record of a story level with its pages for as long as it is open. The author agreed to it. */
export const keepReads = (project: string) =>
  keepUp(project, {
    name: 'readings',
    on: p => p.reading === 'auto',
    parts: p => chaptersOf(p).flatMap(c => c.scenes).map(s => ({ id: s.id, of: s.html })),
    open: p => p.current,
    // Not asked before what was read earlier has been fetched.
    wanted: p => unreadScenes(p, readsOf(project)).map(s => s.id),
    run: (due, signal) => readStory(project, signal, due),
  })
