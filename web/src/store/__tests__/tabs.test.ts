import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import type { AiId, ApiKey, KeyRow } from '@/utils/ais'
import { AIS_KEY } from '@/utils/storage'

const SESSION = 'sb-test-auth-token'

const plain = (id: string): ApiKey => ({ id, secret: `sk-${id}`, rests: {} })
const kept = (id: string, user = 'a'): ApiKey => ({
  id,
  saved: { user, sealed: `v1.${id}`, last4: 'wxyz', fingerprint: id, created_at: '2026-12-01' },
  rests: {},
})
const rowOf = (key: ApiKey): KeyRow => {
  const { user: _, ...rest } = key.saved!
  return { ...rest, id: key.id, provider: 'gemini' as AiId }
}

type Session = { user: { id: string } } | null
type Listener = (event: string, session: Session) => void

/** One browser: storage its tabs share, and what each tab has yet to hear about. */
let disk: Map<string, string>
let tabs: Tab[]
let accounts: Record<string, KeyRow[]>
let writes: string[]
/** The tab whose code is being run. */
let active: Tab
/** Holds the logout request open. */
let logout: Promise<void>
let signOutFails: boolean
let full: boolean

interface Tab {
  /** Events in the order they were sent. A slow tab hears them late. */
  inbox: (() => void)[]
  onStorage: Set<(e: StorageEvent) => void>
  listeners: Set<Listener>
  store: typeof import('../store').default
  keep: typeof import('../keep')
  keys: typeof import('../keys').keys
  stop: () => void
}

const as = <T,>(tab: Tab, run: () => T) => {
  active = tab
  return run()
}
const settle = () => jest.advanceTimersByTimeAsync(200)
const others = () => tabs.filter(t => t !== active)
const onDisk = () => disk.get(AIS_KEY) ?? ''
const here = (tab: Tab) => (tab.store.getState().ais.gemini?.keys ?? []).map(k => k.id)

/** The tab wakes and hears everything sent to it so far. */
async function wake(tab: Tab) {
  while (tab.inbox.length) {
    as(tab, tab.inbox.shift()!)
    await settle()
  }
}
/** Every tab hears everything, until nothing more is sent. */
async function calm() {
  for (let round = 0; round < 10; round++) {
    if (!tabs.some(t => t.inbox.length)) return
    for (const tab of tabs) await wake(tab)
  }
  throw new Error('The tabs never stop telling each other things')
}

const session = (): Session => JSON.parse(disk.get(SESSION) ?? 'null')
const tell = (tab: Tab, event: string, now: Session) => tab.listeners.forEach(l => l(event, now))

/** Works in the order of auth-js: storage, then other tabs, then this one, then the request. */
const authFor = (tab: Tab) => ({
  onAuthStateChange(listener: Listener) {
    tab.listeners.add(listener)
    void Promise.resolve().then(() => tab.listeners.has(listener) && listener('INITIAL_SESSION', session()))
    return { data: { subscription: { unsubscribe: () => tab.listeners.delete(listener) } } }
  },
  async signOut() {
    if (signOutFails) throw new Error('Storage is blocked')
    endSession(tab)
    await logout
    return { error: null }
  },
})
function endSession(tab: Tab) {
  disk.delete(SESSION)
  tabs.filter(t => t !== tab).forEach(t => t.inbox.push(() => tell(t, 'SIGNED_OUT', null)))
  tell(tab, 'SIGNED_OUT', null)
}
function signIn(tab: Tab, user: string) {
  const now = { user: { id: user } }
  disk.set(SESSION, JSON.stringify(now))
  tell(tab, 'SIGNED_IN', now)
}

/** Opens the app in a tab of its own, with its own copy of every module. */
async function open(pageFirst = true) {
  const tab = { inbox: [], onStorage: new Set(), listeners: new Set() } as unknown as Tab
  tabs.push(tab)
  active = tab
  jest.resetModules()
  delete (globalThis as { stopKeeping?: () => void }).stopKeeping
  jest.doMock('@/components/ui/toast', () => ({ notify: jest.fn(), notifyOops: jest.fn() }))
  // A tab may ask for this again after a later one opened and replaced the stand-ins.
  jest.doMock('@/lib/supabaseClient', () => ({
    get supabase() {
      return { auth: authFor(active) }
    },
  }))
  jest.doMock('@/lib/cloud', () => ({
    cloudFor: () => ({ list: async () => [], read: async () => [], write: async () => true, remove: async () => {} }),
  }))
  jest.doMock('@/lib/keyCloud', () => ({
    keyCloudFor: (user: string) => ({ list: async () => accounts[user] ?? [] }),
  }))
  tab.store = (await import('../store')).default
  tab.keep = await import('../keep')
  tab.keys = (await import('../keys')).keys
  const { keyKeeper } = await import('../keyKeeper')
  active = tab
  // React runs the page's effect before the one in Providers.
  if (pageFirst) tab.keep.keepStories(tab.store)
  tab.stop = keyKeeper.start()
  if (!pageFirst) tab.keep.keepStories(tab.store)
  await settle()
  return tab
}

const put = (...keys: ApiKey[]) => disk.set(AIS_KEY, JSON.stringify({ gemini: { keys } }))
const signedIn = (user: string, ...keys: ApiKey[]) => {
  disk.set(SESSION, JSON.stringify({ user: { id: user } }))
  accounts[user] = keys.map(rowOf)
}

beforeEach(() => {
  jest.useFakeTimers()
  disk = new Map()
  tabs = []
  accounts = {}
  writes = []
  logout = Promise.resolve()
  signOutFails = false
  full = false
  const storage = new Proxy(
    {
      getItem: (key: string) => disk.get(key) ?? null,
      removeItem: (key: string) => void disk.delete(key),
      setItem(key: string, value: string) {
        if (full) throw new Error('No room')
        if (key === AIS_KEY) writes.push(value)
        // As in a browser, saving the same thing again tells nobody.
        if (disk.get(key) === value) return
        disk.set(key, value)
        others().forEach(t =>
          t.inbox.push(() => t.onStorage.forEach(hear => hear({ key } as StorageEvent))),
        )
      },
    },
    { ownKeys: () => [...disk.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) },
  )
  const on = (type: string, hear: (e: StorageEvent) => void) =>
    void (type === 'storage' && active.onStorage.add(hear))
  const off = (_: string, hear: (e: StorageEvent) => void) => void active.onStorage.delete(hear)
  const page = { addEventListener: on, removeEventListener: off }
  Object.assign(globalThis, { localStorage: storage, window: page, document: page })
})
afterEach(() => {
  jest.useRealTimers()
  for (const name of ['localStorage', 'window', 'document', 'stopKeeping'])
    delete (globalThis as Record<string, unknown>)[name]
})

describe('signing out', () => {
  it.each([
    ['only a browser key', [plain('p')]],
    ['a browser key and a saved one', [plain('p'), kept('s')]],
  ])('leaves nothing behind when another tab wakes later, with %s', async (_, keys) => {
    signedIn('a', ...keys.filter(k => k.saved))
    put(...keys)
    const one = await open()
    const two = await open()
    await calm()
    expect(here(two)).toEqual(keys.map(k => k.id))

    await Promise.all([as(one, () => one.keep.signOut()), settle()])
    expect(onDisk()).toBe('{}')
    await wake(two)
    expect(onDisk()).not.toContain('sk-p')
    await calm()
    expect(onDisk()).not.toContain('sk-p')
    expect([here(one), here(two)]).toEqual([[], []])
  })

  it('clears the keys without waiting for the logout request', async () => {
    signedIn('a')
    put(plain('p'))
    const one = await open()
    let answer!: () => void
    logout = new Promise(done => (answer = done))
    const leaving = as(one, () => one.keep.signOut())
    await settle()
    expect(session()).toBeNull()
    expect(onDisk()).toBe('{}')
    answer()
    await leaving
  })

  it('keeps the keys when it fails', async () => {
    signedIn('a')
    put(plain('p'))
    const one = await open()
    signOutFails = true
    const leaving = expect(as(one, () => one.keep.signOut())).rejects.toThrow('blocked')
    await settle()
    await leaving
    expect(here(one)).toEqual(['p'])
    expect(onDisk()).toContain('sk-p')
    // The writer chose to stay, so a session that ends by itself later is no sign-out.
    as(one, () => endSession(one))
    await settle()
    expect(here(one)).toEqual(['p'])
  })
})

it('drops only saved keys, in every tab, when a session ends by itself', async () => {
  signedIn('a', kept('s'))
  put(plain('p'), kept('s'))
  const one = await open()
  const two = await open()
  as(one, () => endSession(one))
  await settle()
  await calm()
  expect([here(one), here(two)]).toEqual([['p'], ['p']])
  expect(onDisk()).toContain('sk-p')
  expect(onDisk()).not.toContain('v1.s')
})

it('doesn’t bring back a key another tab removed when this one hears of the session first', async () => {
  signedIn('a')
  put(plain('p'), plain('q'))
  const one = await open()
  const two = await open()
  as(one, () => void one.keys.remove('gemini', 'p'))
  as(two, () => tell(two, 'TOKEN_REFRESHED', session()))
  await settle()
  expect(here(two)).toEqual(['q'])
  expect(onDisk()).not.toContain('sk-p')
})

it.each([true, false])('loses no key on the first load (page effect first: %s)', async pageFirst => {
  put(plain('p'))
  const out = await open(pageFirst)
  expect(here(out)).toEqual(['p'])
  signedIn('a', kept('s'))
  put(plain('p'), kept('s'))
  const mine = await open(pageFirst)
  expect(here(mine)).toEqual(['p', 's'])
  expect(onDisk()).toContain('sk-p')
})

it('keeps a key that storage had no room for', async () => {
  signedIn('a')
  put(plain('p'))
  const one = await open()
  full = true
  const { ais } = await import('../aisSlice')
  as(one, () => one.store.dispatch(ais.keyAdded('gemini', 'sk-new')))
  as(one, () => tell(one, 'SIGNED_IN', session()))
  await settle()
  expect(here(one)).toHaveLength(2)
})

describe('keys arriving from another tab', () => {
  const arrive = (tab: Tab) => tab.inbox.push(() => tab.onStorage.forEach(h => h({ key: AIS_KEY } as StorageEvent)))

  it.each([
    ['b', ['p', 'mine']],
    [null, ['p']],
  ])('shows only the saved keys of the writer here (%s)', async (user, shown) => {
    if (user) signedIn(user, kept('mine', user))
    const one = await open()
    put(plain('p'), kept('theirs', 'a'), kept('mine', 'b'))
    arrive(one)
    as(one, one.inbox.shift()!)
    expect(here(one)).toEqual(shown)
  })

  it('shows them all while the writer isn’t known', async () => {
    signedIn('b')
    const one = { inbox: [], onStorage: new Set() } as unknown as Tab
    active = one
    tabs.push(one)
    jest.resetModules()
    one.store = (await import('../store')).default
    ;(await import('../keyKeeper')).keyKeeper.start()
    put(plain('p'), kept('theirs', 'a'))
    arrive(one)
    as(one, one.inbox.shift()!)
    expect(here(one)).toEqual(['p', 'theirs'])
  })

  it('are not written back, so two tabs that disagree never answer each other', async () => {
    signedIn('a', kept('s'))
    put(kept('s'))
    const one = await open()
    const two = await open()
    // Tab two has a new writer, and tab one hasn't heard of it.
    accounts.b = [rowOf(kept('t', 'b'))]
    as(two, () => signIn(two, 'b'))
    await settle()
    await calm()
    writes = []
    put(plain('p'), kept('s'), kept('t', 'b'))
    arrive(one)
    arrive(two)
    await calm()
    expect([here(one), here(two)]).toEqual([['p', 's'], ['p', 't']])
    expect(writes).toEqual([])
  })
})
