import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { emptyProject } from '@/data'
import type { Project } from '@/utils/types'
import { browser } from '../__fixtures__/browser'
import type { Box, Kept } from '../box'

const OLD = 'halfwriter-demo-v1'
let here: ReturnType<typeof browser>
let quiet: ReturnType<typeof jest.spyOn>

beforeEach(() => {
  here = browser()
  quiet = jest.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  quiet.mockRestore()
  here.end()
})

const story = (id: string, text = ''): Project => {
  const made = emptyProject(id, `Story ${id}`, '')
  made.editedAt = 1
  made.parts[0].chapters[0].scenes[0].html = text
  return made
}
const textOf = (p?: Project) => p?.parts[0].chapters[0].scenes[0].html
const things = (...all: Project[]) => new Map(all.map((it): [string, Kept<Project>] => [it.id, { it }]))
/** Each tab runs its own copy of the app. */
async function tab(user: string | null = null) {
  jest.resetModules()
  const { openBox } = await import('../box')
  const { storyPlace } = await import('../keep')
  return openBox(storyPlace(user))
}
const shown = (box: Box<Project>) =>
  [...box.things().values()].map(({ it }) => [it!.title, textOf(it)] as const)
const oldStories = (...all: Project[]) =>
  here.disk.set(OLD, JSON.stringify({ library: { projects: Object.fromEntries(all.map(p => [p.id, p])) }, prefs: { theme: 'dark' } }))
/** Lets a closed tab's unfinished work run out. */
const later = () => new Promise(done => setTimeout(done, 30))

describe('moving out of the old storage', () => {
  it('brings every story over, then removes the old copy and keeps the settings', async () => {
    oldStories(story('b', '<p>One</p>'), story('a', '<p>Two</p>'))
    expect(shown(await tab())).toEqual([['Story b', '<p>One</p>'], ['Story a', '<p>Two</p>']])
    expect(JSON.parse(here.disk.get(OLD)!)).toEqual({ prefs: { theme: 'dark' } })
    expect(shown(await tab())).toHaveLength(2)
  })

  it('goes on after stopping halfway, with every story once', async () => {
    oldStories(story('a', '<p>One</p>'), story('b', '<p>Two</p>'))
    const before = here.disk.get(OLD)!
    await tab()
    // It was copied, and the tab closed before the old copy was removed.
    here.disk.set(OLD, before)
    expect(shown(await tab())).toEqual([['Story a', '<p>One</p>'], ['Story b', '<p>Two</p>']])
    expect(here.disk.get(OLD)).not.toContain('library')
  })

  it('goes on after stopping halfway through the copying', async () => {
    oldStories(story('a', '<p>One</p>'), story('b', '<p>Two</p>'))
    const before = here.disk.get(OLD)
    let left = 1
    here.state.write = value => {
      if (!left--) throw new Error('The browser closed')
      return value
    }
    const box = await tab()
    here.state.write = undefined
    expect(here.disk.get(OLD)).toBe(before)
    expect(shown(box)).toHaveLength(2)
    expect(shown(await tab())).toEqual([['Story a', '<p>One</p>'], ['Story b', '<p>Two</p>']])
  })

  it('keeps the old copy when what arrived is different', async () => {
    oldStories(story('a', '<p>One</p>'))
    const before = here.disk.get(OLD)
    here.state.write = value => ({ ...value, it: story('a', '<p>O</p>'), seed: '' })
    await tab()
    here.state.write = undefined
    expect(here.disk.get(OLD)).toBe(before)
  })

  it('goes on in the old place when the new one is full', async () => {
    oldStories(story('a', '<p>One</p>'))
    here.state.fullDisk = true
    const box = await tab()
    await box.save(things(story('a', '<p>One more</p>')))
    expect(box.failing).toBe(false)
    expect(here.disk.get(OLD)).toContain('One more')
    here.state.fullDisk = false
    expect(shown(await tab())).toEqual([['Story a', '<p>One more</p>']])
  })

  it('knows an old copy that comes back, and keeps one that was written in', async () => {
    oldStories(story('a', '<p>One</p>'))
    const before = here.disk.get(OLD)!
    const box = await tab()
    await box.save(things(story('a', '<p>One, and more</p>')))
    // A tab from before the update saves the story as it was.
    here.disk.set(OLD, before)
    expect(shown(await tab())).toEqual([['Story a', '<p>One, and more</p>']])
    oldStories(story('a', '<p>Written in the old tab</p>'))
    expect(shown(await tab())).toEqual([
      ['Story a', '<p>One, and more</p>'],
      ['Story a (from another tab)', '<p>Written in the old tab</p>'],
    ])
  })

  it('brings an account’s unsent writing and versions', async () => {
    const shelf = { projects: { a: story('a', '<p>One</p>'), b: story('b') }, revs: { a: 'r1', b: 'r2', gone: 'r3' }, sent: { a: 's1' }, dirty: ['a'] }
    here.disk.set('halfwriter-account-ann', JSON.stringify(shelf))
    const all = Object.fromEntries((await tab('ann')).things())
    expect(all.a).toMatchObject({ rev: 'r1', sent: 's1', dirty: true })
    expect(all.b).toMatchObject({ rev: 'r2' })
    expect(all.b.dirty).toBeUndefined()
    expect(all.gone).toEqual({ rev: 'r3', dirty: true })
    expect(here.disk.has('halfwriter-account-ann')).toBe(false)
  })

  it('never shows an empty shelf when the stories can’t be opened', async () => {
    oldStories(story('a'))
    await tab()
    indexedDB.open = () => {
      throw new Error('Blocked')
    }
    await expect(tab()).rejects.toThrow()
  })
})

describe('full storage', () => {
  it('says so until it works, and has what is missing ready to download', async () => {
    const box = await tab()
    await box.save(things(story('a', '<p>One</p>')))
    here.state.fullDisk = true
    await box.save(things(story('a', '<p>One two</p>')))
    expect(box.failing).toBe(true)
    expect(box.idle()).toBe(false)
    expect(box.waiting().map(textOf)).toEqual(['<p>One two</p>'])
    await box.retry()
    expect(box.failing).toBe(true)
    here.state.fullDisk = false
    await box.retry()
    expect([box.failing, box.idle(), box.waiting()]).toEqual([false, true, []])
    expect(shown(await tab())).toEqual([['Story a', '<p>One two</p>']])
  })
})

describe('closing the tab', () => {
  it('keeps the last words when the database has no time to', async () => {
    const box = await tab()
    const one = story('a', '<p>One</p>')
    await box.save(things(one, story('b')))
    here.state.fullDisk = true
    const parts = story('a', '<p>One and the last words</p>').parts
    box.leaving(things({ ...one, parts, title: 'New name' }))
    await later()
    here.state.fullDisk = false
    expect(shown(await tab())).toEqual([['New name', '<p>One and the last words</p>']])
    expect([...here.disk.keys()].filter(k => k.includes('last-words'))).toEqual([])
  })

  it('has nothing left to add when the database did have time', async () => {
    const box = await tab()
    box.leaving(things(story('a', '<p>New</p>')))
    const note = [...here.disk].find(([key]) => key.includes('last-words'))!
    await later()
    here.disk.set(...note)
    expect(shown(await tab())).toEqual([['Story a', '<p>New</p>']])
  })

  it('writes no note when there is nothing new', async () => {
    const box = await tab()
    const all = things(story('a'))
    await box.save(all)
    box.leaving(all)
    expect([...here.disk.keys()].some(k => k.includes('last-words'))).toBe(false)
  })

  it('keeps both when another tab wrote in the story meanwhile', async () => {
    const one = await tab()
    const first = story('a', '<p>One</p>')
    await one.save(things(first))
    const two = await tab()
    here.state.fullDisk = true
    one.leaving(things({ ...first, parts: story('a', '<p>From tab one</p>').parts }))
    await later()
    here.state.fullDisk = false
    await two.save(things(story('a', '<p>From tab two</p>')))
    const texts = shown(await tab()).map(([, text]) => text)
    expect(texts.sort()).toEqual(['<p>From tab one</p>', '<p>From tab two</p>'])
  })
})

describe('two tabs', () => {
  it('leave each other’s stories alone', async () => {
    const [a, b] = [story('a'), story('b')]
    const one = await tab()
    await one.save(things(a, b))
    const two = await tab()
    await one.save(things(story('a', '<p>One</p>'), b))
    const mine = two.things()
    await two.save(new Map([...mine, ['b', { it: story('b', '<p>Two</p>') }]]))
    expect(shown(await tab())).toEqual([['Story a', '<p>One</p>'], ['Story b', '<p>Two</p>']])
  })

  it('keep both versions of a story changed in both, however often they save', async () => {
    const one = await tab()
    await one.save(things(story('a')))
    const two = await tab()
    for (let i = 0; i < 3; i++) {
      await one.save(things(story('a', `<p>One ${i}</p>`)))
      await two.save(things(story('a', `<p>Two ${i}</p>`)))
    }
    const next = await tab()
    expect(shown(next).map(([, text]) => text)).toEqual(['<p>Two 2</p>', '<p>One 2</p>'])
    expect(next.found.copied).toHaveLength(1)
    expect(shown(await tab())).toHaveLength(2)
  })

  it('keep a story that one of them deleted and the other wrote in', async () => {
    const one = await tab()
    await one.save(things(story('a')))
    const two = await tab()
    await two.save(things(story('a', '<p>Two</p>')))
    await one.save(new Map())
    expect(shown(await tab())).toEqual([['Story a', '<p>Two</p>']])
  })

  it('take in what the other saved, but not over their own changes', async () => {
    const one = await tab()
    await one.save(things(story('a'), story('b')))
    const two = await tab()
    await one.save(things(story('a', '<p>One</p>'), story('b', '<p>One</p>')))
    const mine = new Map(two.things()).set('b', { it: story('b', '<p>Two</p>') })
    const change = await two.refresh(['a', 'b'], () => new Map(mine))
    expect(change.put.map(p => p.id)).toEqual(['a'])
    expect(textOf(two.things().get('a')!.it)).toBe('<p>One</p>')
  })
})

describe('signing out', () => {
  it('leaves only what the account doesn’t have', async () => {
    const box = await tab('ann')
    await box.save(new Map([['a', { it: story('a'), rev: 'r1' }]]))
    const other = await tab('ann')
    await other.save(new Map([...other.things(), ['b', { it: story('b', '<p>Unsent</p>'), dirty: true }]]))
    await box.clear()
    expect(shown(await tab('ann'))).toEqual([['Story b', '<p>Unsent</p>']])
  })
})

describe('conversations', () => {
  const talk = (id: string, ...said: string[]) => ({
    id, title: id, at: 1, messages: said.map(text => ({ id: text, from: 'you' as const, text: [text], cites: [] })),
  })
  async function talkTab() {
    jest.resetModules()
    const { openBox } = await import('../box')
    const { talkPlace } = await import('../talks')
    return openBox(talkPlace(null))
  }
  const said = (box: Awaited<ReturnType<typeof talkTab>>) =>
    Object.fromEntries([...box.things()].map(([key, { it }]) => [key, it!.messages.map(m => m.id)]))

  it('move too, with what the account has still to hear', async () => {
    here.disk.set('halfwriter-talks', JSON.stringify({ talks: { mine: [talk('a', '1')] }, seen: { 'mine/a': 'v1', 'mine/b': 'v2' }, dirty: ['mine/a'], gone: ['mine/b'] }))
    const all = Object.fromEntries((await talkTab()).things())
    expect(all['mine/a']).toMatchObject({ rev: 'v1', dirty: true })
    expect(all['mine/b']).toEqual({ rev: 'v2', dirty: true })
    expect(here.disk.has('halfwriter-talks')).toBe(false)
  })

  it('keep every message when two tabs carry on the same one', async () => {
    const one = await talkTab()
    await one.save(new Map([['mine/a', { it: talk('a', '1') }]]))
    const two = await talkTab()
    await one.save(new Map([['mine/a', { it: talk('a', '1', 'one') }]]))
    await two.save(new Map([['mine/a', { it: talk('a', '1', 'two') }]]))
    await two.save(new Map([['mine/a', { it: talk('a', '1', 'two', 'three') }]]))
    expect(said(await talkTab())['mine/a'].sort()).toEqual(['1', 'one', 'three', 'two'])
  })
})

describe('a deleted account', () => {
  it('leaves nothing here, and an open tab doesn’t bring it back', async () => {
    const signedOut = await tab()
    await signedOut.save(things(story('mine')))
    const ben = await tab('ben')
    await ben.save(things(story('b')))
    const ann = await tab('ann')
    await ann.save(new Map([['a', { it: story('a'), dirty: true }]]))
    here.disk.set('halfwriter-account-here', '"ann"')
    here.disk.set('halfwriter-talks-ann', '{}')
    here.disk.set('halfwriter-last-words|halfwriter-account-ann|x', '[]')
    jest.resetModules()
    const { dropAccount } = await import('../box')
    await dropAccount('ann')
    await ann.save(new Map([['a', { it: story('a', '<p>More</p>'), dirty: true }]]))
    ann.leaving(new Map([['a', { it: story('a', '<p>Even more</p>'), dirty: true }]]))
    await later()
    expect([...here.disk.keys()].filter(k => k !== 'halfwriter-dropped' && k.includes('ann'))).toEqual([])
    expect(here.disk.has('halfwriter-account-here')).toBe(false)
    expect(shown(await tab('ann'))).toEqual([])
    expect(shown(await tab('ben'))).toHaveLength(1)
    expect(shown(await tab())).toHaveLength(1)
  })

  it('has to have a name, or signed-out stories would go', async () => {
    await expect((await import('../box')).dropAccount('')).rejects.toThrow()
  })
})
