import { nanoid } from '@reduxjs/toolkit'
import type { Project } from '@/utils/types'

type Stories = Record<string, Project>

/** Where an account keeps its stories. Every call throws when it can't be reached. */
export interface Cloud {
  list(): Promise<{ id: string; rev: string }[]>
  read(ids: string[]): Promise<{ id: string; rev: string; story: Project }[]>
  /** Saves over version `was`, or as new without it. False when it holds something else by now. */
  write(story: Project, rev: string, was?: string): Promise<boolean>
  /** Deletes only that version. */
  remove(id: string, was: string): Promise<void>
}

/** An account's stories as this browser last had them. */
export interface Shelf {
  projects: Stories
  /** The version each story here was last level with. */
  revs: Record<string, string>
  /** Versions being sent. Tells our own save apart from another device's when the reply is lost. */
  sent: Record<string, string>
  /** Stories changed here and not saved to the account yet. */
  dirty: string[]
}

interface Options {
  cloud: Cloud
  shelf?: Shelf
  stories: () => Stories
  receive: (change: { put: Project[]; drop: string[] }) => void
  /** True while the page holds typing that has not reached the store. */
  busy: () => boolean
  /** Stores the shelf, so a closed tab can pick up from it. */
  keep: () => void
  /** After every attempt, with the error if it failed. */
  done: (error?: unknown) => void
  /** Titles changed both here and elsewhere. Both versions were kept. */
  clashed: (titles: string[]) => void
}

const SOON = 3_000
const LATER = 30_000

const stable = (value: unknown) =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  )

/** Same content, whatever order it was stored in. */
export const alike = (a: unknown, b: unknown) => a === b || stable(a) === stable(b)

/** Which scene is open says nothing about the writing. */
const sameWriting = (a: Project, b: Project) =>
  a === b || alike({ ...a, current: '' }, { ...b, current: '' })

export const freeId = (id: string, taken: (id: string) => boolean) => {
  let free = id
  for (let n = 2; taken(free); n++) free = `${id}-${n}`
  return free
}

const wait = (ms: number) => new Promise(done => setTimeout(done, ms))

/**
 * Keeps the stories here level with the account. Writing is never dropped: a story
 * changed in two places is kept twice, and one deleted elsewhere but edited here stays.
 */
export function createSync({ cloud, shelf, stories, receive, busy, keep, done, clashed }: Options) {
  const revs = { ...shelf?.revs }
  const sent = { ...shelf?.sent }
  /** Each story as the account has it. Store objects never mutate, so `!==` means edited. */
  const clean: Stories = {}
  for (const [id, story] of Object.entries(shelf?.projects ?? {}))
    if (!shelf!.dirty.includes(id)) {
      clean[id] = story
      // A tab with an older app took it without its versions, see lib/versions.ts. Asking again brings them.
      if ('versions' in story) delete revs[id]
    }

  let running: Promise<boolean> | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let receiving = false
  let stopped = false

  const dirty = () => Object.values(stories()).filter(s => clean[s.id] !== s)
  const unsaved = () => dirty().length > 0 || Object.keys(revs).some(id => !stories()[id])
  const forget = (id: string) => {
    delete revs[id]
    delete clean[id]
  }
  const hand = (put: Project[], drop: string[] = []) => {
    receiving = true
    receive({ put, drop })
    receiving = false
  }

  /** One round. False when it has to look again. */
  async function round() {
    const there = new Map((await cloud.list()).map(({ id, rev }) => [id, rev]))

    // A save whose reply got lost still counts.
    for (const id of Object.keys(sent)) {
      if (there.get(id) === sent[id]) revs[id] = sent[id]
      delete sent[id]
    }

    // Deleted here. A version we never saw is left alone and comes back below.
    for (const id of Object.keys(revs)) {
      if (stories()[id]) continue
      if (there.get(id) === revs[id]) {
        await cloud.remove(id, revs[id])
        there.delete(id)
      }
      forget(id)
    }

    // Newer there.
    const news = [...there.keys()].filter(id => there.get(id) !== revs[id])
    const titles: string[] = []
    for (const { id, rev, story } of news.length ? await cloud.read(news) : []) {
      if (stopped || busy()) return false
      const mine = stories()[id]
      const base = clean[id]
      if (!mine || (base && sameWriting(mine, base)) || sameWriting(mine, story)) {
        hand([story])
        clean[id] = stories()[id]
      } else {
        // The one being written keeps its place. The other becomes a story of its own.
        const copy = freeId(id, free => Boolean(stories()[free]) || there.has(free))
        hand([{ ...story, id: copy, title: `${story.title} (from another device)` }])
        titles.push(mine.title)
      }
      revs[id] = rev
    }
    if (titles.length) clashed(titles)

    // Gone there.
    for (const id of Object.keys(revs)) {
      if (there.has(id)) continue
      if (stopped || busy()) return false
      if (clean[id] === stories()[id]) hand([], [id])
      forget(id)
    }

    // Newer here. New stories go first: a kept copy has to be safe before the
    // story it came from is saved over.
    let failed: unknown
    for (const { id } of dirty().sort((a, b) => Number(a.id in revs) - Number(b.id in revs))) {
      const story = stories()[id]
      if (stopped) return false
      if (!story || story === clean[id]) continue
      const rev = (sent[id] = nanoid())
      keep()
      try {
        if (!(await cloud.write(story, rev, revs[id]))) return false
      } catch (error) {
        if (!(id in revs)) throw error
        failed ??= error
        continue
      }
      revs[id] = rev
      clean[id] = story
      delete sent[id]
    }
    if (failed) throw failed
    return true
  }

  async function run() {
    let error: unknown
    try {
      for (let tries = 0; tries < 6 && !stopped; tries++) {
        if (await round()) break
        await wait(busy() ? 400 : 50)
      }
    } catch (e) {
      error = e
    }
    running = undefined
    if (stopped) return false
    done(error)
    if (error) soon(LATER)
    else if (unsaved()) soon()
    return !error
  }

  const now = () => {
    clearTimeout(timer)
    timer = undefined
    return (running ??= run())
  }

  const soon = (ms = SOON) => {
    if (receiving || stopped) return
    timer ??= setTimeout(now, ms)
  }

  return {
    now,
    soon,
    unsaved,
    /** Saves everything still open. False when some of it could not be saved. */
    async finish() {
      for (let tries = 0; tries < 4; tries++) {
        if (busy()) await wait(700)
        if (!unsaved()) return true
        if (!(await now())) break
      }
      return !busy() && !unsaved()
    },
    shelf: (): Shelf => ({
      projects: stories(),
      revs: { ...revs },
      sent: { ...sent },
      dirty: dirty().map(s => s.id),
    }),
    stop() {
      stopped = true
      clearTimeout(timer)
    },
  }
}

export type Sync = ReturnType<typeof createSync>
