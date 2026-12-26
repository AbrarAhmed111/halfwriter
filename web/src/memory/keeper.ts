import { memory, type Indexing } from '@/store/memorySlice'
import store from '@/store/store'
import type { Project, Talk } from '@/utils/types'
import { readThrough, remember, rememberTalk, stampOf, type Chunk } from './chunks'
import { memoryCloud, type Known } from './cloud'
import { embed, EmbedError, meaningModel } from './embed'

/**
 * Keeps the account's Story Memory level with the stories, in the background. Only pieces that changed are sent,
 * and only pieces whose words changed are embedded again. Started after stories have reached the account.
 */

/** Writing goes on for a while after a save. Embedding waits, or every sentence would be paid for many times. */
const QUIET = 20_000
const AGAIN = 5 * 60_000
/** Another device may have changed the account since. */
const FRESH = 10 * 60_000
const AT_ONCE = 24

interface Shelf {
  known: Map<string, Known>
  at: number
  /** What was last compared, so an untouched story costs nothing. */
  project?: Project
  talks?: Talk[]
  links?: string
}

let owner: string | null = null
let shelves = new Map<string, Shelf>()
let stop = new AbortController()
let running: Promise<void> | undefined
let embedding: Promise<void> | undefined
let timer: ReturnType<typeof setTimeout> | undefined
let once = false

const pause = () => new Promise(done => setTimeout(done, 0))

export const chunksOf = (project: Project, talks: Talk[] = []): Chunk[] => [
  ...remember(project).chunks,
  ...talks.flatMap(t => rememberTalk(t, project.entities)),
]

/** What has to be sent, and what is no longer in the story. */
export function changes(chunks: Chunk[], known: Map<string, Known>) {
  const ids = new Set(chunks.map(c => c.id))
  return {
    put: chunks.filter(c => known.get(c.id)?.stamp !== c.stamp),
    drop: [...known.keys()].filter(id => !ids.has(id)),
  }
}

async function level(project: Project, talks: Talk[] | undefined, user: string) {
  const cloud = memoryCloud(user)
  let shelf = shelves.get(project.id)
  if (!shelf || Date.now() - shelf.at > FRESH)
    shelves.set(project.id, (shelf = { known: await cloud.known(project.id), at: Date.now(), links: shelf?.links }))
  if (shelf.project === project && shelf.talks === talks) return
  await readThrough(project)
  const chunks = chunksOf(project, talks)
  const { put, drop } = changes(chunks, shelf.known)
  const by = await cloud.put(project.id, put)
  put.forEach(c => shelf.known.set(c.id, { stamp: c.stamp, by: by.get(c.id) ?? null }))
  await cloud.drop(project.id, drop)
  drop.forEach(id => shelf.known.delete(id))
  const { links } = remember(project)
  const tied = stampOf(JSON.stringify(links))
  if (tied !== shelf.links) await cloud.tie(project.id, links)
  Object.assign(shelf, { project, talks, links: tied })
}

const say = (project: string, state: Indexing) => store.dispatch(memory.indexed({ project, state }))

async function giveMeaning(user: string, signal: AbortSignal) {
  const model = meaningModel()
  if (!model) return
  const cloud = memoryCloud(user)
  for (const [id, shelf] of shelves) {
    if (!shelf.project) continue
    const chunks = chunksOf(shelf.project, shelf.talks)
    const wanting = chunks.filter(c => shelf.known.get(c.id)?.by !== model)
    let done = chunks.length - wanting.length
    try {
      for (let i = 0; i < wanting.length; i += AT_ONCE) {
        say(id, { done, total: chunks.length, busy: true })
        const some = wanting.slice(i, i + AT_ONCE)
        const { vectors, model: by } = await embed(some.map(c => (c.title ? `${c.title}\n${c.body}` : c.body).slice(0, 8_000)), 'passage', signal)
        if (signal.aborted) return
        await cloud.mean(id, by, some.map((c, n) => ({ id: c.id, stamp: c.stamp, embedding: vectors[n] })))
        some.forEach(c => shelf.known.set(c.id, { stamp: c.stamp, by }))
        done += some.length
      }
      say(id, { done, total: chunks.length, busy: false })
    } catch (error) {
      if (signal.aborted) return
      console.error('Search by meaning is not ready:', error)
      say(id, {
        done, total: chunks.length, busy: false,
        problem: error instanceof EmbedError ? error.message : 'We couldn’t reach your account.',
      })
      schedule(AGAIN)
      return
    }
  }
}

function schedule(ms: number) {
  clearTimeout(timer)
  timer = setTimeout(() => {
    const { signal } = stop
    const user = owner
    if (user) embedding ??= giveMeaning(user, signal).finally(() => (embedding = undefined))
  }, ms)
}

/** Brings the account's memory of every story up to date. Safe to call as often as stories are saved. */
export function tend(now = false) {
  const user = store.getState().memory.owner ?? null
  if (user !== owner) {
    stop.abort()
    stop = new AbortController()
    shelves = new Map()
    clearTimeout(timer)
    owner = user
  }
  if (!user) return Promise.resolve()
  once = true
  return (running ??= (async () => {
    try {
      while (once) {
        once = false
        const { library, memory: held } = store.getState()
        for (const id of [...shelves.keys()]) if (!library.projects[id]) shelves.delete(id)
        for (const project of Object.values(library.projects)) {
          if (owner !== user) return
          await level(project, held.talks[project.id], user)
          await pause()
        }
      }
      if (meaningModel()) schedule(now ? 0 : QUIET)
    } catch (error) {
      // The next save tries again, and searching works here without it.
      console.error('Story Memory did not sync:', error)
    } finally {
      running = undefined
    }
  })())
}
