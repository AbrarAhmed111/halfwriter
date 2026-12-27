import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { emptyProject } from '@/data'
import { ais } from '@/store/aisSlice'
import { keepStories } from '@/store/keep'
import { keyKeeper } from '@/store/keyKeeper'
import { library } from '@/store/librarySlice'
import { memory } from '@/store/memorySlice'
import store from '@/store/store'
import { accountKey, AIS_KEY, LEFT_KEYS_KEY, STORAGE_KEY, talksKey } from '@/utils/storage'

// Everything here is made up: the account, its rows and the server that deletes it.

type Session = { user: { id: string }; access_token: string } | null
let session: Session = null
const listeners = new Set<(event: string, session: Session) => void>()
const turn = (next: Session) => {
  session = next
  listeners.forEach(hear => hear(next ? 'SIGNED_IN' : 'SIGNED_OUT', next))
}
const signOut = jest.fn(async (_: { scope: string }) => {
  turn(null)
  return { error: null }
})
jest.mock('../supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      signOut: (options: { scope: string }) => signOut(options),
      onAuthStateChange: (hear: (event: string, session: Session) => void) => {
        listeners.add(hear)
        hear('INITIAL_SESSION', session)
        return { data: { subscription: { unsubscribe: () => listeners.delete(hear) } } }
      },
    },
  },
}))
let online = true
const reached = <T,>(answer: T) => {
  if (!online) throw new Error('Offline')
  return answer
}
const rows = new Map<string, { id: string; rev: string; story: unknown }>()
const chats = new Map<string, { story: string; id: string; at: string; talk: unknown }>()
jest.mock('../cloud', () => ({
  cloudFor: () => ({
    list: async () => reached([...rows.values()]),
    read: async (ids: string[]) => reached(ids.map(id => rows.get(id))),
    write: async (story: { id: string }, rev: string) => reached(Boolean(rows.set(story.id, { id: story.id, rev, story }))),
    remove: async (id: string) => void reached(rows.delete(id)),
  }),
}))
jest.mock('@/memory/cloud', () => ({
  talkCloud: () => ({
    list: async () => reached([...chats.values()]),
    read: async (_: string, ids: string[]) => reached(ids.map(id => chats.get(id))),
    write: async (story: string, talk: { id: string }) => {
      reached(chats.set(talk.id, { story, id: talk.id, at: '1', talk }))
      return '1'
    },
    remove: async (_: string, id: string) => void reached(chats.delete(id)),
  }),
}))
jest.mock('@/memory/keeper', () => ({ tend: () => {} }))
jest.mock('../keyCloud', () => ({ keyCloudFor: () => ({ list: async () => [] }) }))

const EMILY = { user: { id: 'emily' }, access_token: 'emilys-token' }
const ADAM = { user: { id: 'adam' }, access_token: 'adams-token' }

const held = new Map<string, string>()
const heard = new Set<(e: { key: string; newValue: string | null }) => void>()
const storage = new Proxy(
  {
    getItem: (key: string) => held.get(key) ?? null,
    setItem: (key: string, value: string) => void held.set(key, String(value)),
    removeItem: (key: string) => void held.delete(key),
  },
  { ownKeys: () => [...held.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) },
)
const page = {
  addEventListener: (type: string, hear: never) => void (type === 'storage' && heard.add(hear)),
  removeEventListener: (_: string, hear: never) => void heard.delete(hear),
}
const fetched = jest.fn<typeof fetch>()
const real = global.fetch
const { deleteAccount } = jest.requireActual<typeof import('../deleteAccount')>('../deleteAccount')
const answer = (status: number) => fetched.mockResolvedValueOnce(new Response('{}', { status }))
const until = async (isSo: () => boolean | Promise<boolean>) => {
  for (let i = 0; i < 200 && !(await isSo()); i++) await new Promise(done => setTimeout(done, 10))
  expect(await isSo()).toBe(true)
}
const answered = <T,>(request: IDBRequest<T>) =>
  new Promise<T>((done, fail) => {
    request.onsuccess = () => done(request.result)
    request.onerror = () => fail(request.error)
  })
const openReal = IDBFactory.prototype.open

/** What the browser's database holds in one place, by id. */
async function rowsIn(place: string): Promise<string[]> {
  if (!(await indexedDB.databases()).some(d => d.name === 'halfwriter')) return []
  const db = await answered(openReal.call(indexedDB as never, 'halfwriter') as unknown as IDBOpenDBRequest)
  const found = await answered(db.transaction('rows').objectStore('rows').getAllKeys())
  db.close()
  return (found as [string, string, string][]).filter(([name]) => name === place).map(([, id]) => id)
}
/** Whether anything of Emily's is here, in either place. */
const hasHers = async () =>
  [accountKey('emily'), talksKey('emily')].some(k => held.has(k)) ||
  [...(await rowsIn(accountKey('emily'))), ...(await rowsIn(talksKey('emily')))].length > 0

/** What has nothing to do with Emily's account. */
const others = {
  [accountKey('adam')]: '{"projects":{"his":{}}}',
  [talksKey('adam')]: '{"talks":{}}',
  [talksKey(null)]: '{"talks":{"stray":[]},"seen":{},"dirty":[],"gone":[]}',
  'sb-other-auth-token': '{}',
}

/** Story bibles and edits of signed-out stories, kept as shelf.ts does. */
const shelf = (name: string, use: (docs: IDBObjectStore) => IDBRequest) =>
  new Promise<unknown>((done, fail) => {
    const opening = indexedDB.open(name, 1)
    opening.onupgradeneeded = () => {
      opening.result.createObjectStore('docs', { keyPath: ['story', 'id'] }).createIndex('story', 'story')
    }
    opening.onerror = () => fail(opening.error)
    opening.onsuccess = () => {
      const change = opening.result.transaction('docs', 'readwrite')
      const asked = use(change.objectStore('docs'))
      change.oncomplete = () => (opening.result.close(), done(asked.result))
    }
  })
const put = (name: string, story: string) => shelf(name, docs => docs.put({ story, id: 'one' }))
const kept = (name: string) => shelf(name, docs => docs.getAllKeys())

let stopKeys = () => {}
beforeEach(async () => {
  // The app lets go of a database that is being deleted, and opens it again when it needs it.
  for (const { name } of await indexedDB.databases()) await answered(indexedDB.deleteDatabase(name!))
  held.clear()
  heard.clear()
  rows.clear()
  chats.clear()
  fetched.mockReset()
  signOut.mockClear()
  online = true
  Object.assign(globalThis, { localStorage: storage, window: page, document: page, fetch: fetched })
  Object.entries(others).forEach(([key, value]) => held.set(key, value))
  held.set(STORAGE_KEY, JSON.stringify({ library: { projects: { stray: emptyProject('stray', 'Stray', '') } } }))
  held.set(LEFT_KEYS_KEY, '["k"]')
  session = EMILY
  stopKeys = keyKeeper.start()
  keepStories(store as never)
  if (listeners.size) turn(EMILY)
  await until(() => store.getState().memory.owner === 'emily' && store.getState().desk.ready)
  store.dispatch(library.projectPut(emptyProject('hers', 'Hers', '')))
  store.dispatch(memory.talkPut({ project: 'hers', talk: { id: 't', title: 'T', at: 1, messages: [] } as never }))
  store.dispatch(ais.keyAdded('gemini', 'sk-hers'))
  await until(async () => (await rowsIn(accountKey('emily'))).includes('hers') && (await rowsIn(talksKey('emily'))).length > 0)
  await until(() => held.get(AIS_KEY)!.includes('sk-hers'))
})
afterEach(async () => {
  turn(null)
  await until(() => store.getState().memory.owner === null)
  stopKeys()
  global.fetch = real
})

const expectOthersKept = async () => {
  for (const [key, value] of Object.entries(others)) expect(held.get(key)).toBe(value)
  expect(await rowsIn(STORAGE_KEY)).toEqual(['stray'])
}

describe('deleting an account', () => {
  it('asks the server, then clears what this browser held for it and nothing else', async () => {
    answer(200)
    expect(await deleteAccount('emily')).toBe('deleted')
    const [url, init] = fetched.mock.calls[0]
    expect(String(url)).toMatch(/\/api\/account\/delete$/)
    expect(init!.headers).toMatchObject({ Authorization: 'Bearer emilys-token' })
    // Whose account it is comes from the sign-in alone.
    expect(JSON.parse(init!.body as string)).toEqual({ confirm: 'delete my account' })
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect([...held.keys()].filter(k => k.includes('emily'))).toEqual([])
    expect(await hasHers()).toBe(false)
    expect(held.has(LEFT_KEYS_KEY)).toBe(false)
    expect(held.get(AIS_KEY)).not.toContain('sk-hers')
    await expectOthersKept()
  })

  it('clears writing that never reached the account too', async () => {
    online = false
    store.dispatch(library.projectPut(emptyProject('late', 'Late', '')))
    answer(200)
    expect(await deleteAccount('emily')).toBe('deleted')
    // Long enough for anything still waiting to be saved.
    await new Promise(done => setTimeout(done, 700))
    expect(await hasHers()).toBe(false)
    await expectOthersKept()
  })

  it.each(['halfwriter-edits', 'halfwriter-bibles'])('clears what %s kept of stories that moved into the account', async name => {
    await put(name, 'moved')
    await put(name, 'stray')
    answer(200)
    expect(await deleteAccount('emily')).toBe('deleted')
    expect(await kept(name)).toEqual([['stray', 'one']])
    // The other one was never made, and still isn't, so the app can set it up later.
    expect((await indexedDB.databases()).map(d => d.name).sort()).toEqual(['halfwriter', name])
  })

  it('is deleted all the same when the browser’s database is out of order', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    jest.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new Error('Out of order')
    })
    answer(200)
    expect(await deleteAccount('emily')).toBe('deleted')
    jest.restoreAllMocks()
    expect(await hasHers()).toBe(false)
  })

  it('clears it again when another tab puts it back while closing', async () => {
    answer(200)
    await deleteAccount('emily')
    held.set(accountKey('emily'), '{}')
    heard.forEach(hear => hear({ key: accountKey('emily'), newValue: '{}' }))
    heard.forEach(hear => hear({ key: accountKey('adam'), newValue: '{}' }))
    expect(held.has(accountKey('emily'))).toBe(false)
    await expectOthersKept()
  })

  it.each([
    [401, 'signIn'],
    [429, 'busy'],
    [502, 'failed'],
    [503, 'off'],
  ])('keeps everything here when the server answers %i, and can be tried again', async (status, outcome) => {
    answer(status)
    expect(await deleteAccount('emily')).toBe(outcome)
    expect(signOut).not.toHaveBeenCalled()
    expect(await hasHers()).toBe(true)
    expect(store.getState().library.projects).toHaveProperty('hers')
    answer(200)
    expect(await deleteAccount('emily')).toBe('deleted')
    expect(await hasHers()).toBe(false)
  })

  it('says so when the server can’t be reached', async () => {
    fetched.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect(await deleteAccount('emily')).toBe('failed')
    expect(signOut).not.toHaveBeenCalled()
  })

  it('never deletes the account of someone who signed in meanwhile', async () => {
    session = ADAM
    expect(await deleteAccount('emily')).toBe('signIn')
    session = null
    expect(await deleteAccount('emily')).toBe('signIn')
    expect(fetched).not.toHaveBeenCalled()
  })
})
