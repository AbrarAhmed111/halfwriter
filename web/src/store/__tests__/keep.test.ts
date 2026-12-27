import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { emptyProject } from '@/data'
import type { Project } from '@/utils/types'
import { browser } from '../__fixtures__/browser'

type Session = { user: { id: string } } | null
let here: ReturnType<typeof browser>
let rows: Map<string, { id: string; rev: string; story: Project }>
let online: boolean
let session: Session
let quiet: ReturnType<typeof jest.spyOn>
let listeners: Set<(event: string, session: Session) => void>
let heard: Map<string, Set<(e: unknown) => void>>

const auth = {
  onAuthStateChange(hear: (event: string, session: Session) => void) {
    listeners.add(hear)
    void Promise.resolve().then(() => hear('INITIAL_SESSION', session))
    return { data: { subscription: { unsubscribe: () => listeners.delete(hear) } } }
  },
  async signOut() {
    session = null
    listeners.forEach(hear => hear('SIGNED_OUT', null))
    return { error: null }
  },
}
const reach = () => {
  if (!online) throw new Error('offline')
}
const cloud = {
  list: async () => (reach(), [...rows.values()].map(({ id, rev }) => ({ id, rev }))),
  read: async (ids: string[]) => (reach(), ids.map(id => rows.get(id)!)),
  write: async (story: Project, rev: string, was?: string) => {
    reach()
    if (rows.get(story.id)?.rev !== was) return false
    rows.set(story.id, { id: story.id, rev, story: JSON.parse(JSON.stringify(story)) })
    return true
  },
  remove: async (id: string) => (reach(), void rows.delete(id)),
}

/** Fake time, except for what the stand-in database runs on. */
const pass = async (ms: number) => {
  for (let left = ms; left > 0; left -= 50) {
    await jest.advanceTimersByTimeAsync(Math.min(50, left))
    for (let i = 0; i < 12; i++) await new Promise(done => setImmediate(done))
  }
}

async function open() {
  jest.resetModules()
  listeners = new Set()
  heard = new Map()
  delete (globalThis as { stopKeeping?: () => void }).stopKeeping
  jest.doMock('@/components/ui/toast', () => ({ notify: jest.fn(), notifyOops: jest.fn() }))
  jest.doMock('@/lib/supabaseClient', () => ({ supabase: { auth } }))
  jest.doMock('@/lib/cloud', () => ({ cloudFor: () => cloud }))
  jest.doMock('@/memory/cloud', () => ({
    talkCloud: () => ({ list: async () => [], read: async () => [], write: async () => '1', remove: async () => {} }),
  }))
  jest.doMock('@/memory/keeper', () => ({ tend: async () => {} }))
  const store = (await import('../store')).default
  const keep = await import('../keep')
  const { library } = await import('../librarySlice')
  keep.keepStories(store)
  await pass(300)
  return {
    keep,
    add: (id: string) => store.dispatch(library.projectPut(emptyProject(id, id.toUpperCase(), ''))),
    write: (id: string, text: string) =>
      store.dispatch(library.sceneWritten({ project: id, scene: `${id}-c1s1`, html: `<p>${text}</p>` })),
    text: (id: string) => store.getState().library.projects[id]?.parts[0].chapters[0].scenes[0].html,
    ids: () => Object.keys(store.getState().library.projects),
    desk: () => store.getState().desk,
  }
}
const hear = (type: string, event: unknown = {}) => heard.get(type)?.forEach(h => h(event))
const signIn = async (id: string) => {
  session = { user: { id } }
  here.disk.set('sb-x-auth-token', '1')
  listeners.forEach(l => l('SIGNED_IN', session))
  await pass(500)
}

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance'] })
  here = browser()
  rows = new Map()
  online = true
  session = null
  quiet = jest.spyOn(console, 'error').mockImplementation(() => {})
  const page = {
    visibilityState: 'visible',
    addEventListener: (type: string, h: (e: unknown) => void) => heard.set(type, (heard.get(type) ?? new Set()).add(h)),
    removeEventListener: (type: string, h: (e: unknown) => void) => heard.get(type)?.delete(h),
  }
  Object.assign(globalThis, { window: page, document: page })
})
afterEach(() => {
  jest.useRealTimers()
  quiet.mockRestore()
  here.end()
  for (const name of ['window', 'document', 'stopKeeping']) delete (globalThis as Record<string, unknown>)[name]
})

describe('signed out', () => {
  it('says saved only once it is', async () => {
    const app = await open()
    app.add('a')
    app.write('a', 'One')
    expect(app.desk()).toMatchObject({ ready: true, keeping: 'waiting' })
    await pass(700)
    expect(app.desk().keeping).toBe('safe')
    expect((await open()).text('a')).toBe('<p>One</p>')
  })

  it('says it isn’t saved while there is no room, and until there is', async () => {
    const app = await open()
    app.add('a')
    here.state.fullDisk = true
    app.write('a', 'Only here')
    await pass(700)
    expect(app.desk()).toMatchObject({ keeping: 'failed', failing: true })
    expect(heard.get('beforeunload')?.size).toBe(1)
    expect(app.keep.copies()).toEqual([{ name: 'A-full-copy.json', body: expect.stringContaining('Only here') }])
    await pass(6_000)
    expect(app.desk().keeping).toBe('failed')
    here.state.fullDisk = false
    await pass(6_000)
    expect(app.desk()).toMatchObject({ keeping: 'safe', failing: false })
    expect(heard.get('beforeunload')?.size).toBe(0)
    expect((await open()).text('a')).toBe('<p>Only here</p>')
  })

  it('keeps the last words of a closing tab', async () => {
    const app = await open()
    app.add('a')
    await pass(700)
    app.write('a', 'Last words')
    here.state.fullDisk = true
    hear('pagehide')
    await pass(50)
    here.state.fullDisk = false
    expect((await open()).text('a')).toBe('<p>Last words</p>')
  })

  it('doesn’t show an empty shelf when the stories can’t be opened, and tries again', async () => {
    const first = await open()
    first.add('a')
    await pass(700)
    const db = indexedDB
    Object.assign(globalThis, { indexedDB: { open: () => { throw new Error('Blocked') } } })
    const app = await open()
    expect(app.desk()).toMatchObject({ ready: false, failing: true })
    Object.assign(globalThis, { indexedDB: db })
    app.keep.retrySync()
    await pass(500)
    expect(app.desk()).toMatchObject({ ready: true, failing: false })
    expect(app.ids()).toEqual(['a'])
  })
})

describe('signing in and out', () => {
  it('keeps each shelf apart, and leaves nothing of the account behind', async () => {
    const app = await open()
    app.add('mine')
    await pass(700)
    await signIn('ann')
    expect(app.ids()).toEqual([])
    app.add('hers')
    app.write('hers', 'Hello')
    await pass(5_000)
    expect([...rows.keys()]).toEqual(['hers'])
    const leaving = app.keep.signOut()
    await pass(500)
    expect(await leaving).toBe(true)
    expect(app.ids()).toEqual(['mine'])
    const { openBox } = await import('../box')
    const { storyPlace } = await import('../keep')
    expect((await openBox(storyPlace('ann'))).things().size).toBe(0)
  })

  it('keeps unsent writing for the next sign-in', async () => {
    const app = await open()
    await signIn('ann')
    online = false
    app.add('hers')
    app.write('hers', 'Unsent')
    await pass(700)
    const leaving = app.keep.signOut()
    await pass(10_000)
    expect(await leaving).toBe(false)
    expect(app.ids()).toEqual([])
    online = true
    await signIn('ann')
    await pass(1_000)
    expect(app.text('hers')).toBe('<p>Unsent</p>')
    expect([...rows.keys()]).toEqual(['hers'])
  })

  it('stays signed in when the last words are nowhere else', async () => {
    const app = await open()
    await signIn('ann')
    app.add('hers')
    await pass(5_000)
    online = false
    here.state.fullDisk = true
    app.write('hers', 'Nowhere')
    await pass(5_000)
    expect(app.desk().keeping).toBe('failed')
    const leaving = app.keep.signOut()
    await pass(10_000)
    expect(await leaving).toBe('stuck')
    expect(session).not.toBeNull()
    expect(app.text('hers')).toBe('<p>Nowhere</p>')
  })

  it('counts the account as saved when this browser is full', async () => {
    const app = await open()
    await signIn('ann')
    here.state.fullDisk = true
    app.add('hers')
    await pass(600)
    expect(app.desk()).toMatchObject({ keeping: 'waiting', failing: true })
    await pass(5_000)
    expect(app.desk()).toMatchObject({ keeping: 'safe', failing: true })
  })

  it('moves signed-out stories into the account, and removes them only then', async () => {
    const app = await open()
    app.add('mine')
    app.write('mine', 'Mine')
    await pass(700)
    await signIn('ann')
    online = false
    let bringing = app.keep.bringStrays()
    await pass(3_000)
    expect(await bringing).toBe(false)
    let left = app.keep.strayStories()
    await pass(100)
    expect(await left).toHaveLength(1)
    online = true
    bringing = app.keep.bringStrays()
    await pass(3_000)
    expect(await bringing).toBe(true)
    expect(rows.get('mine')!.story.parts[0].chapters[0].scenes[0].html).toBe('<p>Mine</p>')
    left = app.keep.strayStories()
    await pass(100)
    expect(await left).toEqual([])
  })
})
