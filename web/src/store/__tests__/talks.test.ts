import { beforeEach, describe, expect, it } from '@jest/globals'
import type { Message, Talk } from '@/utils/types'
import { emptyProject } from '@/data'
import { library } from '../librarySlice'
import { memory } from '../memorySlice'
import store from '../store'
import { mergeTalk, openTalks, type TalkCloud } from '../talks'

const msg = (id: string, text = id): Message => ({ id, from: 'you', text: [text], cites: [] })
const talk = (id: string, ...ids: string[]): Talk => ({ id, title: id, at: 1, messages: ids.map(i => msg(i)) })

function fake() {
  const rows = new Map<string, { story: string; talk: Talk; at: string }>()
  let clock = 0
  let down = false
  const reach = () => {
    if (down) throw new Error('offline')
  }
  const cloud: TalkCloud = {
    list: async () => (reach(), [...rows.values()].map(r => ({ story: r.story, id: r.talk.id, at: r.at }))),
    read: async (story, ids) => (reach(), ids.map(id => rows.get(`${story}/${id}`)!).map(({ talk, at }) => ({ talk, at }))),
    write: async (story, t, was) => {
      reach()
      const key = `${story}/${t.id}`
      if (rows.get(key)?.at !== was) return null
      const at = `v${++clock}`
      rows.set(key, { story, talk: t, at })
      return at
    },
    remove: async (story, id) => (reach(), void rows.delete(`${story}/${id}`)),
  }
  return { cloud, rows, put: (t: Talk) => rows.set(`mine/${t.id}`, { story: 'mine', talk: t, at: `v${++clock}` }), fail: (on: boolean) => (down = on) }
}

const talks = () => store.getState().memory.talks.mine ?? []
const ids = () => talks().map(t => t.id).sort()

const held = new Map<string, string>()
global.localStorage = {
  getItem: (key: string) => held.get(key) ?? null,
  setItem: (key: string, value: string) => void held.set(key, value),
  removeItem: (key: string) => void held.delete(key),
  clear: () => held.clear(),
  key: (i: number) => [...held.keys()][i] ?? null,
  get length() {
    return held.size
  },
}

beforeEach(() => {
  localStorage.clear()
  store.dispatch(memory.turned('ann'))
  store.dispatch(library.restored({ projects: { mine: emptyProject('mine', 'Mine', '') } }))
})

describe('saved conversations', () => {
  it('don’t get back what was taken out on another device', () => {
    const out = { ...msg('2'), text: [], gone: true }
    expect(mergeTalk(talk('a', '1', '2', '3'), { ...talk('a', '1'), messages: [msg('1'), out] }).messages.map(m => [m.id, Boolean(m.gone)])).toEqual([['1', false], ['2', true], ['3', false]])
    expect(mergeTalk({ ...talk('a', '1'), messages: [msg('1'), out] }, talk('a', '1', '2')).messages[1].gone).toBe(true)
  })

  it('stay in this browser when signed out', () => {
    const one = openTalks(store, null)
    store.dispatch(memory.talkPut({ project: 'mine', talk: talk('a', '1') }))
    one.close(false)
    store.dispatch(memory.turned(null))
    openTalks(store, null).close(false)
    expect(ids()).toEqual(['a'])
  })

  it('reach the account, and come from it', async () => {
    const { cloud, rows, put } = fake()
    put(talk('b', '1'))
    const kept = openTalks(store, 'ann', cloud)
    store.dispatch(memory.talkPut({ project: 'mine', talk: talk('a', '1') }))
    expect(kept.unsaved()).toBe(true)
    await kept.sync()
    expect(ids()).toEqual(['a', 'b'])
    expect([...rows.keys()].sort()).toEqual(['mine/a', 'mine/b'])
    expect(kept.unsaved()).toBe(false)
    kept.close(true)
    expect(localStorage.length).toBe(0)
  })

  it('keep the messages of both devices', async () => {
    const { cloud, rows, put } = fake()
    put(talk('a', '1'))
    const kept = openTalks(store, 'ann', cloud)
    await kept.sync()
    put(talk('a', '1', '2'))
    store.dispatch(memory.told({ project: 'mine', talk: 'a', message: msg('3') }))
    await kept.sync()
    expect(talks()[0].messages.map(m => m.id)).toEqual(['1', '2', '3'])
    expect(rows.get('mine/a')!.talk.messages).toHaveLength(3)
    kept.close(true)
  })

  it('are deleted everywhere, and wait when the account can’t be reached', async () => {
    const { cloud, rows, put, fail } = fake()
    put(talk('a', '1'))
    let kept = openTalks(store, 'ann', cloud)
    await kept.sync()
    fail(true)
    store.dispatch(memory.talkRemoved({ project: 'mine', id: 'a' }))
    store.dispatch(memory.talkPut({ project: 'mine', talk: talk('new', '1') }))
    const quiet = console.error
    console.error = () => {}
    expect(await kept.sync()).toBe(false)
    console.error = quiet
    kept.close(!kept.unsaved())
    // A new visit picks up from what was left here.
    fail(false)
    store.dispatch(memory.turned('ann'))
    kept = openTalks(store, 'ann', cloud)
    await kept.sync()
    expect([...rows.keys()]).toEqual(['mine/new'])
    kept.close(true)
  })

  it('survive a story that is deleted and brought back', async () => {
    const { cloud, rows } = fake()
    const kept = openTalks(store, 'ann', cloud)
    store.dispatch(memory.talkPut({ project: 'mine', talk: talk('a', '1') }))
    await kept.sync()
    const story = store.getState().library.projects.mine
    store.dispatch(library.projectRemoved('mine'))
    rows.clear()
    await kept.sync()
    store.dispatch(library.projectPut(story))
    await kept.sync()
    expect([...rows.keys()]).toEqual(['mine/a'])
    kept.close(true)
  })

  it('prefer the version here of a message changed on both sides', () => {
    const mine = { ...talk('a'), messages: [msg('1', 'here')] }
    const theirs = { ...talk('a'), messages: [msg('1', 'there'), msg('2')] }
    expect(mergeTalk(mine, theirs).messages.map(m => m.text[0])).toEqual(['here', '2'])
  })
})
