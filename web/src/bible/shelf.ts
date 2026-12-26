import type { BibleImport, ImportLine } from './types'

/** Where story bibles are kept. Every call throws when it can't be reached. */
export interface ImportShelf {
  /** Newest first. */
  list(story: string): Promise<ImportLine[]>
  read(story: string, id: string): Promise<BibleImport | undefined>
  /** What was read and decided before, without the documents. Newest first. */
  past(story: string, but: string): Promise<Pick<BibleImport, 'id' | 'work' | 'proposals'>[]>
  add(story: string, doc: BibleImport): Promise<void>
  save(story: string, id: string, change: Partial<Pick<BibleImport, 'status' | 'work' | 'proposals'>>): Promise<void>
  remove(story: string, id: string): Promise<void>
}

const TOO_LONG = 60_000
/** Earlier bibles to look back at. */
const BACK = 5

/** The account's. Naming the writer in every call keeps a late one off the next account. */
async function accountShelf(user_id: string): Promise<ImportShelf> {
  const { supabase } = await import('@/lib/supabaseClient')
  const table = () => supabase.from('bible_imports')
  const limit = () => AbortSignal.timeout(TOO_LONG)
  return {
    async list(story_id) {
      const { data, error } = await table()
        .select('id, name, status, created_at').match({ user_id, story_id })
        .order('created_at', { ascending: false }).limit(100).abortSignal(limit())
      if (error) throw error
      return data.map(r => ({ id: r.id, name: r.name, status: r.status, at: Date.parse(r.created_at) }))
    },
    async read(story_id, id) {
      const { data, error } = await table()
        .select('id, name, source, status, work, proposals, created_at').match({ user_id, story_id, id }).abortSignal(limit())
      if (error) throw error
      const [row] = data
      if (!row) return undefined
      const { created_at, ...doc } = row
      return { ...doc, at: Date.parse(created_at) } as BibleImport
    },
    async past(story_id, but) {
      const { data, error } = await table()
        .select('id, work, proposals').match({ user_id, story_id }).neq('id', but)
        .order('created_at', { ascending: false }).limit(BACK).abortSignal(limit())
      if (error) throw error
      return data as Pick<BibleImport, 'id' | 'work' | 'proposals'>[]
    },
    async add(story_id, { at, ...doc }) {
      // Sent again after a lost reply, it is still the same one.
      const { error } = await table()
        .upsert({ user_id, story_id, ...doc, created_at: new Date(at).toISOString(), updated_at: new Date().toISOString() })
        .abortSignal(limit())
      if (error) throw error
    },
    async save(story_id, id, change) {
      const { error } = await table()
        .update({ ...change, updated_at: new Date().toISOString() }).match({ user_id, story_id, id }).abortSignal(limit())
      if (error) throw error
    },
    async remove(story_id, id) {
      const { error } = await table().delete().match({ user_id, story_id, id }).abortSignal(limit())
      if (error) throw error
    },
  }
}

const NAME = 'halfwriter-bibles'
type Row = BibleImport & { story: string }

const asked = <T,>(request: IDBRequest<T>) =>
  new Promise<T>((done, fail) => {
    request.onsuccess = () => done(request.result)
    request.onerror = () => fail(request.error)
  })

async function rows() {
  const opening = indexedDB.open(NAME, 1)
  opening.onupgradeneeded = () => {
    opening.result.createObjectStore('docs', { keyPath: ['story', 'id'] }).createIndex('story', 'story')
  }
  const db = await asked(opening)
  // Closed again each time, so an update in another tab never waits for this one.
  return async <T,>(mode: IDBTransactionMode, use: (docs: IDBObjectStore) => Promise<T>) => {
    try {
      return await use(db.transaction('docs', mode).objectStore('docs'))
    } finally {
      db.close()
    }
  }
}

/** This browser's, for a writer who isn't signed in. A bible can be too long for the usual storage. */
export const browserShelf: ImportShelf = {
  async list(story) {
    const all = await allOf(story)
    return all.map(({ id, name, at, status }) => ({ id, name, at, status }))
  },
  async read(story, id) {
    const row = await (await rows())('readonly', docs => asked<Row | undefined>(docs.get([story, id])))
    if (!row) return undefined
    const { story: _, ...doc } = row
    return doc
  },
  async past(story, but) {
    return (await allOf(story)).filter(r => r.id !== but).slice(0, BACK).map(({ id, work, proposals }) => ({ id, work, proposals }))
  },
  async add(story, doc) {
    await (await rows())('readwrite', docs => asked(docs.put({ ...doc, story })))
  },
  async save(story, id, change) {
    await (await rows())('readwrite', async docs => {
      const row = await asked<Row | undefined>(docs.get([story, id]))
      if (row) await asked(docs.put({ ...row, ...change }))
    })
  },
  async remove(story, id) {
    await (await rows())('readwrite', docs => asked(docs.delete([story, id])))
  },
}

const allOf = async (story: string) =>
  (await (await rows())('readonly', docs => asked<Row[]>(docs.index('story').getAll(story)))).sort((a, b) => b.at - a.at)

export const shelfFor = async (user: string | null | undefined): Promise<ImportShelf> =>
  user ? accountShelf(user) : browserShelf

/** Story bibles brought in while signed out follow their stories into the account. */
export async function moveImports(ids: Map<string, string>, user: string) {
  const account = await accountShelf(user)
  for (const [from, to] of ids)
    for (const { story: _, ...doc } of await allOf(from)) {
      await account.add(to, doc)
      await browserShelf.remove(from, doc.id)
    }
}
