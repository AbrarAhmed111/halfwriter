import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { asksToWrite, draftFor, refusesToWrite, wantsWritten } from '@/components/write/asks'
import { library } from '@/store/librarySlice'
import { memory } from '@/store/memorySlice'
import store from '@/store/store'
import { chaptersOf, locate, toParagraphs } from '@/utils/text'
import type { Message } from '@/utils/types'
import type { compose as real, Job } from '@/utils/writer'
import { novel } from '../__fixtures__/story'

const mockCompose = jest.fn<typeof real>()
let mockUndo: (() => void) | undefined
jest.mock('@/utils/writer', () => ({ compose: mockCompose, WriterError: class extends Error {} }))
jest.mock('@/components/ui/toast', () => ({ notify: () => {}, notifyDone: (_: string, undo?: () => void) => void (mockUndo = undo), notifyOops: () => {} }))
const { ask, CHAT, goOn, keepDraft, stop } = jest.requireActual<typeof import('../converse')>('../converse')

type Drafting = Extract<Job, { task: 'draft' }>
const at = { project: 'novel', talk: CHAT }
const said = () => store.getState().memory.talks.novel?.find(t => t.id === CHAT)?.messages ?? []
const last = (): Message => said().slice(-1)[0]
const story = () => store.getState().library.projects.novel
const page = (scene: string) => toParagraphs(locate(story(), scene)!.scene.html)
const sent: Job[] = []
const says = (text: string, cut = false) =>
  mockCompose.mockImplementationOnce(async (asked, options) => {
    sent.push(typeof asked === 'function' ? await asked() : asked)
    options.onText(text)
    return { text, cut }
  })
const over = async () => {
  for (let i = 0; i < 400 && Object.keys(store.getState().memory.live).length; i++) await new Promise(done => setTimeout(done, 10))
  expect(store.getState().memory.live).toEqual({})
}
const tell = async (question: string, scene = 'c5s1') => {
  ask(at, question, { scene })
  await over()
}

beforeEach(() => {
  mockCompose.mockReset()
  sent.length = 0
  mockUndo = undefined
  store.dispatch(memory.turned(null))
  store.dispatch(library.projectPut(novel()))
})

describe('a request for new text', () => {
  it.each([
    'can you write it in the story of chapter 3',
    'i meant write next lines as you now know what happens in this chapter 3',
    'provide rest chapter story as you now knows what happens in the chapter 3',
    'Write chapter 3: the captain dies, and here is a list of who lives.',
    'please continue the story',
    'Finish this chapter',
    'write the full chapter',
    'give me the next scene',
    'ok now write it',
  ])('is known from “%s”', q => expect(asksToWrite(q)).toBe(true))

  it.each([
    'write a summary of chapter 3',
    'Give me a list of the characters in this chapter',
    'What happens in the next chapter?',
    'How should I write this chapter?',
    'write it down in my notes',
    'save this to my story bible',
    'Make this scene colder',
    'provide me all characters list',
    'Rewrite the first paragraph',
  ])('is not seen in “%s”', q => expect(asksToWrite(q)).toBe(false))

  it('goes to the chapter that is named, to the open one, or to a new one', () => {
    const to = (q: string) => draftFor(novel(), { q, open: 'c5s1' })
    expect(to('write chapter three')).toMatchObject({ scene: 'c3s1', chapter: 3 })
    expect(to('write the next lines')).toMatchObject({ scene: 'c5s1', chapter: 5 })
    expect(to('write chapter 13')).toMatchObject({ chapter: 13, fresh: true })
    expect(draftFor(novel(), { q: 'write the next chapter', open: 'c12s1' })).toMatchObject({ chapter: 13, fresh: true })
  })

  it('knows a refusal from an answer', () => {
    expect(refusesToWrite('I cannot write prose for the book itself, but I can help you outline.')).toBe(true)
    expect(refusesToWrite('I cannot provide prose for you to copy, but I can help.')).toBe(true)
    expect(refusesToWrite('Mara can’t write, so the letter is not hers.')).toBe(false)
    expect(wantsWritten('Writing it.\n@@ {"do":"write","chapter":3,"wish":"All of it."}')).toEqual({ chapter: 3, wish: 'All of it.' })
    expect(wantsWritten('Fine.\n@@ {"do":"told","points":[]}')).toBeUndefined()
  })
})

describe('a draft', () => {
  it('is asked for until the chapter is whole, and changes nothing by itself', async () => {
    const before = story()
    says('One.\n\nTwo.\n@@ {"more":true}')
    says('Three.\n\nFour is cut', true)
    says('Four.\n@@ {"done":true}')
    await tell('Write chapter 3')
    expect(sent.map(j => j.task)).toEqual(['draft', 'draft', 'draft'])
    expect(sent.map(j => (j as Drafting).context)).toEqual(['', 'One.\n\nTwo.', 'One.\n\nTwo.\n\nThree.'])
    expect(last()).toMatchObject({ text: ['One.', 'Two.', 'Three.', 'Four.'], draft: { scene: 'c3s1', state: 'open' } })
    expect(last().cut).toBeUndefined()
    expect(story()).toBe(before)
  })

  it('goes behind what is there when the author wants it, and can be taken back', async () => {
    const before = page('c3s1')
    says('The *Tern* < the sea.\n\n* * *\n\nNight.')
    await tell('Write the rest of chapter 3')
    await keepDraft(at, last().id)
    expect(page('c3s1')).toEqual([...before, 'The Tern < the sea.', '* * *', 'Night.'])
    expect(locate(story(), 'c3s1')!.scene.html).toContain('<em>Tern</em>')
    expect(last().draft!.state).toBe('kept')
    await keepDraft(at, last().id)
    expect(page('c3s1')).toHaveLength(before.length + 3)
    mockUndo!()
    expect(page('c3s1')).toEqual(before)
    expect(last().draft!.state).toBe('open')
  })

  it('brings a new chapter with it', async () => {
    says('Chapter Thirteen\n\nIt rained.')
    await tell('Write chapter 13')
    expect(chaptersOf(story())).toHaveLength(12)
    await keepDraft(at, last().id)
    expect(chaptersOf(story())).toHaveLength(13)
    expect(page(last().draft!.scene)).toEqual(['It rained.'])
  })

  it('is given the plan for its chapter, the people in it and what was told in the talk', async () => {
    const plans = [
      { id: 'p1', text: 'Fenn rows out alone', kind: 'event' as const, status: 'confirmed' as const, chapter: 3, who: ['fenn'] },
      { id: 'p2', text: 'The lamp goes out', kind: 'event' as const, status: 'confirmed' as const, chapter: 3 },
      ...novel().plans!,
    ]
    store.dispatch(library.projectPut(novel({ plans })))
    says('Noted.')
    await tell('In chapter 3 the captain gives his life for them')
    says('Rain.')
    await tell('Write chapter 3')
    const job = sent[1] as Drafting
    const piece = (id: string) => job.read.pieces.find(p => p.id === id)
    expect(piece('beats')).toMatchObject({ must: true, text: '- Fenn rows out alone\n- The lamp goes out' })
    expect(piece('plan')?.text ?? '').not.toContain('rows out')
    expect(piece('who-fenn')!.text).toContain('Keeps the lighthouse.')
    expect(piece('next')!.text).toBe('Summary of day 4.')
    expect(piece('size')).toBeDefined()
    expect(piece('last')!.text).toContain('I’m John')
    expect(job.history[0].content).toContain('gives his life')
  })

  it('is written when the chat hands it over, and when it says that it can’t', async () => {
    says('I’m on it.\n@@ {"do":"write","chapter":3,"wish":"The captain dies."}')
    says('He fell.')
    await tell('can you atleast provide so i can copy myself their')
    expect(sent[1]).toMatchObject({ task: 'draft', idea: 'The captain dies.' })
    expect(last()).toMatchObject({ text: ['He fell.'], draft: { chapter: 3 } })
    says('I cannot provide prose for you to copy, but I can outline it.')
    says('She ran.')
    await tell('pls do the thing')
    expect(last()).toMatchObject({ text: ['She ran.'], draft: { state: 'open' } })
    expect(said()).toHaveLength(4)
  })

  it('goes on after the last one', async () => {
    says('One.')
    await tell('Write chapter 3')
    says('Two.')
    await tell('continue')
    const now = (sent[1] as Drafting).read.pieces.find(p => p.id === 'now')!
    expect(now.text.endsWith('One.')).toBe(true)
    expect(last()).toMatchObject({ text: ['Two.'], draft: { scene: 'c3s1' } })
  })

  it('keeps what came when it is stopped, and can be finished', async () => {
    mockCompose.mockImplementationOnce(async (asked, options) => {
      if (typeof asked === 'function') await asked()
      options.onText('One.\n\nTwo is')
      await new Promise(done => options.signal.addEventListener('abort', done))
      return null
    })
    ask(at, 'Write chapter 3')
    for (let i = 0; i < 200 && !store.getState().memory.live['novel/chat']?.message.text[0]; i++) await new Promise(done => setTimeout(done, 10))
    stop(at)
    expect(last()).toMatchObject({ cut: 'stopped', text: ['One.', 'Two is'] })
    says('Two.')
    goOn(at, last().id)
    await over()
    expect(last()).toMatchObject({ text: ['One.', 'Two.'], draft: { state: 'open' } })
    expect(last().cut).toBeUndefined()
  })
})
