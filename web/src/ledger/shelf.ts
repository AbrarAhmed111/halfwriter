import type { SceneRead } from './types'

/** Where readings are kept. They can always be made again, so losing one costs tokens and nothing else. */
export interface ReadShelf {
  all(story: string): Promise<SceneRead[]>
  put(story: string, read: SceneRead): Promise<void>
  drop(story: string, scenes: string[]): Promise<void>
}

const TOO_LONG = 60_000
const PAGE = 500

/** The account's. Naming the writer in every call keeps a late one off the next account. */
async function accountShelf(user_id: string): Promise<ReadShelf> {
  const { supabase } = await import('@/lib/supabaseClient')
  const table = () => supabase.from('story_readings')
  const limit = () => AbortSignal.timeout(TOO_LONG)
  return {
    async all(story_id) {
      const found: SceneRead[] = []
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await table().select('body').match({ user_id, story_id }).order('scene_id').range(from, from + PAGE - 1).abortSignal(limit())
        if (error) throw error
        found.push(...data.map(r => r.body as SceneRead))
        if (data.length < PAGE) return found
      }
    },
    async put(story_id, read) {
      const { error } = await table()
        .upsert({ user_id, story_id, scene_id: read.scene, stamp: read.stamp, body: read, read_at: new Date(read.at).toISOString() })
        .abortSignal(limit())
      if (error) throw error
    },
    async drop(story_id, scenes) {
      if (!scenes.length) return
      const { error } = await table().delete().match({ user_id, story_id }).in('scene_id', scenes).abortSignal(limit())
      if (error) throw error
    },
  }
}

const asked = <T,>(request: IDBRequest<T>) =>
  new Promise<T>((done, fail) => {
    request.onsuccess = () => done(request.result)
    request.onerror = () => fail(request.error)
  })

async function inBrowser<T>(mode: IDBTransactionMode, use: (docs: IDBObjectStore) => Promise<T>) {
  const opening = indexedDB.open('halfwriter-readings', 1)
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore('reads', { keyPath: ['story', 'scene'] }).createIndex('story', 'story')
  }
  const db = await asked(opening)
  try {
    return await use(db.transaction('reads', mode).objectStore('reads'))
  } finally {
    // Closed again each time, so an update in another tab never waits for this one.
    db.close()
  }
}

/** This browser's, for a writer who isn't signed in. */
export const browserShelf: ReadShelf = {
  all: async story =>
    (await inBrowser('readonly', docs => asked<(SceneRead & { story: string })[]>(docs.index('story').getAll(story)))).map(({ story: _, ...read }) => read),
  put: async (story, read) => void (await inBrowser('readwrite', docs => asked(docs.put({ ...read, story })))),
  drop: async (story, scenes) => void (await inBrowser('readwrite', docs => Promise.all(scenes.map(s => asked(docs.delete([story, s])))))),
}

export const shelfFor = async (user: string | null | undefined): Promise<ReadShelf> => (user ? accountShelf(user) : browserShelf)

/** Readings made while signed out follow their stories into the account. */
export async function moveReads(ids: Map<string, string>, user: string) {
  const account = await accountShelf(user)
  for (const [from, to] of ids) {
    const all = await browserShelf.all(from)
    for (const read of all) await account.put(to, read)
    await browserShelf.drop(from, all.map(r => r.scene))
  }
}
