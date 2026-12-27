import { readSaved, talksKey, writeSaved } from '@/utils/storage'
import type { Message, Talk } from '@/utils/types'
import { memory } from './memorySlice'
import type created from './store'

type Store = typeof created
type Talks = Record<string, Talk[]>

/** Where an account keeps its conversations. Every call throws when it can't be reached. */
export interface TalkCloud {
  list(): Promise<{ story: string; id: string; at: string }[]>
  read(story: string, ids: string[]): Promise<{ talk: Talk; at: string }[]>
  /** Saves over version `was`, or as new without it. Null when it holds something else by now. */
  write(story: string, talk: Talk, was?: string): Promise<string | null>
  remove(story: string, id: string): Promise<void>
}

interface Shelf {
  talks: Talks
  /** The version each was last level with, by "story/talk". */
  seen: Record<string, string>
  dirty: string[]
  gone: string[]
}

const keyOf = (story: string, id: string) => `${story}/${id}`
const flat = (talks: Talks) =>
  new Map(Object.entries(talks).flatMap(([story, all]) => all.map(talk => [keyOf(story, talk.id), { story, talk }] as const)))

/** Both sides' messages. One changed on both keeps the version from here, unless it was taken out there. */
export function mergeTalk(mine: Talk, theirs: Talk): Talk {
  const here = new Map(mine.messages.map(m => [m.id, m]))
  const there = new Set(theirs.messages.map(m => m.id))
  const messages: Message[] = [
    ...theirs.messages.map(m => (m.gone ? m : (here.get(m.id) ?? m))),
    ...mine.messages.filter(m => !there.has(m.id)),
  ]
  return { ...theirs, ...mine, at: Math.max(mine.at, theirs.at), messages }
}

/**
 * Keeps one writer's conversations in this browser, and level with their account when there is one. A message is
 * never dropped: a conversation carried on in two places ends up with the messages of both.
 */
export function openTalks(store: Store, user: string | null, cloud?: TalkCloud) {
  const place = talksKey(user)
  const kept = readSaved<Partial<Shelf>>(place)
  const seen = { ...kept?.seen }
  const dirty = new Set(kept?.dirty)
  const gone = new Set(kept?.gone)
  let last: Talks = kept?.talks ?? {}
  let timer: ReturnType<typeof setTimeout> | undefined
  let later: ReturnType<typeof setTimeout> | undefined
  let running: Promise<boolean> | undefined
  let stopped = false

  const talks = () => store.getState().memory.talks
  const stories = () => store.getState().library.projects
  const save = () => {
    clearTimeout(timer)
    timer = undefined
    const shelf: Shelf = { talks: talks(), seen, dirty: [...dirty], gone: [...gone] }
    if (Object.keys(shelf.talks).length || dirty.size || gone.size) writeSaved(place, shelf)
    else localStorage.removeItem(place)
  }
  const receive = (next: Talks) => {
    last = next
    store.dispatch(memory.talksPut(next))
    save()
  }
  store.dispatch(memory.talksPut(last))

  const unsubscribe = store.subscribe(() => {
    const next = talks()
    if (next === last) return
    const [before, after] = [flat(last), flat(next)]
    last = next
    after.forEach(({ talk }, key) => talk !== before.get(key)?.talk && dirty.add(key) && gone.delete(key))
    before.forEach((_, key) => {
      if (after.has(key)) return
      dirty.delete(key)
      if (seen[key]) gone.add(key)
    })
    timer ??= setTimeout(save, 500)
    if (cloud) later ??= setTimeout(() => void sync(), 3_000)
  })

  /** One round. False when something changed there meanwhile. */
  async function round() {
    const rows = await cloud!.list()
    const there = new Map(rows.map(r => [keyOf(r.story, r.id), r]))
    for (const key of [...gone]) {
      const row = there.get(key)
      if (row) await cloud!.remove(row.story, row.id)
      there.delete(key)
      gone.delete(key)
      delete seen[key]
    }

    const news = new Map<string, string[]>()
    there.forEach((row, key) => {
      if (seen[key] !== row.at) news.set(row.story, [...(news.get(row.story) ?? []), row.id])
    })
    for (const [story, ids] of news) {
      const arrived = await cloud!.read(story, ids)
      if (stopped) return true
      const mine = [...(talks()[story] ?? [])]
      for (const { talk, at } of arrived) {
        const key = keyOf(story, talk.id)
        const index = mine.findIndex(t => t.id === talk.id)
        if (index < 0) mine.push(talk)
        else mine[index] = dirty.has(key) ? mergeTalk(mine[index], talk) : talk
        seen[key] = at
      }
      receive({ ...talks(), [story]: mine.sort((a, b) => b.at - a.at) })
    }

    for (const key of Object.keys(seen)) {
      if (there.has(key)) continue
      const story = key.slice(0, key.lastIndexOf('/'))
      delete seen[key]
      // A deleted story can still be brought back, and then its conversations count as new.
      if (stories()[story] && !dirty.has(key))
        receive({ ...talks(), [story]: (talks()[story] ?? []).filter(t => keyOf(story, t.id) !== key) })
      else dirty.add(key)
    }

    let level = true
    for (const key of [...dirty]) {
      const found = flat(talks()).get(key)
      if (!found) dirty.delete(key)
      if (!found || !stories()[found.story]) continue
      const at = await cloud!.write(found.story, found.talk, seen[key])
      if (stopped) return true
      if (!at) {
        level = false
        delete seen[key]
        continue
      }
      seen[key] = at
      if (flat(talks()).get(key)?.talk === found.talk) dirty.delete(key)
    }
    return level
  }

  function sync() {
    clearTimeout(later)
    later = undefined
    if (!cloud || stopped) return Promise.resolve(true)
    return (running ??= (async () => {
      try {
        for (let tries = 0; tries < 3 && !stopped; tries++) if (await round()) break
        if (!stopped) save()
        return true
      } catch (error) {
        console.error('Conversations did not sync:', error)
        return false
      } finally {
        running = undefined
      }
    })())
  }

  return {
    sync,
    /** Only what belongs to a story that is still there has to reach the account. */
    unsaved: () => gone.size > 0 || [...dirty].some(key => stories()[key.slice(0, key.lastIndexOf('/'))]),
    leaving: () => timer && save(),
    /** Puts them away. In a signed-in browser nothing stays, unless some of it never reached the account. */
    close(clear: boolean) {
      save()
      stopped = true
      clearTimeout(later)
      unsubscribe()
      if (clear) localStorage.removeItem(place)
    },
  }
}

/** Conversations about a story written while signed out. */
export const strayTalks = (story: string) => readSaved<Partial<Shelf>>(talksKey(null))?.talks?.[story] ?? []

export function dropStrayTalks(stories: string[]) {
  const shelf = readSaved<Partial<Shelf>>(talksKey(null))
  if (!shelf?.talks) return
  stories.forEach(id => delete shelf.talks![id])
  writeSaved(talksKey(null), { ...shelf, dirty: [], gone: [], seen: {} })
}
