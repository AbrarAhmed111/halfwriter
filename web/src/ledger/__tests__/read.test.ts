import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { stampOf } from '@/memory/chunks'
import { library } from '@/store/librarySlice'
import { memory } from '@/store/memorySlice'
import store from '@/store/store'
import { aeloria, at, readsOf as notes, told } from '../__fixtures__/aeloria'
import { ledgerOf } from '../ledger'
import { mindAt } from '../mind'
import { asksFor, readScene, SIZES, unreadScenes } from '../read'
import type { SceneRead } from '../types'

const mockCompose = jest.fn<(job: { task: string; context: string }) => Promise<unknown>>()
const mockShelf = new Map<string, SceneRead>()
jest.mock('@/utils/writer', () => ({ compose: mockCompose, WriterError: class WriterError extends Error {} }))
jest.mock('../shelf', () => ({
  shelfFor: async () => ({ all: async () => [...mockShelf.values()], put: async (_: string, r: SceneRead) => void mockShelf.set(r.scene, r), drop: async () => {} }),
}))
const { readStory, readsOf } = jest.requireActual<typeof import('../run')>('../run')

const story = aeloria()
const scenes = story.parts[0].chapters.flatMap(c => c.scenes)
const say = (...lines: object[]) => lines.map(l => JSON.stringify(l)).join('\n')
const label = (ask: { people: Map<string, string> }, id: string) => [...ask.people].find(([, p]) => p === id)![0]

describe('reading a scene', () => {
  const [ask] = asksFor(story, {}, scenes[8], SIZES.online)
  const E = label(ask, 'aeloria')
  const N = label(ask, 'nevare')

  it('asks with the people, the scene and what is known, and never gives real ids', () => {
    const [later] = asksFor(story, notes(story, told), scenes[8], SIZES.online)
    expect(later.text).toContain('[K1]')
    expect(later.text).toContain('Aeloria had come from Araivel')
    expect(ask.text).toContain('the Grey Lady')
    expect(ask.text).not.toContain('c9s1')
  })

  it('takes a record only with words from the page', () => {
    const { read, clear, lost } = readScene(say(
      { scene: { time: 'now', here: [`${N}:did`, 'E99:did'], sum: 'Where she came from.' } },
      { event: 'Aeloria fled Araivel', about: [E], there: [`${E}:did`], when: 'past', ends: [], truth: 'true', q: 'She had fled the night the sea came in' },
      { fact: 'Aeloria is a queen', about: [E], self: true, q: 'she wore the crown' },
      { done: true },
    ), story, 'c9s1', ask)
    expect(clear).toBe(true)
    expect(lost).toBe(1)
    expect(read.here).toEqual([{ who: 'nevare', as: 'did' }])
    expect(read.items).toHaveLength(1)
    expect(read.items[0]).toMatchObject({ kind: 'event', time: 'past', about: ['aeloria'], present: [{ who: 'aeloria', as: 'did' }] })
  })

  it('ties what someone learns to its record, whichever comes first, and gives it the same name each time', () => {
    const lines = say(
      { learns: N, what: 'a', text: 'Aeloria is from Araivel', how: 'told', by: E, sure: 'knows', q: 'Aeloria had come from Araivel' },
      { fact: 'Aeloria is from Araivel', id: 'a', about: [E], self: true, when: 'past', truth: 'true', q: 'Aeloria had come from Araivel' },
      { done: true },
    )
    const [one, two] = [readScene(lines, story, 'c9s1', ask).read, readScene(lines, story, 'c9s1', ask).read]
    expect(one.learnt[0].item).toBe(one.items[0].id)
    expect(two).toEqual(one)
  })

  it('takes strange answers for what is safest', () => {
    const { read, clear } = readScene(`Sure!\n${say({ scene: { time: 'tomorrow', eyes: 'E77' } }, { event: 'Aeloria fled', about: 'x', there: 3, when: 7, truth: 'maybe', q: 'She had fled' })}`, story, 'c9s1', ask)
    expect(clear).toBe(false)
    expect(read.time).toBe('now')
    expect(read.items[0]).toMatchObject({ about: [], present: [], ends: [], time: 'now' })
  })
})

describe('keeping the record', () => {
  beforeEach(() => {
    mockCompose.mockReset()
    mockShelf.clear()
    store.dispatch(memory.turned(null))
    store.dispatch(library.restored({ projects: { heaven: aeloria() } }))
  })
  const answer = say({ scene: { time: 'now', here: [], sum: 'Something happens.' } }, { done: true })

  it('reads every scene once, goes on where it stopped, and reads only what changed again', async () => {
    let n = 0
    mockCompose.mockImplementation(async () => {
      if (++n === 4) throw new Error('gone')
      return { text: answer, cut: false }
    })
    const { signal } = new AbortController()
    await expect(readStory('heaven', signal)).rejects.toThrow()
    expect(Object.keys(readsOf('heaven'))).toHaveLength(3)
    // A new visit: what was kept is fetched, and only the rest is paid for.
    store.dispatch(memory.turned(null))
    await readStory('heaven', signal)
    expect(mockCompose).toHaveBeenCalledTimes(4 + 7)
    expect(mockShelf.size).toBe(10)
    store.dispatch(library.sceneEdited({ project: 'heaven', scene: 'c2s1', change: { html: '<p>Aeloria left.</p>' } } as Parameters<typeof library.sceneEdited>[0]))
    expect(unreadScenes(store.getState().library.projects.heaven, readsOf('heaven')).map(s => s.id)).toEqual(['c2s1'])
  })

  it('never keeps half an answer', async () => {
    mockCompose.mockResolvedValue({ text: say({ scene: { sum: 'x' } }), cut: true })
    await expect(readStory('heaven', new AbortController().signal)).rejects.toThrow()
    expect(readsOf('heaven')).toEqual({})
  })
})

it('works without any reading, from who the pages name', () => {
  const { known, lived } = mindAt(story, undefined, story.entities[1], { at: at(6) })
  expect(known).toEqual([])
  expect(lived.map(p => p.chapter)).toEqual([1, 2, 3, 4, 6])
  expect(ledgerOf(story, {}).places.every(p => !p.read)).toBe(true)
  expect(stampOf('a')).not.toBe(stampOf('b'))
})
