import { lineOf } from '@/store/editSlice'
import type { EditLine, EditSession } from './types'

/** Where edits are kept. Every call throws when it can't be reached. */
export interface EditShelf {
  /** Newest first. */
  list(story: string): Promise<EditLine[]>
  read(story: string, id: string): Promise<EditSession | undefined>
  /** Also takes the place of an earlier state. */
  put(story: string, doc: EditSession): Promise<void>
  remove(story: string, id: string): Promise<void>
}

const TOO_LONG = 60_000

/** The account's. Naming the writer in every call keeps a late one off the next account. */
async function accountShelf(user_id: string): Promise<EditShelf> {
  const { supabase } = await import('@/lib/supabaseClient')
  const table = () => supabase.from('story_edits')
  const limit = () => AbortSignal.timeout(TOO_LONG)
  return {
    async list(story_id) {
      const { data, error } = await table()
        .select('id, name, mode, status, created_at').match({ user_id, story_id })
        .order('created_at', { ascending: false }).limit(100).abortSignal(limit())
      if (error) throw error
      return data.map(r => ({ id: r.id, name: r.name, mode: r.mode, status: r.status, at: Date.parse(r.created_at) }))
    },
    async read(story_id, id) {
      const { data, error } = await table().select('doc').match({ user_id, story_id, id }).abortSignal(limit())
      if (error) throw error
      return data[0]?.doc as EditSession | undefined
    },
    async put(story_id, doc) {
      const { id, name, mode, status, at } = doc
      const { error } = await table()
        .upsert({ user_id, story_id, id, name, mode, status, doc, created_at: new Date(at).toISOString(), updated_at: new Date().toISOString() })
        .abortSignal(limit())
      if (error) throw error
    },
    async remove(story_id, id) {
      const { error } = await table().delete().match({ user_id, story_id, id }).abortSignal(limit())
      if (error) throw error
    },
  }
}

type Row = EditSession & { story: string }

const asked = <T,>(request: IDBRequest<T>) =>
  new Promise<T>((done, fail) => {
    request.onsuccess = () => done(request.result)
    request.onerror = () => fail(request.error)
  })

async function inBrowser<T>(mode: IDBTransactionMode, use: (docs: IDBObjectStore) => Promise<T>) {
  const opening = indexedDB.open('halfwriter-edits', 1)
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore('docs', { keyPath: ['story', 'id'] }).createIndex('story', 'story')
  }
  const db = await asked(opening)
  try {
    return await use(db.transaction('docs', mode).objectStore('docs'))
  } finally {
    // Closed again each time, so an update in another tab never waits for this one.
    db.close()
  }
}

const allOf = async (story: string) =>
  (await inBrowser('readonly', docs => asked<Row[]>(docs.index('story').getAll(story)))).sort((a, b) => b.at - a.at)

/** This browser's, for a writer who isn't signed in. */
export const browserShelf: EditShelf = {
  list: async story => (await allOf(story)).map(lineOf),
  async read(story, id) {
    const row = await inBrowser('readonly', docs => asked<Row | undefined>(docs.get([story, id])))
    if (!row) return undefined
    const { story: _, ...doc } = row
    return doc
  },
  put: async (story, doc) => void (await inBrowser('readwrite', docs => asked(docs.put({ ...doc, story })))),
  remove: async (story, id) => void (await inBrowser('readwrite', docs => asked(docs.delete([story, id])))),
}

export const shelfFor = async (user: string | null | undefined): Promise<EditShelf> =>
  user ? accountShelf(user) : browserShelf

/** Edits made while signed out follow their stories into the account. */
export async function moveEdits(ids: Map<string, string>, user: string) {
  const account = await accountShelf(user)
  for (const [from, to] of ids)
    for (const { story: _, ...doc } of await allOf(from)) {
      await account.put(to, doc)
      await browserShelf.remove(from, doc.id)
    }
}
